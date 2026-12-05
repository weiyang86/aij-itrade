import type { MarketingGenerationState } from "../marketing-workbench/marketing-generation-state";
import { matchesSelection, validateSavedPlanSelection } from "./model";
import type { MarketingPlanGenerationPanelProps, PlanGenerationDetail } from "./types";

/** A viewed old result is not completion for the current task and selected plan. */
export function currentSavedMarketingResult(props: MarketingPlanGenerationPanelProps, state: MarketingGenerationState): boolean | undefined {
  if (!props.task || state.listStatus !== "ready" || state.pending || state.pendingSelection || state.error || state.conflict || state.dirty) return undefined;
  const detail = state.detail as PlanGenerationDetail | null;
  if (!detail) return state.page.total === 0 ? false : undefined;
  try {
    const selection = validateSavedPlanSelection(props.selection, props.task);
    const generation = detail.generation;
    if (!generation.sourceIsCurrent || generation.recordId !== props.task.id || generation.enterpriseId !== props.task.enterpriseId
      || generation.sourceRevision !== props.task.revision || !detail.planBinding || !matchesSelection(detail.planBinding, selection)) return undefined;
    return generation.status === "succeeded" && !generation.outcomeUncertain && detail.versions.some(version => version.revision === state.selectedRevision);
  } catch { return undefined; }
}
