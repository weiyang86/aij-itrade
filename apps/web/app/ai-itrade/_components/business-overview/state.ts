import { PAGE_SIZE, overviewFailure, safeRecordTarget, validateDetails, validateOverview } from "./model";
import type { BusinessOverviewApi, BusinessOverviewSnapshot, MetricId, OpenOverviewRecord, OverviewDays, OverviewDetails } from "./types";

export type BusinessOverviewState = Readonly<{
  days: OverviewDays; overview: BusinessOverviewSnapshot | null; selectedMetric: MetricId | null;
  details: OverviewDetails | null; requestedPage: number; pending: "overview" | "details" | null;
  error: string | null; denied: boolean;
}>;
const empty = (days: OverviewDays): BusinessOverviewState => ({ days, overview: null, selectedMetric: null, details: null, requestedPage: 1, pending: null, error: null, denied: false });

/** Memory-only UI state; totals, visibility, time bounds and authorization remain server-owned. */
export function createBusinessOverviewController(options: {
  api: BusinessOverviewApi; enterpriseId: string; synthetic?: boolean;
  onOpenRecord?: (record: OpenOverviewRecord) => void;
}) {
  let api = options.api, openRecord = options.onOpenRecord, state = empty(30);
  let epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<BusinessOverviewState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  async function run(kind: "overview" | "details", operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || state.denied) return;
    cancel(); const token = epoch; abort = new AbortController();
    const active = () => !disposed && token === epoch;
    set({ pending: kind, error: null });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (active()) {
        const failure = overviewFailure(error);
        if (failure.denied) { cancel(); set({ ...empty(state.days), denied: true, error: failure.message }); }
        else set({ error: failure.message });
      }
    } finally { if (active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() { disposed = false; return controller.refresh(); },
    dispose() { disposed = true; cancel(); set(empty(state.days)); },
    setApi(next: BusinessOverviewApi) { api = next; },
    setOnOpenRecord(next?: (record: OpenOverviewRecord) => void) { openRecord = next; },
    refresh(days: OverviewDays = state.days) {
      if (disposed || state.denied || ![7, 30, 90].includes(days)) return Promise.resolve();
      // Clear counts AND detail synchronously, including old asOf, before a new range is requested.
      cancel(); set(empty(days));
      return run("overview", async (signal, active) => {
        const result = await api.overview({ enterpriseId: options.enterpriseId, days, signal });
        if (!active()) return;
        const overview = validateOverview(result, options.enterpriseId, days, options.synthetic);
        set({ overview });
      });
    },
    selectMetric(metricId: MetricId) { return controller.page(1, metricId); },
    page(page = state.requestedPage, metricId = state.selectedMetric) {
      const overview = state.overview;
      if (disposed || state.denied || !overview || !metricId || !Number.isSafeInteger(page) || page < 1
        || overview.metrics.find(m => m.id === metricId)?.status !== "ready") return Promise.resolve();
      if (state.pending === "details" && state.selectedMetric === metricId && state.requestedPage === page) return Promise.resolve();
      if (state.details && state.selectedMetric === metricId && page > Math.max(1, Math.ceil(state.details.total / PAGE_SIZE))) return Promise.resolve();
      set({ selectedMetric: metricId, details: null, requestedPage: page });
      return run("details", async (signal, active) => {
        const result = await api.details({ enterpriseId: options.enterpriseId, days: overview.days, asOf: overview.asOf, metricId, page, pageSize: PAGE_SIZE, signal });
        if (!active()) return;
        set({ details: validateDetails(result, overview, metricId, page) });
      });
    },
    open(id: string) {
      if (disposed || state.denied || state.pending || !openRecord) return;
      const row = state.details?.items.find(item => item.id === id);
      if (row && safeRecordTarget(row)) openRecord({ kind: row.kind, recordId: row.recordId, id: row.id, href: row.href });
    },
  };
  return controller;
}
export type BusinessOverviewController = ReturnType<typeof createBusinessOverviewController>;
