import type { MarketingGeneration, MarketingGenerationDetail, MarketingResultExport, MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import { MARKETING_OPTIONS, validateMarketingDraft } from "../marketing-workbench/model";

export type ResultBinding = { enterpriseId: string; taskId: string; generationId: string };
export const validResultId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const integer = (value: unknown, min = 1, max = 2147483646) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const invalid = () => new Error("Invalid saved marketing result response");
function generation(row: MarketingGeneration, binding: ResultBinding) {
  if (!row || row.id !== binding.generationId || row.recordId !== binding.taskId || row.enterpriseId !== binding.enterpriseId
    || !integer(row.sourceRevision) || typeof row.sourceIsCurrent !== "boolean" || typeof row.requestedByCurrentMember !== "boolean"
    || !["queued", "running", "succeeded", "failed"].includes(row.status) || !integer(row.resultRevision, 0, 1000)
    || !(MARKETING_OPTIONS.languages as readonly string[]).includes(row.language) || row.promptVersion !== "itrade-marketing-copy/v1"
    || !(row.runId === null || validResultId(row.runId)) || !date(row.createdAt) || !date(row.updatedAt)
    || (row.outcomeUncertain !== undefined && typeof row.outcomeUncertain !== "boolean")
    || (row.status === "succeeded" ? !row.runId || row.resultRevision < 1 : row.resultRevision !== 0)
    || (row.status === "running" && !row.runId)
    || (row.status === "failed" ? !row.runId || row.errorCode !== "MODEL_FAILED" : row.errorCode !== null)) throw invalid();
  return row;
}
function version(row: MarketingResultVersion, runId: string | null) {
  if (!row || !integer(row.revision, 1, 1000) || typeof row.text !== "string" || !row.text.trim() || row.text.length > 20000
    || row.origin !== (row.revision === 1 ? "generated" : "edited") || !validResultId(row.actorMemberId)
    || !runId || row.runId !== runId || row.promptVersion !== "itrade-marketing-copy/v1" || !date(row.createdAt)) throw invalid();
  return row;
}
export function sameSavedVersion(a: MarketingResultVersion, b: MarketingResultVersion) {
  return a.revision === b.revision && a.text === b.text && a.origin === b.origin && a.actorMemberId === b.actorMemberId
    && a.runId === b.runId && a.promptVersion === b.promptVersion && a.createdAt === b.createdAt;
}
export function validateResultDetail(value: MarketingGenerationDetail, binding: ResultBinding, previous?: MarketingGenerationDetail | null) {
  const row = generation(value?.generation, binding);
  if (!Array.isArray(value.versions) || value.versions.length !== row.resultRevision || value.versions.length > 1000) throw invalid();
  const seen = new Set<number>();
  for (const v of value.versions) {
    version(v, row.runId);
    if (seen.has(v.revision) || v.revision > row.resultRevision) throw invalid();
    seen.add(v.revision);
  }
  if (previous) {
    const old = previous.generation;
    const nextVersions = new Map(value.versions.map(v => [v.revision, v]));
    if (old.sourceRevision !== row.sourceRevision || old.promptVersion !== row.promptVersion || old.language !== row.language
      || (old.runId && old.runId !== row.runId) || row.resultRevision < old.resultRevision
      || previous.versions.some(v => { const next = nextVersions.get(v.revision); return !next || !sameSavedVersion(v, next); })) throw invalid();
  }
  return value;
}
export function validateResultExport(value: MarketingResultExport, binding: ResultBinding, saved: MarketingGenerationDetail, revision: number) {
  const row = generation(value?.generation, binding), selected = saved.versions.find(v => v.revision === revision);
  if (value.format !== "ai-itrade-marketing-result/v1" || !date(value.exportedAt) || !selected
    || row.sourceRevision !== saved.generation.sourceRevision || row.runId !== saved.generation.runId || row.language !== saved.generation.language
    || value.source?.revision !== row.sourceRevision || !value.source.draft
    || Object.keys(validateMarketingDraft(value.source.draft, [binding.enterpriseId])).length
    || !sameSavedVersion(version(value.version, row.runId), selected) || revision > row.resultRevision) throw invalid();
  return value; // Preserve the original SideEffectFence receipt identity for the host's sink.
}
