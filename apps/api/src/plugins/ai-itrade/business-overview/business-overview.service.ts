import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope, BusinessAccessPort } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { enterpriseSelection } from "../trade-documents/dto";
import { lockCohort, type CohortRecord } from "./cohort";
import { metricId, overviewQuery } from "./input";
import { DEFINITIONS, metricRows, TABLES } from "./metrics";
import { recognitionRows, validRecognitions, type RecognitionRow } from "./recognitions";
import { METRIC_IDS, type BusinessOverview, type BusinessOverviewDetails, type MetricId, type OverviewItem, type OverviewMetadata, type OverviewWindow } from "./types";
import type { QuestionSnapshot } from "../question-runtime/types";
import type { DecisionSnapshot } from "../business-questions/decision-types";
import { DEFINITIONS_V2, TABLES_V2, isExtensionMetric, metricIdV2, readExtensionMetric } from "../business-overview-extension/metrics";
import { METRIC_IDS_V2, type BusinessOverviewV2, type BusinessOverviewDetailsV2 } from "../business-overview-extension/types";

type StoredItem = Omit<OverviewItem, "href" | "createdAt"> & { createdAt: Date | string };
type MetricPage = { total: number; items: StoredItem[] };
const unavailable = () => new ServiceUnavailableException({ code: "BUSINESS_OVERVIEW_UNAVAILABLE" });
const metricUnavailable = () => new ServiceUnavailableException({ code: "BUSINESS_OVERVIEW_METRIC_UNAVAILABLE" });
function item(row: StoredItem): OverviewItem {
  const record = encodeURIComponent(row.recordId);
  const href = row.kind === "campaign" ? `/ai-itrade/campaigns?campaignId=${encodeURIComponent(row.id)}&recordId=${record}`
    : row.kind === "marketing" ? `/ai-itrade/marketing?recordId=${record}` : `/ai-itrade/trade-documents?recordId=${record}`;
  // Explicit projection: recognition suggestions/source text and SQL internals never leave this service.
  return { id: row.id, recordId: row.recordId, kind: row.kind, title: row.title, createdAt: new Date(row.createdAt).toISOString(), href };
}

/** Read-only business projections. The existing gate alone owns identity, authorization, audit and transaction commit. */
@Injectable()
export class BusinessOverviewService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort) {}

  /** Decision facts use the exact V2 relations, on the caller's original authorized transaction. */
  async decisionSnapshotInScope(s: BusinessScope, days: 7 | 30 | 90): Promise<DecisionSnapshot> {
    const q = overviewQuery({ enterpriseId: s.enterpriseId, days: String(days) }, new Date(Date.now()));
    const installed = await this.installed(s, TABLES_V2);
    if (METRIC_IDS_V2.some(id => !DEFINITIONS_V2[id].tables.every(table => installed.has(table)))) throw metricUnavailable();
    const cohort = await lockCohort(s), metrics: DecisionSnapshot["metrics"] = [], sources: DecisionSnapshot["sources"] = [];
    const ids = new Set<string>();
    for (const id of METRIC_IDS_V2) {
      const pagination = { page: 1, pageSize: 501 };
      const page = isExtensionMetric(id) ? await readExtensionMetric(s, cohort, id, q, pagination)
        : await this.readMetric(s, cohort, id, q, pagination).then(value => ({ total: value.total, items: value.items.map(item) }));
      if (page.total > 500 || page.items.length !== page.total) throw new ServiceUnavailableException({ code: "QUESTION_SOURCE_LIMIT_EXCEEDED" });
      const { label, definition, timeField, dedupKey } = DEFINITIONS_V2[id];
      metrics.push({ id, label, definition, timeField, dedupKey, status: "ready", value: page.total });
      for (const row of page.items) ids.add(row.recordId);
      for (const row of page.items.slice(0, 1)) if (sources.length < 10) sources.push({ ...row, title: row.title.slice(0, 160), metricId: id });
    }
    if (ids.size > 500) throw new ServiceUnavailableException({ code: "QUESTION_SOURCE_LIMIT_EXCEEDED" });
    return { ...this.metadata(s, q), metrics, sources, sourceRecordIds: [...ids].sort() };
  }

  /** Trusted internal caller already holds the ORIGINAL gate transaction. Never a controller input. */
  async questionSnapshotInScope(s: BusinessScope, days: 7 | 30 | 90, selected: readonly MetricId[]): Promise<QuestionSnapshot> {
    const q = overviewQuery({ enterpriseId: s.enterpriseId, days: String(days) }, new Date(Date.now()));
    const installed = await this.installed(s);
    if (!selected.length || new Set(selected).size !== selected.length || selected.some(id => !METRIC_IDS.includes(id)
      || !DEFINITIONS[id].tables.every(table => installed.has(table)))) throw metricUnavailable();
    const cohort = await lockCohort(s), metrics: BusinessOverview["metrics"] = [], sources: QuestionSnapshot["sources"] = [];
    const ids = new Set<string>();
    for (const id of selected) {
      const page = await this.readMetric(s, cohort, id, q, { page: 1, pageSize: 501 });
      if (page.total > 500 || page.items.length !== page.total) throw new ServiceUnavailableException({ code: "QUESTION_SOURCE_LIMIT_EXCEEDED" });
      metrics.push({ id, label: DEFINITIONS[id].label, definition: DEFINITIONS[id].definition,
        timeField: DEFINITIONS[id].timeField, dedupKey: DEFINITIONS[id].dedupKey, status: "ready", value: page.total });
      for (const row of page.items) ids.add(row.recordId);
      for (const row of page.items.slice(0, 2)) if (sources.length < 10) sources.push({ ...item(row), title: row.title.slice(0, 160), metricId: id });
    }
    if (ids.size > 500) throw new ServiceUnavailableException({ code: "QUESTION_SOURCE_LIMIT_EXCEEDED" });
    return { ...this.metadata(s, q), metrics, sources, sourceRecordIds: [...ids].sort() };
  }

  overview(request: ClientRequest, input: unknown): Promise<BusinessOverview> {
    return this.access.run(request, "view", { enterpriseId: enterpriseSelection(input), kind: "trade-document", event: "trade-document.overview-read" }, async s => {
      const q = overviewQuery(input, new Date(Date.now()));
      const installed = await this.installed(s);
      const available = METRIC_IDS.filter(id => DEFINITIONS[id].tables.every(table => installed.has(table)));
      const cohort = available.length ? await lockCohort(s) : [];
      const metrics: BusinessOverview["metrics"] = [];
      // Keep all statements on the original gate transaction, in lock order; no nested transactions/model calls.
      for (const id of METRIC_IDS) {
        const { label, definition, timeField, dedupKey } = DEFINITIONS[id];
        const common = { id, label, definition, timeField, dedupKey };
        if (!available.includes(id)) metrics.push({ ...common, value: null, status: "unavailable", reason: "DATA_SOURCE_NOT_INSTALLED" });
        else metrics.push({ ...common, value: (await this.readMetric(s, cohort, id, q)).total, status: "ready" });
      }
      return { ...this.metadata(s, q), metrics };
    });
  }

  details(request: ClientRequest, selectedMetric: string, input: unknown): Promise<BusinessOverviewDetails> {
    return this.access.run(request, "view", { enterpriseId: enterpriseSelection(input), kind: "trade-document", event: "trade-document.overview-details" }, async s => {
      const id = metricId(selectedMetric), q = overviewQuery(input, new Date(Date.now()), true);
      const installed = await this.installed(s);
      if (!DEFINITIONS[id].tables.every(table => installed.has(table))) throw metricUnavailable();
      const cohort = await lockCohort(s);
      const page = await this.readMetric(s, cohort, id, q, { page: q.page, pageSize: q.pageSize });
      return { ...this.metadata(s, q), metricId: id, items: page.items.map(item), total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  /** Root strips and strictly validates the HTTP v=2 selector; input retains the original query contract. */
  overviewV2(request: ClientRequest, input: unknown): Promise<BusinessOverviewV2> {
    return this.access.run(request, "view", { enterpriseId: enterpriseSelection(input), kind: "trade-document", event: "trade-document.overview-read" }, async s => {
      const q = overviewQuery(input, new Date(Date.now()));
      const installed = await this.installed(s, TABLES_V2);
      const available = METRIC_IDS_V2.filter(id => DEFINITIONS_V2[id].tables.every(table => installed.has(table)));
      const cohort = available.length ? await lockCohort(s) : [];
      const metrics: BusinessOverviewV2["metrics"] = [];
      for (const id of METRIC_IDS_V2) {
        const { label, definition, timeField, dedupKey } = DEFINITIONS_V2[id], common = { id, label, definition, timeField, dedupKey };
        if (!available.includes(id)) metrics.push({ ...common, value: null, status: "unavailable", reason: "DATA_SOURCE_NOT_INSTALLED" });
        else {
          const page = isExtensionMetric(id) ? await readExtensionMetric(s, cohort, id, q) : await this.readMetric(s, cohort, id, q);
          metrics.push({ ...common, value: page.total, status: "ready" });
        }
      }
      return { ...this.metadata(s, q), schemaVersion: 2, metrics };
    });
  }

  detailsV2(request: ClientRequest, selectedMetric: string, input: unknown): Promise<BusinessOverviewDetailsV2> {
    return this.access.run(request, "view", { enterpriseId: enterpriseSelection(input), kind: "trade-document", event: "trade-document.overview-details" }, async s => {
      const id = metricIdV2(selectedMetric), q = overviewQuery(input, new Date(Date.now()), true);
      const installed = await this.installed(s, TABLES_V2);
      if (!DEFINITIONS_V2[id].tables.every(table => installed.has(table))) throw metricUnavailable();
      const cohort = await lockCohort(s), pagination = { page: q.page, pageSize: q.pageSize };
      const page = isExtensionMetric(id) ? await readExtensionMetric(s, cohort, id, q, pagination)
        : await this.readMetric(s, cohort, id, q, pagination).then(value => ({ total: value.total, items: value.items.map(item) }));
      return { ...this.metadata(s, q), schemaVersion: 2, metricId: id, items: page.items, total: page.total, ...pagination };
    });
  }

  private metadata(s: BusinessScope, w: OverviewWindow): OverviewMetadata {
    return { enterpriseId: s.enterpriseId, asOf: w.asOf, from: w.from, to: w.to, days: w.days, timeZone: "Asia/Shanghai",
      recordVisibility: s.recordVisibility, synthetic: s.synthetic };
  }
  private async installed(s: BusinessScope, required: readonly string[] = TABLES): Promise<Set<string>> {
    const tables = await s.tx.$queryRaw<{ name: string; installed: boolean }[]>(Prisma.sql`
      SELECT name, to_regclass('public.' || name) IS NOT NULL AS installed
      FROM unnest(ARRAY[${Prisma.join(required)}]::text[]) AS sources(name)`);
    if (tables.length !== required.length || tables.some(row => !required.includes(row.name))) throw unavailable();
    return new Set(tables.filter(row => row.installed).map(row => row.name));
  }
  private async readMetric(s: BusinessScope, cohort: readonly CohortRecord[], id: MetricId, w: OverviewWindow,
    pagination?: { page: number; pageSize: number }): Promise<MetricPage> {
    if (!cohort.length) return { total: 0, items: [] };
    if (id === "recognized-documents") {
      const rows = validRecognitions(await s.tx.$queryRaw<RecognitionRow[]>(recognitionRows(s, cohort, w)));
      const start = pagination ? (pagination.page - 1) * pagination.pageSize : 0;
      return { total: rows.length, items: pagination ? rows.slice(start, start + pagination.pageSize) : [] };
    }
    // A single SQL snapshot computes both total and page, including pages beyond the last item.
    const [result] = await s.tx.$queryRaw<MetricPage[]>(Prisma.sql`
      WITH visible AS (${metricRows(s, cohort, id, w)})
      SELECT (SELECT count(*)::int FROM visible) AS total,
        (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id DESC), '[]'::jsonb)
          FROM (SELECT * FROM visible ORDER BY "createdAt" DESC, id DESC
            LIMIT ${pagination?.pageSize ?? 0} OFFSET ${pagination ? (pagination.page - 1) * pagination.pageSize : 0}) p) AS items`);
    if (!result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.items)) throw unavailable();
    return result;
  }
}
