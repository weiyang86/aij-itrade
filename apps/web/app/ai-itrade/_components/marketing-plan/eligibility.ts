import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import type { PlanSummary } from "./types";

type SavedTaskScope = Pick<SavedMarketingTask, "id" | "enterpriseId" | "revision">;

/** Server compatibility is scoped to the exact saved task, never to unsaved input.
 * Keep historical sourceRevision/taskDigest untouched; old servers remain strict. */
export function planMatchesSavedTask(plan: PlanSummary | null | undefined, task: SavedTaskScope | null | undefined): boolean {
  if (!plan || !task || plan.recordId !== task.id || plan.enterpriseId !== task.enterpriseId
    || !Number.isSafeInteger(task.revision) || task.revision < 1) return false;
  if (plan.taskCompatibility !== undefined) return plan.taskCompatibility.currentRevision === task.revision
    && plan.taskCompatibility.contentUnchanged === true;
  return plan.sourceIsCurrent === true && plan.sourceRevision === task.revision;
}

/** Revision for a NEW generation. Existing generation bindings keep their own revision. */
export function compatibleTaskRevision(plan: PlanSummary): number {
  return plan.taskCompatibility?.currentRevision ?? plan.sourceRevision;
}

export function planContentChangedForSavedTask(plan: PlanSummary | null | undefined, task: SavedTaskScope | null | undefined): boolean {
  return !!plan && !!task && plan.recordId === task.id && plan.enterpriseId === task.enterpriseId
    && plan.taskCompatibility?.currentRevision === task.revision && plan.taskCompatibility.contentUnchanged === false;
}

export function planTaskBlockReason(plan: PlanSummary, task: SavedTaskScope): string | null {
  if (planMatchesSavedTask(plan, task)) return null;
  if (plan.recordId !== task.id || plan.enterpriseId !== task.enterpriseId) return "此方案属于其他任务，请在 2.4 选择当前任务的已保存方案。";
  if (planContentChangedForSavedTask(plan, task))
    return "任务内容已变化，请到 2.3 选择资料，为新内容准备方案。";
  return "尚未确认此方案适用于当前任务，请在 2.4 重新载入方案核对；历史方案仍可查看和授权导出。";
}
