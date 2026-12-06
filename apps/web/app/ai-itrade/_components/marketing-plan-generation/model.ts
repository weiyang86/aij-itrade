import type { MarketingGeneration } from "../marketing-workbench/marketing-generation-api";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import { validatePlanSource, validatePlanSummary, validatePlanVersion } from "../marketing-plan/model";
import type { PlanSource } from "../marketing-plan/types";
import type { PlanGenerationBinding, SavedPlanSelection } from "./types";
import { compatibleTaskRevision, planMatchesSavedTask, planTaskBlockReason } from "../marketing-plan/eligibility";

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
  if (!uuid(plan.planId) || plan.status !== "succeeded" || plan.outcomeUncertain || !planMatchesSavedTask(plan, task)) return invalid();
  return selection;
}
export function savedPlanSelectionBlockReason(selection: SavedPlanSelection | null, task: SavedMarketingTask): string | null {
  if (!selection) return "尚未选择当前任务可用的已保存方案，请到 2.4 从方案历史载入已有方案。尚无方案时，再到 2.3 选择资料生成。";
  const taskReason = planTaskBlockReason(selection.plan, task);
  if (taskReason) return taskReason;
  if (selection.plan.outcomeUncertain) return "这份方案的生成结果尚未确认，请回 2.4 核对原请求，勿重复生成。";
  if (["queued", "running"].includes(selection.plan.status)) return "方案正在等待或生成，请回 2.4 查看本次结果，完成后再继续。";
  try { validateSavedPlanSelection(selection, task); return null; }
  catch { return "尚未选择可用的已保存方案版本，请回 2.4 重新载入并选择保存版本；已有成果仍可查看。"; }
}
export function matchesSelection(binding: PlanGenerationBinding, selection: SavedPlanSelection): boolean {
  return binding.planId === selection.plan.planId && binding.planRevision === selection.version.revision
    && binding.recordId === selection.plan.recordId && binding.enterpriseId === selection.plan.enterpriseId
    && planMatchesSavedTask(selection.plan, { id: binding.recordId, enterpriseId: binding.enterpriseId, revision: binding.sourceRevision })
    && binding.sourceRevision === compatibleTaskRevision(selection.plan) && binding.taskDigest === selection.plan.taskDigest
    && sourceBindingKey(binding.sources) === sourceBindingKey(selection.plan.sources);
}
