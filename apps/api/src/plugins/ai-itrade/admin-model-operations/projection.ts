import { ServiceUnavailableException } from "@nestjs/common";
import type { RunDetail, RunsPage, RunSource, RunSummary, RunTrace, TraceShape } from "./owner.port";

const unavailable = () => new ServiceUnavailableException("Run owner contract unavailable");
const object = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== "object" || Array.isArray(v)) throw unavailable(); return v as Record<string, unknown>; };
const id = (v: unknown): string => { if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) throw unavailable(); return v; };
const code = (v: unknown): string | null => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(v) ? v : null;
// Preserve AiTraceQueryService.safeCode exactly; detail must not widen Trace disclosure.
const traceCode = (v: unknown): string | null => typeof v === "string" && /^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(v) ? v : null;
const count = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const nanos = (v: unknown): string | null => typeof v === "string" && /^\d{1,40}$/.test(v) ? v : null;
const date = (v: unknown): string => { if (!(typeof v === "string" || v instanceof Date) || !Number.isFinite(new Date(v).getTime())) throw unavailable(); return new Date(v).toISOString(); };
const nullableDate = (v: unknown) => v == null ? null : date(v);
const choice = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => values.includes(v as T) ? v as T : fallback;
const array = (v: unknown): unknown[] => { if (!Array.isArray(v)) throw unavailable(); return v; };
const kinds = ["null", "string", "number", "boolean", "array", "object", "depth_limited", "unsupported"];
const buckets = ["0", "1-4", "5-16", "17-64", "65+"];
function shape(v: unknown): TraceShape {
  if (v == null) return null;
  const s = object(v), kind = choice(s.kind, kinds, "unsupported");
  return { redacted: true, kind,
    ...(["string", "array"].includes(kind) && buckets.includes(s.length as string) ? { length: s.length as string } : {}),
    ...(kind === "object" && buckets.includes(s.fieldCount as string) ? { fieldCount: s.fieldCount as string } : {}) };
}
export function runSummary(value: unknown): RunSummary {
  const r = object(value);
  return { runId: id(r.runId), agentCode: code(r.agentCode), agentRevision: count(r.agentRevision), catalogVersion: count(r.catalogVersion),
    status: choice(r.status, ["queued", "running", "succeeded", "failed", "unknown"], "unknown"),
    budgetStatus: choice(r.budgetStatus, ["reserved", "settled", "released", "unknown"], "unknown"), failureCode: code(r.failureCode),
    modelCode: code(r.modelCode), createdAt: date(r.createdAt), completedAt: nullableDate(r.completedAt), estimatedCostNanos: nanos(r.estimatedCostNanos) };
}
function trace(value: unknown): RunTrace {
  const t = object(value), attempt = count(t.attempt);
  if (!attempt) throw unavailable();
  const reported = t.costSource === "provider_reported";
  const failures = ["configuration_unavailable", "capability_unavailable", "budget_denied", "credential_unavailable", "provider_unavailable",
    "invalid_provider_response", "provider_error", "timeout", "execution_error"];
  return { id: id(t.id), attempt, capabilityCode: traceCode(t.capabilityCode), providerCode: traceCode(t.providerCode), modelCode: traceCode(t.modelCode),
    status: choice(t.status, ["running", "succeeded", "failed", "unknown"], "unknown"),
    failureCategory: failures.includes(t.failureCategory as string) ? t.failureCategory as string : null,
    inputShape: shape(t.inputShape), outputShape: shape(t.outputShape), promptTokens: count(t.promptTokens), completionTokens: count(t.completionTokens), cachedTokens: count(t.cachedTokens),
    costAmountNanos: reported ? nanos(t.costAmountNanos) : null,
    costCurrency: reported && typeof t.costCurrency === "string" && /^[A-Z]{3}$/.test(t.costCurrency) ? t.costCurrency : null,
    costSource: reported ? "provider_reported" : "unreported", startedAt: date(t.startedAt), completedAt: nullableDate(t.completedAt) };
}
function source(value: unknown): RunSource | null {
  if (value == null) return null;
  const s = object(value);
  if ((s.kind !== "marketing" && s.kind !== "trade") || typeof s.href !== "string"
    || !new RegExp(`^/admin/plugins/ai-itrade/records/${s.kind}\\?enterpriseId=[A-Za-z0-9_-]{1,128}$`).test(s.href)) throw unavailable();
  return { kind: s.kind, href: s.href };
}
export function runDetail(value: unknown): RunDetail {
  const r = object(value);
  if (!["available", "unmapped", "unauthorized"].includes(r.sourceStatus as string)) throw unavailable();
  const status = r.sourceStatus as RunDetail["sourceStatus"];
  const link = status === "available" ? source(r.source) : null;
  if (status === "available" && !link) throw unavailable();
  return { ...runSummary(r), promptVersion: code(r.promptVersion), durationMs: count(r.durationMs),
    traces: array(r.traces).map(trace), auditIds: array(r.auditIds).map(id), source: link, sourceStatus: status };
}
export function runsPage(value: unknown, page: number, pageSize: number): RunsPage {
  const r = object(value), total = count(r.total), items = array(r.items);
  if (total === null || r.page !== page || r.pageSize !== pageSize || items.length > pageSize || total < items.length) throw unavailable();
  return { items: items.map(runSummary), total, page, pageSize };
}
