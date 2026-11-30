import type { AdminRequest } from "../../../auth/auth.types";
import type { ModelRunsQuery } from "./dto";

export const ITRADE_ADMIN_MODEL_OPERATIONS_OWNER = "ITRADE_ADMIN_MODEL_OPERATIONS_OWNER";
export const MODEL_OPERATIONS_READ_PERMISSION = "admin.runtime.read";
/** Proposed minimal permission; root must review/register it before enabling export. */
export const MODEL_OPERATIONS_EXPORT_PERMISSION = "plugin.ai-itrade.model-operations.export";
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
export type RunSource = { kind: "marketing" | "trade"; href: string };
export type RunDetail = RunSummary & {
  promptVersion: string | null; durationMs: number | null; traces: RunTrace[]; auditIds: string[];
  source: RunSource | null; sourceStatus: "available" | "unmapped" | "unauthorized";
};
export type RunsPage = { items: RunSummary[]; total: number; page: number; pageSize: number };

/** Root implements this in the ORIGINAL AI owner, never with a permissive fallback.
 * EVERY call must revalidate the live SysUser session, admin.runtime.read, current project,
 * ai-itrade + aij-ai lifecycle, and select only that project's persisted AiAgentRun/job traces.
 * list is true database pagination/filtering (model filter uses a trusted snapshot/trace relation),
 * not paging the usage endpoint's latest 50. read/export use the exact same projection.
 * export additionally authorizes MODEL_OPERATIONS_EXPORT_PERMISSION in the same transaction.
 * No input/output/snapshot/request headers/CID/member data may enter this port.
 * source is null unless Run -> saved business record is proven AND AdminBusinessAccess checks
 * explicit enterprise grant + ledger permission. A read grant does not authorize business export.
 * auditIds contain only IDs the original audit owner has separately authorized for safe reading.
 * Record query/export audit through the existing audit owner; fail closed if audit commit fails.
 */
export interface AdminModelOperationsOwner {
  list(request: AdminRequest, query: ModelRunsQuery): Promise<RunsPage>;
  read(request: AdminRequest, runId: string): Promise<RunDetail>;
  export(request: AdminRequest, runId: string): Promise<RunDetail>;
}
