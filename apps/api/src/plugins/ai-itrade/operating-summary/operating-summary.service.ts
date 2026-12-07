import { BadRequestException, ForbiddenException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { BusinessOverviewService } from "../business-overview/business-overview.service";
import { lockCohort } from "../business-overview/cohort";
import { overviewQuery } from "../business-overview/input";
import type { OverviewItem } from "../business-overview/types";
import type { ExtensionItem } from "../business-overview-extension/types";
import { TradeAnalysisService } from "../trade-analysis/trade-analysis.service";
import { LeadsService } from "../leads/leads.service";
import type { OperatingSummary, SummaryDocument } from "./types";

const unavailable = () => new ServiceUnavailableException({ code: "OPERATING_SUMMARY_UNAVAILABLE" });
export function summaryQuery(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => !["enterpriseId", "days"].includes(key))) {
    throw new BadRequestException({ code: "OPERATING_SUMMARY_INPUT_INVALID" });
  }
  return overviewQuery(input, new Date());
}

/** Business-only composition. Original services own saved data, validation, identity and audit.
 * No model call, new SQL relation, schema, billing or mutation. Every read keeps the original request.
 */
@Injectable()
export class OperatingSummaryService {
  constructor(private readonly overview: BusinessOverviewService, private readonly analysis: TradeAnalysisService,
    private readonly leads: LeadsService, @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort) {}

  async read(request: ClientRequest, input: unknown): Promise<OperatingSummary> {
    const q = summaryQuery(input);
    const query = { enterpriseId: q.enterpriseId, days: String(q.days), asOf: q.asOf, page: "1", pageSize: "20" };
    const documents = await this.overview.detailsV2(request, "trade-documents", query);
    const leads = await this.overview.detailsV2(request, "lead-records", query);
    if (documents.enterpriseId !== q.enterpriseId || leads.enterpriseId !== q.enterpriseId
      || documents.asOf !== q.asOf || leads.asOf !== q.asOf || documents.synthetic !== leads.synthetic
      || documents.recordVisibility !== leads.recordVisibility) throw unavailable();
    const items: SummaryDocument[] = [];
    for (const record of documents.items) {
      if (record.kind !== "trade") throw unavailable();
      items.push(await this.document(request, q.enterpriseId, record));
    }
    const leadItems: ExtensionItem[] = [];
    for (const record of leads.items) {
      if (record.kind !== "lead") throw unavailable();
      const { lead } = await this.leads.detail(request, record.id, { enterpriseId: q.enterpriseId });
      if (lead.id !== record.id || lead.enterpriseId !== q.enterpriseId || lead.sourceRecordId !== record.recordId
        || lead.campaignId !== record.campaignId || lead.publicationId !== record.publicationId || lead.synthetic !== leads.synthetic) throw unavailable();
      // Deliberately project only parent title, current persisted status and original safe child link.
      // Contact details, notes and AI source text never enter this summary.
      leadItems.push({ ...record, status: lead.status });
    }
    // Services above use separate short original gates. Fence ALL loaded parents again in the final
    // original gate: a revoke/assignment/context change that won before this lock refuses the response.
    // Reuse the existing collection read event/permission contract; the original audit captures this route's path.
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "trade-document", event: "trade-document.overview-read" }, async scope => {
      if (scope.enterpriseId !== q.enterpriseId || scope.synthetic !== documents.synthetic
        || scope.recordVisibility !== documents.recordVisibility) throw new ForbiddenException();
      const cohort = await lockCohort(scope);
      const visible = new Map(cohort.map(row => [row.id, row.kind]));
      if (items.some(row => visible.get(row.record.recordId) !== "trade-document")
        || leadItems.some(row => visible.get(row.recordId) !== "marketing-task")) throw new ForbiddenException();
      return { enterpriseId: q.enterpriseId, days: q.days, asOf: q.asOf, from: q.from, to: q.to, timeZone: q.timeZone,
        synthetic: scope.synthetic, recordVisibility: scope.recordVisibility, readAt: new Date().toISOString(), limit: 20,
        documents: { total: documents.total, loaded: items.length, items },
        leads: { total: leads.total, loaded: leadItems.length, items: leadItems } };
    });
  }

  private async document(request: ClientRequest, enterpriseId: string, record: OverviewItem): Promise<SummaryDocument> {
    const page = await this.analysis.list(request, record.recordId, { enterpriseId, page: "1", pageSize: "20" });
    if (page.page !== 1 || page.pageSize !== 20 || page.items.length !== Math.min(20, page.total)
      || page.items.some(row => row.recordId !== record.recordId || row.enterpriseId !== enterpriseId)) throw unavailable();
    // Latest current-revision saved attempt, including its actual failure/running state. Never fall
    // back to an older successful attempt and hide a newer failed or pending attempt.
    const latest = page.items.find(row => row.sourceIsCurrent);
    const base = { record, analysisId: latest?.id ?? null, checks: [] };
    if (!latest) return { ...base, state: page.total > page.items.length ? "history-not-loaded" : "needs-analysis" };
    if (latest.status === "queued" || latest.status === "running") return { ...base, state: "in-progress" };
    if (latest.status !== "succeeded" || latest.parseErrorCode || !latest.runId) return { ...base, state: "needs-analysis" };
    const detail = await this.analysis.detail(request, record.recordId, latest.id, { enterpriseId });
    if (detail.analysis.id !== latest.id || detail.analysis.recordId !== record.recordId || detail.analysis.enterpriseId !== enterpriseId
      || detail.analysis.sourceRevision !== latest.sourceRevision || !detail.analysis.sourceIsCurrent
      || detail.analysis.status !== "succeeded" || detail.analysis.parseErrorCode || !detail.analysis.runId) throw unavailable();
    // suggestion validation belongs to the original analysis owner. A missing result is not zero risk.
    if (!detail.suggestion || !detail.traceId) throw unavailable();
    return { record, state: "analyzed", analysisId: latest.id,
      checks: detail.suggestion.items.filter(item => item.kind === "data-gap" || item.kind === "logistics-check")
        .map(item => ({ id: item.id, kind: item.kind as "data-gap" | "logistics-check", title: item.title })) };
  }
}
