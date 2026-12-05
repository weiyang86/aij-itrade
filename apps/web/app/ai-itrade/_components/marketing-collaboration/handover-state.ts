import type { HandoverMember, HandoverSnapshot, MarketingCollaborationApi } from "./types";

export type HandoverState = { snapshot: HandoverSnapshot | null; members: HandoverMember[]; selectedMemberId: string;
  pending: boolean; denied: boolean; conflict: boolean; uncertain: boolean; error: string | null; notice: string | null };
export function createHandoverController(options: { api: MarketingCollaborationApi; enterpriseId: string; recordId: string; canView: boolean; canOperate: boolean }) {
  let state: HandoverState = { snapshot: null,members: [],selectedMemberId: "",pending: false,denied: false,conflict: false,uncertain: false,error: null,notice: null };
  let disposed = false,epoch = 0,abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<HandoverState>) => { state = { ...state,...patch }; listeners.forEach(listener => listener()); };
  function snapshot(value: HandoverSnapshot) {
    if (!value || value.enterpriseId !== options.enterpriseId || value.recordId !== options.recordId || !Number.isSafeInteger(value.revision) || value.revision < 1
      || !value.creator?.memberId || !value.responsible?.memberId || typeof value.title !== "string" || typeof value.canHandover !== "boolean"
      || !Array.isArray(value.history)) throw new Error("Invalid handover snapshot");
    return value;
  }
  async function run(operation: (signal: AbortSignal,active: () => boolean) => Promise<void>,mutation = false) {
    if (disposed || !options.canView || state.denied || state.pending || (mutation && !options.canOperate)) return;
    const turn = ++epoch; abort = new AbortController(); const active = () => !disposed && turn === epoch;
    set({ pending: true,error: null,notice: null });
    try { await operation(abort.signal,active); }
    catch (error) {
      if (!active()) return;
      const code = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
      if ([401,403,404].includes(code)) set({ denied: true,snapshot: null,members: [],selectedMemberId: "",uncertain: false });
      set({ conflict: code === 409,uncertain: mutation && ![400,401,403,404,409].includes(code),error: code === 409
        ? "负责人已变化，所选成员已保留。请刷新核对后重新确认。" : [401,403,404].includes(code)
          ? "会话、任务或交接权限已变化，请重新核验。" : mutation ? "交接结果尚未确认，请刷新负责人后核对。" : "交接信息读取未完成，请重试。" });
    } finally { if (active()) set({ pending: false }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    dispose() { disposed = true; epoch++; abort?.abort(); state = { snapshot: null,members: [],selectedMemberId: "",pending: false,denied: false,
      conflict: false,uncertain: false,error: null,notice: null }; listeners.clear(); },
    start() { disposed = false; set({ pending: false }); return controller.refresh(); },
    refresh() {
      return run(async (signal,active) => {
        if (!options.api.handoverRead || !options.api.handoverMembers) throw new Error("Task handover adapter unavailable");
        const value = snapshot(await options.api.handoverRead(options.enterpriseId,options.recordId,signal));
        const result = value.canHandover && options.canOperate ? await options.api.handoverMembers(options.enterpriseId,options.recordId,signal)
          : { recordId: options.recordId,enterpriseId: options.enterpriseId,members: [] };
        if (result.recordId !== options.recordId || result.enterpriseId !== options.enterpriseId || !Array.isArray(result.members)
          || result.members.some(member => !member.memberId || member.memberId === value.responsible.memberId)
          || new Set(result.members.map(member => member.memberId)).size !== result.members.length) throw new Error("Invalid handover members");
        if (active()) set({ snapshot: value,members: result.members,conflict: false,uncertain: false });
      });
    },
    select(memberId: string) {
      if (!state.pending && !state.denied && !state.uncertain && state.members.some(member => member.memberId === memberId)) set({ selectedMemberId: memberId });
    },
    confirm() {
      const current = state.snapshot;
      if (!current?.canHandover || !options.canOperate || state.conflict || state.uncertain || !state.members.some(member => member.memberId === state.selectedMemberId)) return Promise.resolve();
      const memberId = state.selectedMemberId;
      return run(async (signal,active) => {
        if (!options.api.handoverConfirm) throw new Error("Task handover adapter unavailable");
        const result = snapshot(await options.api.handoverConfirm(options.recordId,{ enterpriseId: options.enterpriseId,memberId,expectedRevision: current.revision },signal));
        if (result.responsible.memberId !== memberId || result.creator.memberId !== current.creator.memberId || result.revision !== current.revision+1) throw new Error("Handover result mismatch");
        if (active()) set({ snapshot: result,members: state.members.filter(member => member.memberId !== memberId),selectedMemberId: "",conflict: false,uncertain: false,notice: "任务已交接，创建人与历史记录保留。" });
      },true);
    },
  };
  return controller;
}
