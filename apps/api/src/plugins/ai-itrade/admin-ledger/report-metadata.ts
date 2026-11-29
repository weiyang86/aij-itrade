import { ServiceUnavailableException } from "@nestjs/common";

const invalid = (): never => { throw new ServiceUnavailableException("Ledger unavailable"); };
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function id(value: unknown): string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : invalid();
}
function revision(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 2_147_483_647 ? value : invalid();
}
function recognition(value: unknown, selectedRevision: number) {
  const row = object(value), sourceRevision = revision(row.sourceRevision), reviewedRevision = revision(row.reviewedRevision);
  if (row.promptVersion !== "itrade-trade-recognition/v1" || reviewedRevision !== sourceRevision + 1 || reviewedRevision > selectedRevision) return invalid();
  return { id: id(row.id), sourceRevision, reviewedRevision, runId: id(row.runId), traceId: id(row.traceId), promptVersion: row.promptVersion };
}
/** Defense in depth after the SQL projection: no stored JSON, file credentials or arbitrary nested keys escape. */
export function reportMetadata(value: unknown, selectedRevision: number): Record<string, unknown> {
  const row = object(value);
  if (row.format !== "json" || typeof row.formatVersion !== "number" || ![1, 2, 3].includes(row.formatVersion)) return invalid();
  const base = { reportId: id(row.reportId), format: "json", formatVersion: row.formatVersion };
  if (row.formatVersion === 1) return base;
  const source = row.recognition == null ? null : recognition(row.recognition, selectedRevision);
  if (row.formatVersion === 2) return source ? { ...base, recognition: source } : invalid();
  const analysis = object(row.analysis);
  if (analysis.sourceRevision !== selectedRevision || analysis.promptVersion !== "itrade-trade-analysis/v1") return invalid();
  return { ...base, ...(source ? { recognition: source } : {}), analysis: { id: id(analysis.id), revision: revision(analysis.revision),
    sourceRevision: revision(analysis.sourceRevision), runId: id(analysis.runId), traceId: id(analysis.traceId),
    promptVersion: analysis.promptVersion, confirmedBy: id(analysis.confirmedBy) } };
}
