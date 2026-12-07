import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { GUARDS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { BusinessOverviewService } from "../business-overview/business-overview.service";
import type { TradeAnalysisService } from "../trade-analysis/trade-analysis.service";
import type { LeadsService } from "../leads/leads.service";
import type { AnalysisDetail, AnalysisSummary } from "../trade-analysis/types";
import type { OverviewItemV2 } from "../business-overview-extension/types";
import { OperatingSummaryService, summaryQuery } from "./operating-summary.service";
import { OperatingSummaryController } from "../operating-summary.controller";

const req = { headers: {} } as ClientRequest;
const query = { enterpriseId: "enterprise-A", days: "7" };
const trade = (id: string): OverviewItemV2 => ({ id, recordId: id, kind: "trade", title: "Original document " + id,
  href: "/ai-itrade/trade-documents?recordId=" + id, createdAt: new Date(Date.now() - 60_000).toISOString() });
const lead = (id: string, status = "closed"): OverviewItemV2 => ({ ...trade(id), recordId: "parent-A", kind: "lead", campaignId: "campaign-A", publicationId: null,
  status: status as "closed", href: `/ai-itrade/campaigns?leadId=${id}&recordId=parent-A` });
const analysisRow = (recordId: string, patch: Partial<AnalysisSummary> = {}): AnalysisSummary => ({ id: "analysis-" + recordId, recordId, enterpriseId: query.enterpriseId,
  sourceRevision: 2, sourceIsCurrent: true, requestedByCurrentMember: false, runId: "run-A", status: "succeeded", promptVersion: "itrade-trade-analysis/v2",
  parseErrorCode: null, reviewRevision: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...patch });
function fixture(options: { documents?: OverviewItemV2[]; leads?: OverviewItemV2[]; scope?: Partial<BusinessScope>; deny?: boolean; commitDeny?: boolean } = {}) {
  const docs = options.documents ?? [trade("doc-A")], leads = options.leads ?? [lead("lead-A")];
  const calls: { owner: string; recordId?: string; input: unknown }[] = [];
  let final = false, committed = false, sqlCount = 0;
  const scope: BusinessScope = { projectId: "project-A", enterpriseId: query.enterpriseId, workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true,
    tx: { $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      assert.equal(final, true, "Only the final original gate may run the existing cohort lock"); sqlCount++;
      const source = Array.isArray(sql) ? sql.join("?") : (sql as Prisma.Sql).sql;
      const parameters = Array.isArray(sql) ? values : (sql as Prisma.Sql).values;
      assert.ok(parameters.includes(scope.projectId)); assert.ok(parameters.includes(scope.enterpriseId)); assert.ok(parameters.includes(scope.memberId));
      const parents = [...docs.map(row => ({ id: row.recordId, kind: "trade-document", ownerMemberId: "other-member" })), ...(leads.length ? [{ id: "parent-A", kind: "marketing-task", ownerMemberId: "other-member" }] : [])];
      return source.includes("FOR SHARE OF r") ? parents : parents.map(row => ({ recordId: row.id }));
    } } as unknown as Prisma.TransactionClient, ...options.scope };
  const overview = { detailsV2: async (request: ClientRequest, metric: string, input: { asOf: string; days: string }) => {
    assert.equal(request, req); calls.push({ owner: "overview:" + metric, input });
    const items = metric === "trade-documents" ? docs : leads;
    return { enterpriseId: query.enterpriseId, asOf: input.asOf, to: input.asOf, from: new Date(Date.parse(input.asOf) - Number(input.days) * 86_400_000).toISOString(), days: Number(input.days),
      timeZone: "Asia/Shanghai", synthetic: true, recordVisibility: "own-or-assigned", schemaVersion: 2, metricId: metric, items, total: items.length, page: 1, pageSize: 20 };
  } } as unknown as BusinessOverviewService;
  const analysis = { list: async (request: ClientRequest, recordId: string, input: unknown) => {
    assert.equal(request, req); calls.push({ owner: "analysis:list", recordId, input });
    return { items: [analysisRow(recordId)], total: 1, page: 1, pageSize: 20 };
  }, detail: async (request: ClientRequest, recordId: string, id: string, input: unknown) => {
    assert.equal(request, req); calls.push({ owner: "analysis:detail", recordId, input });
    return { analysis: analysisRow(recordId), traceId: "trace-A", source: { revision: 2, draft: { documentType: "contract", text: "Original source", fields: [] } }, review: null,
      suggestion: { documentType: "contract", summary: "Original summary", items: [
        { id: "gap-A", kind: "data-gap", title: "Original gap", detail: "Saved detail", quote: "Original", occurrence: 1, start: 0, end: 8 },
        { id: "observation-A", kind: "observation", title: "Observation", detail: "Saved detail", quote: "Original", occurrence: 1, start: 0, end: 8 },
        { id: "logistics-A", kind: "logistics-check", title: "Original logistics", detail: "Saved detail", quote: "Original", occurrence: 1, start: 0, end: 8 },
      ] } } as AnalysisDetail;
  } } as TradeAnalysisService;
  const leadService = { detail: async (request: ClientRequest, id: string, input: unknown) => {
    assert.equal(request, req); calls.push({ owner: "leads:detail", input });
    return { lead: { id, enterpriseId: query.enterpriseId, sourceRecordId: "parent-A", campaignId: "campaign-A", publicationId: null, status: "contacted", synthetic: true, email: "must-not-leak@example.test", note: "must-not-leak" }, changes: [] };
  } } as unknown as LeadsService;
  const access: BusinessAccessPort = { async run(request, action, selection, operation) {
    assert.equal(request, req); assert.equal(action, "view"); assert.deepEqual(selection, { enterpriseId: query.enterpriseId, kind: "trade-document", event: "trade-document.overview-read" });
    if (options.deny) throw new ForbiddenException();
    final = true; const value = await operation(scope); if (options.commitDeny) throw new ForbiddenException(); committed = true; return value;
  } };
  return { service: new OperatingSummaryService(overview, analysis, leadService, access), analysis, overview, leadService, scope, calls, committed: () => committed, sqlCount: () => sqlCount };
}

test("fixed query permits only enterprise and 7/30/90 days, rejects arbitrary scope and snapshot selectors", () => {
  for (const days of ["7", "30", "90"]) assert.equal(summaryQuery({ ...query, days }).days, Number(days));
  for (const patch of [{ asOf: new Date().toISOString() }, { page: "2" }, { projectId: "foreign" }, { synthetic: false }, { memberId: "other" }, { days: "8" }, { days: 7 }, { days: ["7"] }, { enterpriseId: ["enterprise-A"] }])
    assert.throws(() => summaryQuery({ ...query, ...patch }), BadRequestException);
});
test("original reads select saved current analysis checks and actual follow-up state, with explicit bounded range", async () => {
  const f = fixture(), value = await f.service.read(req, query);
  assert.equal(f.committed(), true); assert.equal(f.sqlCount(), 2);
  assert.deepEqual(f.calls.map(call => call.owner), ["overview:trade-documents", "overview:lead-records", "analysis:list", "analysis:detail", "leads:detail"]);
  const first = f.calls[0].input as Record<string, unknown>;
  assert.deepEqual(f.calls[1].input, first); assert.deepEqual({ ...first, asOf: "same" }, { enterpriseId: query.enterpriseId, days: "7", asOf: "same", page: "1", pageSize: "20" });
  assert.equal(value.limit, 20); assert.equal(value.asOf, first.asOf); assert.equal(Date.parse(value.to) - Date.parse(value.from), 7 * 86_400_000);
  assert.ok(Date.parse(value.readAt) >= Date.parse(value.asOf));
  assert.equal(value.documents.items[0].state, "analyzed"); assert.deepEqual(value.documents.items[0].checks.map(item => item.kind), ["data-gap", "logistics-check"]);
  assert.equal(value.leads.items[0].status, "contacted", "Use the original lead read, not its older overview status");
  assert.doesNotMatch(JSON.stringify(value), /must-not-leak|quote|Saved detail|Original source|Original summary/);
});
test("empty authorized data is zero loaded records and never triggers document or lead reads", async () => {
  const f = fixture({ documents: [], leads: [] }), value = await f.service.read(req, query);
  assert.deepEqual(value.documents, { loaded: 0, total: 0, items: [] }); assert.deepEqual(value.leads, { loaded: 0, total: 0, items: [] });
  assert.equal(f.calls.length, 2); assert.equal(f.committed(), true);
});
test("latest failed/pending attempts do not fall back to older success, and unloaded history is unknown", async () => {
  for (const [status, expected] of [["failed", "needs-analysis"], ["running", "in-progress"], ["queued", "in-progress"]] as const) {
    const f = fixture({ leads: [] }); f.analysis.list = async () => ({ items: [analysisRow("doc-A", { status }), analysisRow("doc-A", { id: "older-success" })], total: 2, page: 1, pageSize: 20 });
    const value = await f.service.read(req, query); assert.equal(value.documents.items[0].state, expected); assert.deepEqual(value.documents.items[0].checks, []);
    assert.equal(f.calls.some(call => call.owner === "analysis:detail"), false);
  }
  for (const total of [0, 20, 21]) {
    const f = fixture({ leads: [] }); f.analysis.list = async () => ({ items: Array.from({ length: Math.min(total, 20) }, (_, i) => analysisRow("doc-A", { id: "old-" + i, sourceIsCurrent: false })), total, page: 1, pageSize: 20 });
    assert.equal((await f.service.read(req, query)).documents.items[0].state, total === 21 ? "history-not-loaded" : "needs-analysis");
  }
});
test("source errors, refused sources, missing suggestion and stale source version cannot become zero-risk summaries", async () => {
  for (const error of [new ServiceUnavailableException(), new ForbiddenException(), new UnauthorizedException()]) {
    const f = fixture(); f.analysis.list = async () => { throw error; };
    await assert.rejects(f.service.read(req, query), e => e === error); assert.equal(f.committed(), false);
  }
  for (const patch of [{ suggestion: null }, { traceId: undefined }, { analysis: analysisRow("doc-A", { sourceIsCurrent: false }) }]) {
    const f = fixture(), read = f.analysis.detail.bind(f.analysis); f.analysis.detail = async (...args) => ({ ...await read(...args), ...patch });
    await assert.rejects(f.service.read(req, query), ServiceUnavailableException);
  }
});
test("final original gate refuses enterprise/context changes, commit rejection and assignment revocation", async () => {
  for (const options of [{ deny: true }, { commitDeny: true }, { scope: { synthetic: false } }, { scope: { enterpriseId: "other-enterprise" } }, { scope: { recordVisibility: "enterprise" as const } }])
    await assert.rejects(fixture(options).service.read(req, query), ForbiddenException);
  const f = fixture(); f.scope.tx.$queryRaw = (async () => []) as typeof f.scope.tx.$queryRaw;
  await assert.rejects(f.service.read(req, query), ForbiddenException);
});
test("route keeps the original enterprise/plugin guards and read-only method", () => {
  assert.equal(Reflect.getMetadata(PATH_METADATA, OperatingSummaryController), "client/plugins/ai-itrade/operating-summary");
  assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, OperatingSummaryController).map((guard: { name: string }) => guard.name), ["ITradePrivateGuard", "ITradeEnterpriseClientGuard", "PluginEnabledGuard"]);
});
