export type RunStatus = "queued" | "running" | "succeeded" | "failed" | "unknown";
export type RunSummary = {
  runId: string; agentCode: string | null; agentRevision: number | null; catalogVersion: number | null;
  status: RunStatus; budgetStatus: "reserved" | "settled" | "released" | "unknown";
  failureCode: string | null; modelCode: string | null; createdAt: string; completedAt: string | null;
  estimatedCostNanos: string | null;
};
export type TraceShape = { redacted: true; kind: string; length?: string; fieldCount?: string } | null;
export type RunTrace = {
  id: string; attempt: number; capabilityCode: string | null; providerCode: string | null; modelCode: string | null;
  status: "running" | "succeeded" | "failed" | "unknown"; failureCategory: string | null;
  inputShape: TraceShape; outputShape: TraceShape;
  promptTokens: number | null; completionTokens: number | null; cachedTokens: number | null;
  costAmountNanos: string | null; costCurrency: string | null; costSource: "unreported" | "provider_reported";
  startedAt: string; completedAt: string | null;
};
export type RunDetail = RunSummary & {
  promptVersion: string | null; durationMs: number | null; traces: RunTrace[]; auditIds: string[];
  source: { kind: "marketing" | "trade"; href: string } | null; sourceStatus: "available" | "unmapped" | "unauthorized";
};
export type RunsPage = { items: RunSummary[]; total: number; page: number; pageSize: number };
export type RunMetadata = { format: "ai-itrade.run-metadata.v1"; redacted: true; run: RunDetail };
export type RunFilters = { status?: RunStatus; modelCode?: string; startAt?: string; endAt?: string };
/** Pass useAdmin.request; no token, ClientMember identity or business scope is accepted. */
export type ModelOperationsApi = <T>(path: string) => Promise<T>;
export type ModelOperationsProps = {
  api?: ModelOperationsApi; sessionKey: string; canRead: boolean; canExport: boolean; canReadAudit: boolean;
  revalidate?: () => Promise<void>;
};
export type ModelOperationsState = {
  filters: RunFilters; list: RunsPage | null; detail: RunDetail | null; runId: string;
  listLoading: boolean; detailLoading: boolean; exportLoading: boolean; error: string;
};
