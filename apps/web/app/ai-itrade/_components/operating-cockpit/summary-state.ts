import { overviewFailure, validateRange } from "../business-overview/model";
import { safeRecordTargetV2 } from "../business-overview-extension/model";
import type { BusinessOverviewSnapshotV2, OpenOverviewRecordV2 } from "../business-overview-extension/types";
import type { OperatingSummary, OperatingSummaryApi } from "./summary-types";

const invalid = (): never => { throw new Error("Invalid operating summary"); };
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const utc = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export function validateSummary(value: OperatingSummary, scope: BusinessOverviewSnapshotV2) {
  validateRange(value, scope.enterpriseId, scope.days, scope.synthetic);
  if (value.recordVisibility !== scope.recordVisibility || value.limit !== 20 || !utc(value.readAt)
    || Date.parse(value.asOf) < Date.parse(scope.asOf) || Date.parse(value.readAt) < Date.parse(value.asOf)) invalid();
  for (const page of [value.documents, value.leads]) {
    if (!page || !integer(page.total) || !integer(page.loaded) || !Array.isArray(page.items)
      || page.loaded !== page.items.length || page.loaded !== Math.min(20, page.total)) invalid();
  }
  const records = [...value.documents.items.map(row => row.record), ...value.leads.items];
  if (new Set(records.map(row => row?.id)).size !== records.length) invalid();
  for (const row of records) {
    if (!row || !id(row.id) || !id(row.recordId) || !safeRecordTargetV2(row) || typeof row.title !== "string" || !row.title.trim()
      || !utc(row.createdAt) || Date.parse(row.createdAt) < Date.parse(value.from) || Date.parse(row.createdAt) >= Date.parse(value.to)) invalid();
  }
  for (const row of value.documents.items) {
    if (row.record.kind !== "trade" || !["analyzed", "needs-analysis", "in-progress", "history-not-loaded"].includes(row.state)
      || !(row.analysisId === null || id(row.analysisId)) || !Array.isArray(row.checks) || row.checks.length > 50
      || row.state !== "analyzed" && row.checks.length || row.state === "analyzed" && !row.analysisId
      || new Set(row.checks.map(check => check?.id)).size !== row.checks.length) invalid();
    for (const check of row.checks) if (!check || !id(check.id) || !["data-gap", "logistics-check"].includes(check.kind)
      || typeof check.title !== "string" || !check.title.trim() || check.title.length > 200) invalid();
  }
  for (const row of value.leads.items) if (row.kind !== "lead" || !["new", "contacted", "qualified", "closed"].includes(row.status)) invalid();
  return value;
}
export type OperatingSummaryState = { value: OperatingSummary | null; pending: boolean; denied: boolean; error: string | null };
export const emptySummary = (): OperatingSummaryState => ({ value: null, pending: false, denied: false, error: null });
export function createOperatingSummaryController(options: { api?: OperatingSummaryApi; scope: BusinessOverviewSnapshotV2; onOpenRecord?: (record: OpenOverviewRecordV2) => void }) {
  let state = emptySummary(), epoch = 0, disposed = false, abort: AbortController | null = null;
  let api = options.api, opener = options.onOpenRecord;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<OperatingSummaryState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setApi(next?: OperatingSummaryApi) { api = next; },
    setOnOpenRecord(next?: typeof opener) { opener = next; },
    async start() { disposed = false; await controller.refresh(); },
    async refresh() {
      if (disposed || state.denied) return;
      cancel(); const generation = epoch; abort = new AbortController();
      set({ value: null, pending: true, error: null });
      const active = () => !disposed && generation === epoch;
      try {
        if (!api) throw new Error("Operating summary unavailable");
        const value = await api.read({ enterpriseId: options.scope.enterpriseId, days: options.scope.days, signal: abort.signal });
        if (active()) set({ value: validateSummary(value, options.scope) });
      } catch (error) {
        if (active()) { const failure = overviewFailure(error); set({ value: null, denied: failure.denied, error: failure.denied ? failure.message : "风险与待办读取失败，请重试；当前不能判断数量。" }); }
      } finally { if (active()) set({ pending: false }); }
    },
    open(id: string) {
      if (disposed || state.denied || state.pending || !opener || !state.value) return;
      const row = [...state.value.documents.items.map(item => item.record), ...state.value.leads.items].find(item => item.id === id);
      if (row && safeRecordTargetV2(row)) opener(row.kind === "lead" || row.kind === "publication"
        ? { kind: row.kind, id: row.id, recordId: row.recordId, href: row.href, campaignId: row.campaignId, publicationId: row.publicationId }
        : { kind: row.kind, id: row.id, recordId: row.recordId, href: row.href });
    },
    dispose() { disposed = true; cancel(); set(emptySummary()); },
  };
  return controller;
}
export type OperatingSummaryController = ReturnType<typeof createOperatingSummaryController>;
