import { useEffect, useRef, useState } from "react";
import type { MarketingGenerationController, MarketingGenerationState } from "./marketing-generation-state";

type RefreshContext = {
  canOperate: boolean; readRunAllowed: boolean; sourceDirty: boolean; sourceBusy: boolean; taskRevision: number;
};
export function marketingGenerationAutoRefreshEligible(state: MarketingGenerationState, context: RefreshContext): boolean {
  const row = state.detail?.generation;
  return !!row?.runId && row.requestedByCurrentMember && row.sourceIsCurrent && row.sourceRevision === context.taskRevision
    && (row.status === "queued" || row.status === "running") && !row.outcomeUncertain
    && context.canOperate && context.readRunAllowed && !context.sourceDirty && !context.sourceBusy
    && !state.pending && !state.dirty && !state.error && !state.conflict && !state.uncertainRequest && !state.pendingSelection;
}
type MonitorEnvironment = {
  context: () => RefreshContext; visible: () => boolean;
  schedule: (callback: () => void, delay: number) => unknown; cancel: (timer: unknown) => void;
  paused: (id: string) => void;
};
export function createMarketingGenerationMonitor(controller: MarketingGenerationController, environment: MonitorEnvironment) {
  let timer: unknown = null, disposed = false, currentId = "", attempts = 0, announced = false;
  function cancel() { if (timer !== null) environment.cancel(timer); timer = null; }
  function check() {
    const state = controller.getSnapshot(), row = state.detail?.generation;
    if (disposed || !row || !environment.visible() || !marketingGenerationAutoRefreshEligible(state, environment.context())) { cancel(); return; }
    if (currentId !== row.id) { cancel(); currentId = row.id; attempts = 0; announced = false; }
    if (attempts >= 12) { if (!announced) { announced = true; environment.paused(currentId); } return; }
    if (timer !== null) return;
    timer = environment.schedule(() => {
      timer = null;
      if (disposed || !environment.visible() || !marketingGenerationAutoRefreshEligible(controller.getSnapshot(), environment.context())
        || controller.getSnapshot().detail?.generation.id !== currentId) return;
      attempts++;
      void controller.refresh(true);
    }, Math.min(10000, 3000 + attempts * 1000));
  }
  const unsubscribe = controller.subscribe(check);
  check();
  return { check, dispose() { disposed = true; cancel(); unsubscribe(); } };
}
export function useMarketingGenerationRefresh(controller: MarketingGenerationController, context: RefreshContext) {
  const latest = useRef(context), monitor = useRef<ReturnType<typeof createMarketingGenerationMonitor> | null>(null);
  const [pausedId, setPausedId] = useState("");
  useEffect(() => {
    const active = createMarketingGenerationMonitor(controller, {
      context: () => latest.current, visible: () => document.visibilityState === "visible",
      schedule: (callback, delay) => setTimeout(callback, delay), cancel: timer => clearTimeout(timer as ReturnType<typeof setTimeout>), paused: setPausedId,
    });
    monitor.current = active;
    document.addEventListener("visibilitychange", active.check);
    return () => { active.dispose(); monitor.current = null; document.removeEventListener("visibilitychange", active.check); };
  }, [controller]);
  useEffect(() => { latest.current = context; monitor.current?.check(); }, [context]);
  return pausedId;
}
