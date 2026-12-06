import type { MarketingGenerationApi, MarketingResultExport } from "../marketing-workbench/marketing-generation-api";
import { createMarketingGenerationController } from "../marketing-workbench/marketing-generation-state";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import { bindingKey, matchesSelection, validatePlanGenerationBinding, validateSavedPlanSelection } from "./model";
import type { MarketingPlanGenerationApi, PlanGenerationBinding, PlanGenerationDetail, PlanGenerationExport, SavedPlanSelection } from "./types";

type Context = { selection: SavedPlanSelection | null; sourceDirty: boolean; sourceBusy?: boolean; planDirty: boolean; planBusy?: boolean };
type Options = {
  api: MarketingPlanGenerationApi; task: SavedMarketingTask; context: Context;
  canOperate: boolean; canExport: boolean; executeAllowed?: boolean; readRunAllowed?: boolean; requestKey?: () => string;
};
const conflict = () => Object.assign(new Error("Reload the saved task and plan selection"), { status: 409 });

/** Reuse the ORIGINAL state machine, including key recovery, CAS review, history and export checks. */
export function createPlanGenerationComposition(options: Options) {
  const { api, task } = options;
  let context = options.context;
  const known = new Map<string, string>();
  const bindings = new Map<string, PlanGenerationBinding>();
  const remember = <T extends PlanGenerationDetail | PlanGenerationExport>(value: T): T => {
    const binding = validatePlanGenerationBinding(value.planBinding, value.generation, task), key = bindingKey(binding);
    if (known.has(value.generation.id) && known.get(value.generation.id) !== key) throw conflict();
    known.set(value.generation.id, key); bindings.set(value.generation.id, binding); return value;
  };
  const writable = () => {
    const c = context;
    if (c.sourceDirty || c.sourceBusy || c.planDirty || c.planBusy) throw conflict();
    try { return validateSavedPlanSelection(c.selection, task); } catch { throw conflict(); }
  };
  const writableGeneration = (id: string) => {
    const selection = writable(), binding = bindings.get(id);
    if (!binding || !matchesSelection(binding, selection)) throw conflict();
  };
  const original: MarketingGenerationApi = {
    list: async (...args) => {
      const page = await api.list(...args);
      if (!page || !Array.isArray(page.items)) throw conflict();
      for (const row of page.items) {
        const binding = validatePlanGenerationBinding(row.planBinding, row, task), key = bindingKey(binding);
        if (known.has(row.id) && known.get(row.id) !== key) throw conflict();
        known.set(row.id, key); bindings.set(row.id, binding);
      }
      return page;
    },
    detail: async (...args) => remember(await api.detail(...args)),
    submit: async (recordId, body, signal) => {
      const selection = writable();
      const value = remember(await api.submitFromPlan(recordId, { ...body, planId: selection.plan.planId, planRevision: selection.version.revision }, signal));
      if (!matchesSelection(value.planBinding, selection)) throw conflict();
      return value;
    },
    refresh: async (...args) => { writableGeneration(args[2]); return remember(await api.refresh(...args)); },
    save: async (...args) => { writableGeneration(args[1]); return remember(await api.save(...args)); },
    exportVersion: async (...args) => remember(await api.exportVersion(...args)),
  };
  const controller = createMarketingGenerationController({ ...options, api: original,
    onOutputExport: api.deliverOutputExport ? (value, representation) => api.deliverOutputExport!(value as PlanGenerationExport, representation) : undefined,
    onExport: api.deliverExport ? (value: MarketingResultExport) => api.deliverExport!(value as PlanGenerationExport) : undefined });
  return { controller, api: original, bindContext(next: Context) { context = next; } };
}
