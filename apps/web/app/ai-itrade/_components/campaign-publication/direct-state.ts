import type { CampaignApi, CampaignDetail, CampaignPage } from "../campaign-workbench/campaign-api";
import type { CampaignPublication, CampaignPublicationApi, DirectPublishCampaignInput, PublicationPage, WithdrawCampaignInput } from "./api";
import { safeTemplate } from "./state";

export type DirectPublicationState = { campaigns: CampaignPage; publications: PublicationPage; candidate: CampaignDetail | null;
  published: CampaignPublication | null; loaded: boolean; pending: boolean; denied: boolean; uncertain: boolean; conflict: boolean; error: string | null; notice: string | null };
export function createDirectPublicationController(options: { campaigns: CampaignApi; api: CampaignPublicationApi; enterpriseId: string;
  canView: boolean; canPublish: boolean; canOperate: boolean; requestKey?: () => string }) {
  const empty = { items: [],total: 0,page: 1,pageSize: 20 };
  let state: DirectPublicationState = { campaigns: empty,publications: empty,candidate: null,published: null,loaded: false,pending: false,denied: false,
    uncertain: false,conflict: false,error: null,notice: null };
  let disposed = false,epoch = 0,abort: AbortController | null = null;
  let retry: { kind: "publish"; body: DirectPublishCampaignInput } | { kind: "withdraw"; id: string; body: WithdrawCampaignInput } | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<DirectPublicationState>) => { state = { ...state,...patch }; listeners.forEach(listener => listener()); };
  const bound = (publication: CampaignPublication) => publication && publication.enterpriseId === options.enterpriseId
    && /^[A-Za-z0-9_-]{32}$/.test(publication.publicSlug) && safeTemplate(publication.template) && Number.isInteger(publication.campaignRevision)
    && (publication.publicationMode === "direct" ? publication.reviewId === null : typeof publication.reviewId === "string")
    && ((publication.status === "published" && publication.revision === 1 && publication.withdrawnAt === null)
      || (publication.status === "withdrawn" && publication.revision === 2 && typeof publication.withdrawnAt === "string"));
  async function run(operation: (signal: AbortSignal,active: () => boolean) => Promise<void>,mutation = false) {
    if (disposed || !options.canView || state.denied || state.pending || (mutation && !options.canOperate)) return;
    const turn = ++epoch; abort = new AbortController(); const active = () => !disposed && turn === epoch;
    set({ pending: true,error: null,notice: null });
    try { await operation(abort.signal,active); }
    catch (error) {
      if (!active()) return;
      const code = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
      if ([401,403].includes(code)) { retry = null; set({ denied: true,candidate: null,published: null,campaigns: empty,publications: empty }); }
      set({ conflict: code === 409,uncertain: mutation && ![400,401,403,404,409].includes(code),
        error: code === 409 ? "活动、来源或发布版本已变化。请刷新后核对，再确认发布。"
          : [401,403].includes(code) ? "会话或发布权限已变化，请重新核验。" : code === 404 ? "活动当前不可用，请刷新列表。" : "请求未确认完成；发布或撤回请使用原请求重试。" });
    } finally { if (active()) set({ pending: false }); }
  }
  async function loadCandidate(campaignId: string,signal: AbortSignal) {
    const candidate = await options.campaigns.detail(options.enterpriseId,campaignId,signal);
    if (candidate.campaign.id !== campaignId || candidate.campaign.enterpriseId !== options.enterpriseId || !safeTemplate(candidate.template)) throw new Error("Activity binding mismatch");
    return candidate;
  }
  function accept(publication: CampaignPublication) {
    const known = state.publications.items.some(item => item.id === publication.id);
    retry = null; set({ published: publication,uncertain: false,conflict: false,publications: { ...state.publications,
      items: [publication,...state.publications.items.filter(item => item.id !== publication.id)].slice(0,20),total: state.publications.total + (known ? 0 : 1) } });
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start(campaignId?: string) { disposed = false; set({ pending: false }); return controller.refresh(1,1,campaignId); },
    dispose() { disposed = true; epoch++; abort?.abort(); retry = null; state = { campaigns: empty,publications: empty,candidate: null,published: null,
      loaded: false,pending: false,denied: false,uncertain: false,conflict: false,error: null,notice: null }; listeners.clear(); },
    refresh(campaignPage = state.campaigns.page,publicationPage = state.publications.page,campaignId = state.candidate?.campaign.id) {
      if (state.uncertain) return Promise.resolve();
      return run(async (signal,active) => {
        const [campaigns,publications,candidate] = await Promise.all([options.campaigns.list(options.enterpriseId,campaignPage,signal),
          options.api.list(options.enterpriseId,publicationPage,signal),campaignId ? loadCandidate(campaignId,signal) : Promise.resolve(null)]);
        if (campaigns.page !== campaignPage || publications.page !== publicationPage || !Array.isArray(campaigns.items) || !Array.isArray(publications.items)
          || campaigns.items.some(item => item.enterpriseId !== options.enterpriseId) || publications.items.some(item => !bound(item))) throw new Error("Invalid publication list");
        if (active()) { retry = null; set({ campaigns,publications,candidate,published: null,loaded: true,conflict: false }); }
      });
    },
    choose(campaignId: string) {
      if (state.uncertain) return Promise.resolve();
      return run(async (signal,active) => { const candidate = await loadCandidate(campaignId,signal);
        if (active()) { retry = null; set({ candidate,published: null,conflict: false }); } });
    },
    open(publication: Pick<CampaignPublication,"id" | "campaignId">) {
      if (state.uncertain) return Promise.resolve();
      return run(async (signal,active) => {
        const result = await options.api.detail(options.enterpriseId,publication.campaignId,publication.id,signal);
        if (!bound(result) || result.id !== publication.id || result.campaignId !== publication.campaignId) throw new Error("Publication binding mismatch");
        if (active()) { accept(result); set({ candidate: null }); }
      });
    },
    publish() {
      if (!options.canPublish || !options.canOperate || state.conflict || state.pending || state.denied || (retry && retry.kind !== "publish")) return Promise.resolve();
      if (!retry) {
        const candidate = state.candidate; if (!candidate) return Promise.resolve();
        retry = { kind: "publish",body: { enterpriseId: options.enterpriseId,campaignId: candidate.campaign.id,expectedRevision: candidate.campaign.revision,
          idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      }
      const attempt = retry; if (attempt.kind !== "publish") return Promise.resolve();
      return run(async (signal,active) => {
        const result = await options.api.publishDirect(attempt.body,signal);
        if (!bound(result) || result.publicationMode !== "direct" || result.reviewId !== null || result.campaignId !== attempt.body.campaignId
          || result.campaignRevision !== attempt.body.expectedRevision) throw new Error("Direct publication binding mismatch");
        if (active()) { accept(result); set({ notice: result.status === "published" ? "活动已发布，可打开真实公开页面并分享链接。" : "原发布已撤回，旧链接不会恢复。" }); }
      },true);
    },
    withdraw() {
      if (!options.canOperate || state.conflict || state.pending || state.denied || (retry && retry.kind !== "withdraw")) return Promise.resolve();
      if (!retry) {
        const publication = state.published; if (!publication || publication.status !== "published") return Promise.resolve();
        retry = { kind: "withdraw",id: publication.id,body: { enterpriseId: options.enterpriseId,campaignId: publication.campaignId,
          expectedPublicationRevision: publication.revision,idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      }
      const attempt = retry; if (attempt.kind !== "withdraw") return Promise.resolve();
      return run(async (signal,active) => {
        const result = await options.api.withdraw(attempt.id,attempt.body,signal);
        if (!bound(result) || result.id !== attempt.id || result.campaignId !== attempt.body.campaignId || result.status !== "withdrawn") throw new Error("Withdrawal binding mismatch");
        if (active()) { accept(result); set({ notice: "活动已撤回，公开链接已失效。" }); }
      },true);
    },
  };
  return controller;
}
