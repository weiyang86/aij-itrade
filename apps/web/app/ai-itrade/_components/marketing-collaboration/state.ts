import type { CollaborationMembers, CollaborationPermissions, CollaborationSnapshot, MarketingCollaborationApi } from "./types";

export type CollaborationState = Readonly<{
  snapshot: CollaborationSnapshot | null; members: CollaborationMembers["members"]; selectedMemberId: string;
  pending: "read" | "assign" | "revoke" | null; loaded: boolean; denied: boolean;
  conflict: boolean; uncertain: boolean; error: string | null; notice: string | null;
}>;
export const collaborationId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
export const collaborationAllowed = (p: CollaborationPermissions) => p.view && p.operate && p.assign;
const status = (e: unknown) => e && typeof e === "object" && "status" in e ? Number(e.status) : 0;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));

export function createMarketingCollaborationController(options: {
  api: MarketingCollaborationApi; enterpriseId: string; recordId: string; memberId: string; permissions: CollaborationPermissions;
}) {
  let state: CollaborationState = { snapshot: null, members: [], selectedMemberId: "", pending: null, loaded: false,
    denied: false, conflict: false, uncertain: false, error: null, notice: null };
  let disposed = false, generation = 0, abort: AbortController | null = null;
  let retry: { assign: boolean; memberId: string; expectedRevision: string } | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<CollaborationState>) => { if (!disposed) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); } };
  const bound = (v: { recordId: string; enterpriseId: string }) => !!v && v.recordId === options.recordId && v.enterpriseId === options.enterpriseId;
  function validateSnapshot(v: CollaborationSnapshot): CollaborationSnapshot {
    if (!bound(v) || !/^[a-f0-9]{64}$/.test(v.revision) || !v.task || typeof v.task.title !== "string" || !v.task.title.trim()
      || !Number.isSafeInteger(v.task.revision) || v.task.revision < 1 || typeof v.changed !== "boolean" || !Array.isArray(v.assignees)
      || new Set(v.assignees.map(a => a.memberId)).size !== v.assignees.length || v.assignees.some(a => !collaborationId(a.memberId) || !date(a.createdAt)
        || typeof a.available !== "boolean" || (a.available ? typeof a.displayName !== "string" : a.displayName !== null))) throw new Error("Invalid collaboration response");
    return v;
  }
  function validateMembers(v: CollaborationMembers) {
    if (!bound(v) || !Array.isArray(v.members) || new Set(v.members.map(m => m.memberId)).size !== v.members.length
      || v.members.some(m => !collaborationId(m.memberId) || m.memberId === options.memberId || typeof m.displayName !== "string")) throw new Error("Invalid collaboration members");
    return v.members;
  }
  async function run(kind: NonNullable<CollaborationState["pending"]>, work: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || state.pending || state.denied || !collaborationAllowed(options.permissions)
      || !collaborationId(options.enterpriseId) || !collaborationId(options.recordId) || !collaborationId(options.memberId)) return;
    const own = ++generation; abort = new AbortController();
    const active = () => !disposed && own === generation;
    set({ pending: kind, error: null, notice: null });
    try { await work(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const code = status(error);
      if ([401, 403, 404].includes(code) || (error && typeof error === "object" && "name" in error && error.name === "AbortError")) {
        retry = null;
        set({ snapshot: null, members: [], selectedMemberId: "", loaded: false, denied: true, uncertain: false,
          error: "身份、权限或任务范围已变化，请在宿主重新核验。" });
      } else set({ conflict: code === 409 || state.conflict, uncertain: kind === "read" ? state.uncertain : ![400, 409].includes(code),
        error: code === 409 ? "协作分派已变化，选择已保留。请刷新并核对后重新操作。" : "请求未完成，当前选择已保留。请重试或刷新服务器状态。" });
    } finally { if (active()) set({ pending: null }); }
  }
  async function mutate(assign: boolean, memberId: string, expectedRevision: string) {
    return run(assign ? "assign" : "revoke", async (signal, active) => {
      const result = validateSnapshot(await options.api[assign ? "assign" : "revoke"](options.recordId, memberId,
        { enterpriseId: options.enterpriseId, expectedRevision }, signal));
      if (result.assignees.some(a => a.memberId === memberId) !== assign) throw new Error("Invalid collaboration mutation result");
      if (active()) {
        retry = null;
        set({ snapshot: result, conflict: false, uncertain: false,
          notice: result.changed ? assign ? "已分派任务协作范围。" : "已撤销该任务的协作分派；后续派生访问将重新核验。" : "服务器已处于目标分派状态，无需重复修改。" });
      }
    });
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    dispose() { disposed = true; generation++; abort?.abort(); retry = null; listeners.clear(); },
    start() { if (disposed) { disposed = false; generation++; set({ pending: null }); } return controller.refresh(); },
    select(memberId: string) { if (!disposed && !state.pending && !state.denied && !state.uncertain) set({ selectedMemberId: memberId }); },
    refresh() {
      return run("read", async (signal, active) => {
        // Both reads pass the original gate independently; accept only the same enterprise/parent.
        const value = await options.api.read(options.enterpriseId, options.recordId, signal);
        if (!active()) return;
        const snapshot = validateSnapshot(value);
        const members = validateMembers(await options.api.members(options.enterpriseId, options.recordId, signal));
        if (active()) { retry = null; set({ snapshot, members, loaded: true, conflict: false, uncertain: false }); }
      });
    },
    assign() {
      if (disposed || state.pending || state.denied || !collaborationAllowed(options.permissions) || !state.snapshot || state.conflict || state.uncertain || !state.members.some(m => m.memberId === state.selectedMemberId)
        || state.selectedMemberId === options.memberId || state.snapshot.assignees.some(a => a.memberId === state.selectedMemberId)) return Promise.resolve();
      retry = { assign: true, memberId: state.selectedMemberId, expectedRevision: state.snapshot.revision };
      return mutate(true, retry.memberId, retry.expectedRevision);
    },
    revoke(memberId: string) {
      if (disposed || state.pending || state.denied || !collaborationAllowed(options.permissions) || !state.snapshot || state.conflict || state.uncertain || !state.snapshot.assignees.some(a => a.memberId === memberId)) return Promise.resolve();
      retry = { assign: false, memberId, expectedRevision: state.snapshot.revision };
      return mutate(false, memberId, retry.expectedRevision);
    },
    retry() { return state.uncertain && retry ? mutate(retry.assign, retry.memberId, retry.expectedRevision) : Promise.resolve(); },
  };
  return controller;
}
export type MarketingCollaborationController = ReturnType<typeof createMarketingCollaborationController>;
