import type { CampaignApi, CampaignDetail, CampaignPage } from "./campaign-api";

export type ActivityState = { page: CampaignPage; selected: CampaignDetail | null; pending: boolean; loaded: boolean; denied: boolean; error: string | null };
export function createActivityController(options: { api: CampaignApi; enterpriseId: string; canView: boolean }) {
  let state: ActivityState = { page: { items: [], total: 0, page: 1, pageSize: 20 }, selected: null, pending: false, loaded: false, denied: false, error: null };
  let disposed = false, epoch = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<ActivityState>) => { state = { ...state,...patch }; listeners.forEach(listener => listener()); };
  const valid = (value: CampaignPage["items"][number]) => value && value.enterpriseId === options.enterpriseId && typeof value.id === "string"
    && typeof value.heading === "string" && Number.isSafeInteger(value.revision) && value.revision > 0;
  async function run(operation: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
    if (disposed || !options.canView || state.denied || state.pending) return;
    const turn = ++epoch; abort = new AbortController();
    const current = () => !disposed && epoch === turn;
    set({ pending: true,error: null });
    try { await operation(abort.signal,current); }
    catch (error) {
      if (!current()) return;
      const code = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
      if ([401,403].includes(code)) set({ denied: true,selected: null,page: { items: [],total: 0,page: 1,pageSize: 20 },error: "会话或企业权限已变化，请重新核验。" });
      else set({ error: code === 404 ? "活动当前不可用，请刷新列表。" : "活动读取未完成，请重试。" });
    } finally { if (current()) set({ pending: false }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    dispose() { disposed = true; epoch++; abort?.abort(); state = { page: { items: [],total: 0,page: 1,pageSize: 20 },selected: null,pending: false,loaded: false,denied: false,error: null }; listeners.clear(); },
    start() { disposed = false; set({ pending: false }); return controller.list(); },
    list(page = state.page.page) {
      return run(async (signal,current) => {
        const result = await options.api.list(options.enterpriseId,page,signal);
        if (result.page !== page || result.pageSize !== 20 || !Number.isSafeInteger(result.total) || result.total < 0
          || !Array.isArray(result.items) || result.items.length > 20 || result.items.some(item => !valid(item))) throw new Error("Invalid activity list");
        if (current()) set({ page: result,loaded: true });
      });
    },
    open(campaignId: string) {
      return run(async (signal,current) => {
        const result = await options.api.detail(options.enterpriseId,campaignId,signal);
        if (!valid(result.campaign) || result.campaign.id !== campaignId) throw new Error("Invalid activity detail");
        if (current()) set({ selected: result });
      });
    },
    back() { if (!state.pending) set({ selected: null,error: null }); },
  };
  return controller;
}
