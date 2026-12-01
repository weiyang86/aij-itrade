import type { MarketingGeneration } from "../marketing-workbench/marketing-generation-api";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import { validatePlanSource, validatePlanSummary, validatePlanVersion } from "../marketing-plan/model";
import type { PlanSource } from "../marketing-plan/types";
import type { PlanGenerationBinding, SavedPlanSelection } from "./types";

const invalid = (): never => { throw new Error("Invalid saved plan generation binding"); };
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v);
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/i.test(v);
const int = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max;
const sourceTuple = (s: PlanSource) => [s.sourceId, s.kind, s.documentId, s.sourceRevision, s.publicationId, s.title, s.contentSha256,
  s.authorMemberId, s.fileId, s.fileChecksum, s.parserVersion, s.pages.map(p => [p.page, p.start, p.end])];
export const sourceBindingKey = (sources: readonly PlanSource[]) => JSON.stringify(sources.map(sourceTuple).sort((a, b) => String(a[2]).localeCompare(String(b[2]))));
export const bindingKey = (b: PlanGenerationBinding) => JSON.stringify([b.generationId, b.recordId, b.enterpriseId, b.sourceRevision,
  b.planId, b.planRevision, b.taskDigest, b.planVersionDigest, sourceBindingKey(b.sources), b.requestDigest, b.boundAt, b.inputMode]);

/** Additional binding validation only. Original controller continues to validate canonical results/versions/export. */
export function validatePlanGenerationBinding(raw: unknown, generation: MarketingGeneration, task: SavedMarketingTask): PlanGenerationBinding {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid();
  const v = raw as PlanGenerationBinding;
  const keys = ["generationId", "recordId", "enterpriseId", "sourceRevision", "planId", "planRevision", "taskDigest", "planVersionDigest", "sources", "requestDigest", "boundAt", "inputMode"];
  if (Object.keys(v).length !== keys.length || Object.keys(v).some(k => !keys.includes(k))
    || v.generationId !== generation.id || v.recordId !== generation.recordId || v.recordId !== task.id
    || v.enterpriseId !== generation.enterpriseId || v.enterpriseId !== task.enterpriseId
    || !int(v.sourceRevision, 2147483646) || v.sourceRevision !== generation.sourceRevision || !uuid(v.planId)
    || !int(v.planRevision, 1000) || !hash(v.taskDigest) || !hash(v.planVersionDigest) || !hash(v.requestDigest)
    || v.inputMode !== "saved-plan-goal-json/v1" || typeof v.boundAt !== "string" || !Number.isFinite(Date.parse(v.boundAt)) || new Date(v.boundAt).toISOString() !== v.boundAt
    || !Array.isArray(v.sources) || v.sources.length < 1 || v.sources.length > 3) return invalid();
  v.sources.forEach(validatePlanSource);
  if (new Set(v.sources.map(s => s.documentId)).size !== v.sources.length) return invalid();
  return v;
}
export function validateSavedPlanSelection(selection: SavedPlanSelection | null, task: SavedMarketingTask): SavedPlanSelection {
  if (!selection) return invalid();
  const plan = validatePlanSummary(selection.plan, { enterpriseId: task.enterpriseId, recordId: task.id, taskRevision: task.revision });
  validatePlanVersion(selection.version, plan);
  if (!uuid(plan.planId) || plan.status !== "succeeded" || plan.outcomeUncertain || !plan.sourceIsCurrent || plan.sourceRevision !== task.revision) return invalid();
  return selection;
}
export function matchesSelection(binding: PlanGenerationBinding, selection: SavedPlanSelection): boolean {
  return binding.planId === selection.plan.planId && binding.planRevision === selection.version.revision
    && binding.sourceRevision === selection.plan.sourceRevision && binding.taskDigest === selection.plan.taskDigest
    && sourceBindingKey(binding.sources) === sourceBindingKey(selection.plan.sources);
}
