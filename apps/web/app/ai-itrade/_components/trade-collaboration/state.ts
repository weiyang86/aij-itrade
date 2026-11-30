import { createMarketingCollaborationController, type CollaborationState as MarketingState } from "../marketing-collaboration/state";
import type { CollaborationSnapshot as MarketingSnapshot } from "../marketing-collaboration/types";
import type { CollaborationPermissions, CollaborationSnapshot, TradeCollaborationApi } from "./types";
export { collaborationId, collaborationAllowed } from "../marketing-collaboration/state";

type Confirmation = Readonly<{ action: "assign" | "revoke"; memberId: string; revision: string }>;
export type CollaborationState = Omit<MarketingState, "snapshot"> & Readonly<{
  snapshot: CollaborationSnapshot | null; confirmation: Confirmation | null;
}>;
const toOriginal = (value: CollaborationSnapshot): MarketingSnapshot => {
  if (!value || typeof value !== "object") throw new Error("Invalid collaboration response");
  const { document, ...rest } = value;
  return { ...rest, task: document };
};

/** T1 only changes the document projection and adds explicit confirmation.
 * CAS, retry, late-response, membership validation and lifecycle remain the original controller.
 * Source: marketing-collaboration/state.ts @ 2ed4d8a8214a0cd7225258945bd554607d30498f.
 */
export function createTradeCollaborationController(options: {
  api: TradeCollaborationApi; enterpriseId: string; recordId: string; memberId: string; permissions: CollaborationPermissions;
}) {
  const api = options.api;
  const original = createMarketingCollaborationController({ ...options, api: {
    read: async (...args) => toOriginal(await api.read(...args)), members: (...args) => api.members(...args),
    assign: async (...args) => toOriginal(await api.assign(...args)), revoke: async (...args) => toOriginal(await api.revoke(...args)),
  } });
  let confirmation: Confirmation | null = null, cachedBase: MarketingState | null = null, cached: CollaborationState;
  const listeners = new Set<() => void>();
  const notify = () => { cachedBase = null; listeners.forEach(fn => fn()); };
  const cancel = () => { confirmation = null; notify(); };
  function request(action: Confirmation["action"], memberId: string) {
    const s = original.getSnapshot();
    if (!s.snapshot || s.pending || s.denied || s.conflict || s.uncertain || !options.permissions.view || !options.permissions.operate || !options.permissions.assign) return;
    if (action === "assign" ? memberId === options.memberId || !s.members.some(m => m.memberId === memberId)
      || s.snapshot.assignees.some(a => a.memberId === memberId) : !s.snapshot.assignees.some(a => a.memberId === memberId)) return;
    confirmation = { action, memberId, revision: s.snapshot.revision }; notify();
  }
  return {
    getSnapshot(): CollaborationState {
      const base = original.getSnapshot();
      if (base !== cachedBase) {
        cachedBase = base;
        const { task, ...rest } = base.snapshot ?? {};
        cached = { ...base, snapshot: base.snapshot ? { ...rest, document: task } as CollaborationSnapshot : null,
          confirmation: base.denied || base.conflict || base.uncertain ? null : confirmation,
          notice: base.notice?.replaceAll("任务", "文档") ?? null, error: base.error?.replaceAll("任务", "文档") ?? null };
      }
      return cached;
    },
    subscribe(fn: () => void) { listeners.add(fn); const unsubscribe = original.subscribe(fn); return () => { listeners.delete(fn); unsubscribe(); }; },
    start: () => original.start(),
    dispose() { confirmation = null; cachedBase = null; original.dispose(); listeners.clear(); },
    select(memberId: string) { cancel(); original.select(memberId); },
    refresh() { cancel(); return original.refresh(); },
    assign() { request("assign", original.getSnapshot().selectedMemberId); },
    revoke(memberId: string) { request("revoke", memberId); },
    cancel,
    async confirm() {
      const selected = confirmation, s = original.getSnapshot();
      if (!selected || !s.snapshot || s.snapshot.revision !== selected.revision || s.pending || s.denied || s.conflict || s.uncertain) return;
      confirmation = null; notify();
      await (selected.action === "assign" ? original.assign() : original.revoke(selected.memberId));
    },
    // This is a retry of the same explicitly confirmed request, never a fresh target or revision.
    retry: () => original.retry(),
  };
}
export type TradeCollaborationController = ReturnType<typeof createTradeCollaborationController>;
