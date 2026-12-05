import type { ApprovedReviewCandidate, CampaignPublication, CampaignPublicationApi, PublicationPage, PublishCampaignInput, ReviewCandidatePage, SafeCampaignTemplate, WithdrawCampaignInput } from "./api";

export type PublicationState = Readonly<{
  publications: PublicationPage; reviews: ReviewCandidatePage; selectedReviewId: string; selected: CampaignPublication | null;
  pending: string | null; loaded: boolean; error: string | null; notice: string | null; conflict: boolean; uncertain: boolean;
}>;
const emptyPage = () => ({ items: [], total: 0, page: 1, pageSize: 20 });
const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown, min = 1) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
export const safeTemplate = (t: SafeCampaignTemplate) => !!t && Object.keys(t).sort().join(",") === "body,ctaText,heading"
  && ([['heading', 160], ['body', 20000], ['ctaText', 80]] as const).every(([key, max]) => typeof t[key] === "string" && !!t[key].trim() && t[key].length <= max);
const status = (e: unknown) => e && typeof e === "object" && "status" in e ? Number(e.status) : 503;
export function publicationFailure(e: unknown) {
  if ([401, 403].includes(status(e))) return "登录或企业授权已失效，请重新验证。";
  if (status(e) === 404) return "活动或审核已不可访问，请刷新列表。";
  if (status(e) === 409) return "版本、审核或请求绑定已变化；选择已保留，请重读版本后核对。";
  if (status(e) === 400) return "请选择当前已批准的活动版本。";
  return "操作未确认完成；请使用原请求重试，避免重复发布。";
}
export function createPublicationController(options: {
  api: CampaignPublicationApi; enterpriseId: string; canView: boolean; canOperate: boolean; requestKey?: () => string;
}) {
  let api = options.api, view = options.canView, operate = options.canOperate;
  let state: PublicationState = { publications: emptyPage(), reviews: emptyPage(), selectedReviewId: "", selected: null,
    pending: null, loaded: false, error: null, notice: null, conflict: false, uncertain: false };
  let epoch = 0, disposed = false, abort: AbortController | null = null;
  let retry: { kind: "publish"; body: PublishCampaignInput } | { kind: "withdraw"; id: string; body: WithdrawCampaignInput } | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PublicationState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  function publication(p: CampaignPublication, expectedId?: string) {
    if (!p || !id(p.id) || (expectedId && p.id !== expectedId) || p.enterpriseId !== options.enterpriseId || !id(p.campaignId)
      || (p.publicationMode === "direct" ? p.reviewId !== null : !id(p.reviewId))
      || !integer(p.campaignRevision) || p.campaignRevision > 1000 || !/^[A-Za-z0-9_-]{32}$/.test(p.publicSlug) || !safeTemplate(p.template)
      || typeof p.synthetic !== "boolean" || !date(p.publishedAt)
      || !((p.status === "published" && p.revision === 1 && p.withdrawnAt === null) || (p.status === "withdrawn" && p.revision === 2 && date(p.withdrawnAt)))) throw new Error("Invalid publication response");
    return p;
  }
  function review(a: ApprovedReviewCandidate) {
    if (!a || !id(a.id) || a.enterpriseId !== options.enterpriseId || !id(a.campaignId) || !integer(a.campaignRevision) || a.campaignRevision > 1000
      || !safeTemplate(a.template) || typeof a.synthetic !== "boolean" || typeof a.current !== "boolean" || !["pending", "approved", "returned"].includes(a.status)) throw new Error("Invalid review response");
  }
  function page(p: PublicationPage | ReviewCandidatePage, expectedPage: number) {
    if (!p || p.page !== expectedPage || p.pageSize !== 20 || !integer(p.total, 0) || !Array.isArray(p.items) || p.items.length > 20
      || p.items.length > p.total || new Set(p.items.map(v => v.id)).size !== p.items.length) throw new Error("Invalid publication page");
  }
  function accept(p: CampaignPublication) {
    retry = null;
    const known = state.publications.items.some(v => v.id === p.id);
    set({ selected: p, uncertain: false, conflict: false, publications: { ...state.publications,
      items: known ? state.publications.items.map(v => v.id === p.id ? p : v) : [p, ...state.publications.items].slice(0, 20),
      total: state.publications.total + (known ? 0 : 1) } });
  }
  async function run(name: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>, mutation = false) {
    if (disposed || !view || state.pending || (mutation && !operate)) return;
    const token = ++epoch; abort?.abort(); abort = new AbortController();
    const active = () => !disposed && token === epoch;
    set({ pending: name, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (e) {
      if (active()) {
        if ([401, 403].includes(status(e))) { view = false; operate = false; retry = null; set({ publications: emptyPage(), reviews: emptyPage(), selected: null, selectedReviewId: "", uncertain: false }); }
        const uncertain = mutation && ![400, 401, 403, 404, 409].includes(status(e));
        if (mutation && !uncertain && status(e) !== 409) retry = null;
        set({ error: publicationFailure(e), conflict: status(e) === 409, uncertain });
      }
    } finally { if (active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start(initial?: Pick<CampaignPublication, "id" | "campaignId">) {
      disposed = false;
      const loading = controller.refresh(), turn = epoch;
      return loading.then(() => { if (!disposed && turn === epoch && view && initial) return controller.open(initial); });
    },
    dispose() { disposed = true; epoch++; abort?.abort(); retry = null; set({ pending: null }); },
    setApi(next: CampaignPublicationApi) { api = next; },
    setPermissions(nextView: boolean, nextOperate: boolean) {
      if (view === nextView && operate === nextOperate) return;
      const resume = !view && nextView;
      view = nextView; operate = nextOperate; epoch++; abort?.abort(); retry = null;
      set({ pending: null, uncertain: false, ...(view ? {} : { publications: emptyPage(), reviews: emptyPage(), selected: null, selectedReviewId: "" }) });
      if (resume) void controller.refresh();
    },
    selectReview(reviewId: string) {
      if (disposed || !view || !operate || state.pending || state.uncertain) return;
      const a = state.reviews.items.find(a => a.id === reviewId && a.status === "approved" && a.current);
      if (!a) return; retry = null; set({ selectedReviewId: a.id, selected: null, conflict: false, error: null });
    },
    refresh(publicationPage = state.publications.page, reviewPage = state.reviews.page) {
      if (state.uncertain) return Promise.resolve();
      return run("refresh", async (signal, active) => {
        const [ps, rs] = await Promise.all([api.list(options.enterpriseId, publicationPage, signal), api.reviews(options.enterpriseId, reviewPage, signal)]);
        page(ps, publicationPage); ps.items.forEach(p => publication(p)); page(rs, reviewPage); rs.items.forEach(review);
        if (active()) { retry = null; set({ publications: ps, reviews: rs, loaded: true, conflict: false,
          selected: state.selected ? ps.items.find(p => p.id === state.selected?.id) ?? null : null,
          notice: state.selectedReviewId ? "已重读最新保存版本；当前选择已保留，请核对批准版本。" : null }); }
      });
    },
    open(p: Pick<CampaignPublication, "id" | "campaignId">) {
      if (state.uncertain) return Promise.resolve();
      return run("detail", async (signal, active) => {
        const value = publication(await api.detail(options.enterpriseId, p.campaignId, p.id, signal), p.id);
        if (value.campaignId !== p.campaignId) throw new Error("Publication parent mismatch");
        if (active()) { accept(value); set({ selectedReviewId: "" }); }
      });
    },
    publish() {
      if (state.conflict || !operate || (retry && retry.kind !== "publish")) return Promise.resolve();
      const a = state.reviews.items.find(a => a.id === state.selectedReviewId && a.status === "approved" && a.current);
      if (!retry && !a) return Promise.resolve();
      if (!retry && a) retry = { kind: "publish", body: { enterpriseId: options.enterpriseId, campaignId: a.campaignId, reviewId: a.id,
        expectedRevision: a.campaignRevision, idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      const attempt = retry; if (!attempt || attempt.kind !== "publish") return Promise.resolve();
      return run("publish", async (signal, active) => {
        const p = publication(await api.publish(attempt.body, signal));
        if (p.campaignId !== attempt.body.campaignId || p.reviewId !== attempt.body.reviewId || p.campaignRevision !== attempt.body.expectedRevision) throw new Error("Publication approval mismatch");
        if (active()) { accept(p); set({ notice: p.status === "published" ? "该批准版本已发布。" : "原发布记录已撤回，旧链接不会恢复。" }); }
      }, true);
    },
    withdraw() {
      if (state.conflict || !operate || (retry && retry.kind !== "withdraw")) return Promise.resolve();
      const p = state.selected;
      if (!retry && (!p || p.status !== "published")) return Promise.resolve();
      if (!retry && p) retry = { kind: "withdraw", id: p.id, body: { enterpriseId: options.enterpriseId, campaignId: p.campaignId,
        expectedPublicationRevision: p.revision, idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      const attempt = retry; if (!attempt || attempt.kind !== "withdraw") return Promise.resolve();
      return run("withdraw", async (signal, active) => {
        const result = publication(await api.withdraw(attempt.id, attempt.body, signal), attempt.id);
        if (result.campaignId !== attempt.body.campaignId || result.status !== "withdrawn" || result.revision !== 2) throw new Error("Invalid withdrawal response");
        if (active()) { accept(result); set({ notice: "已撤回，旧链接立即失效；重新发布需要新的活动版本与审核。" }); }
      }, true);
    },
  };
  return controller;
}
export type PublicationController = ReturnType<typeof createPublicationController>;
