import type { CampaignDetail } from "../campaign-workbench/campaign-api";
import type { CampaignReview, CampaignReviewApi, ReviewDecide, ReviewPage, ReviewSubmit } from "./campaign-review-api";

export type ReviewPermissions = Readonly<{ view: boolean; operate: boolean; review: boolean }>;
export type CampaignReviewState = Readonly<{
  campaignId: string; draft: CampaignDetail | null; selected: CampaignReview | null; page: ReviewPage; loaded: boolean;
  pending: "list" | "draft" | "detail" | "submit" | "decide" | null; reason: string; decision: "approved" | "returned";
  conflict: boolean; uncertain: boolean; error: string | null; notice: string | null; denied: boolean;
}>;
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown, min = 1): v is number => Number.isSafeInteger(v) && Number(v) >= min;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
const template = (t: CampaignReview["template"]) => t && Object.keys(t).length === 3 && ["heading", "body", "ctaText"].every(k => Object.hasOwn(t, k))
  && typeof t.heading === "string" && t.heading.trim().length > 0 && t.heading.length <= 160
  && typeof t.body === "string" && t.body.trim().length > 0 && t.body.length <= 20000
  && typeof t.ctaText === "string" && t.ctaText.trim().length > 0 && t.ctaText.length <= 80;
const status = (e: unknown) => e && typeof e === "object" && "status" in e ? Number(e.status) : 0;

/** UI lifecycle only; server owns every permission/identity/version check. */
export function createCampaignReviewController(options: { api: CampaignReviewApi; enterpriseId: string; permissions: ReviewPermissions; requestKey?: () => string }) {
  let state: CampaignReviewState = { campaignId: "", draft: null, selected: null, page: { items: [], total: 0, page: 1, pageSize: 20 }, loaded: false,
    pending: null, reason: "", decision: "approved", conflict: false, uncertain: false, error: null, notice: null, denied: false };
  const listeners = new Set<() => void>();
  let disposed = false, generation = 0, abort: AbortController | null = null;
  let retry: { kind: "submit"; body: ReviewSubmit } | { kind: "decide"; id: string; body: ReviewDecide } | null = null;
  const set = (patch: Partial<CampaignReviewState>) => { if (!disposed) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); } };
  const validate = (a: CampaignReview, campaignId?: string, reviewId?: string) => {
    if (!a || !id(a.id) || !id(a.campaignId) || a.enterpriseId !== options.enterpriseId || (campaignId && a.campaignId !== campaignId) || (reviewId && a.id !== reviewId)
      || !integer(a.campaignRevision) || a.campaignRevision > 1000 || !id(a.taskId) || !id(a.generationId) || !integer(a.sourceTaskRevision) || !integer(a.resultRevision) || a.resultRevision > 1000
      || !/^[a-f0-9]{64}$/.test(a.templateHash) || !template(a.template) || typeof a.synthetic !== "boolean" || typeof a.current !== "boolean"
      || !id(a.createdByMemberId) || !id(a.submittedByMemberId) || !date(a.submittedAt)
      || (a.status === "pending" ? a.decision !== null || a.decisionRevision !== 0 : !["approved", "returned"].includes(a.status) || a.decisionRevision !== 1
        || !a.decision || a.decision.decision !== a.status || !id(a.decision.reviewerMemberId) || !date(a.decision.decidedAt)
        || typeof a.decision.reason !== "string" || !a.decision.reason.trim() || a.decision.reason.length > 2000)) throw new Error("Invalid review response");
    return a;
  };
  const accept = (a: CampaignReview) => set({ selected: a, campaignId: a.campaignId, conflict: false, uncertain: false,
    page: { ...state.page, items: state.page.items.map(row => row.id === a.id ? a : row) } });
  async function run(kind: NonNullable<CampaignReviewState["pending"]>, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || state.pending || state.denied || !options.permissions.view) return;
    const own = ++generation; abort = new AbortController();
    const active = () => !disposed && generation === own;
    set({ pending: kind, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      if (error && typeof error === "object" && "name" in error && error.name === "AbortError") { set({ selected: null, draft: null, page: { ...state.page, items: [] }, loaded: false, denied: true }); return; }
      const code = status(error);
      if ([401, 403, 404].includes(code)) set({ selected: null, draft: null, page: { ...state.page, items: [] }, loaded: false, denied: true,
        error: "会话、权限或记录范围已变化，请在宿主重新验证后载入。" });
      else set({ conflict: code === 409 || state.conflict, error: code === 409 ? "版本、来源或审核决定已变化。输入已保留，请重读后核对。" : "请求未完成，输入已保留，请重试。" });
    } finally { if (active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    dispose() { disposed = true; generation++; abort?.abort(); listeners.clear(); },
    start() {
      // React StrictMode may setup -> cleanup -> setup the same store in development.
      if (disposed) { disposed = false; generation++; set({ pending: null }); }
      return controller.list();
    },
    retryScope() {
      if (disposed || state.pending || !options.permissions.view) return Promise.resolve();
      // Explicit recovery never restores cached records or assumes a renewed grant.
      // Keep the user's text and ask the original API to authorize a fresh collection.
      generation++; abort?.abort(); retry = null;
      set({ denied: false, selected: null, draft: null, loaded: false, uncertain: false,
        page: { items: [], total: 0, page: 1, pageSize: 20 } });
      return controller.list();
    },
    editCampaignId(value: string) { if (!disposed && !state.pending && !state.uncertain && !state.denied) { retry = null; set({ campaignId: value, draft: null, selected: null, conflict: false }); } },
    editReason(value: string) { if (!disposed && !state.pending && !state.uncertain && !state.denied && options.permissions.operate && options.permissions.review) { retry = null; set({ reason: value }); } },
    chooseDecision(value: "approved" | "returned") { if (!disposed && !state.pending && !state.uncertain && !state.denied && options.permissions.operate && options.permissions.review && ["approved", "returned"].includes(value)) { retry = null; set({ decision: value }); } },
    list(page = state.page.page) {
      return run("list", async (signal, active) => {
        const p = await options.api.list(options.enterpriseId, page, signal);
        if (!p || p.page !== page || p.pageSize !== 20 || !integer(p.total, 0) || !Array.isArray(p.items) || p.items.length > 20 || p.items.length > p.total
          || new Set(p.items.map(a => a.id)).size !== p.items.length) throw new Error("Invalid review page");
        p.items.forEach(a => validate(a));
        if (active()) set({ page: p, loaded: true, selected: p.items.find(a => a.id === state.selected?.id) ?? state.selected });
      });
    },
    loadDraft() {
      if (!id(state.campaignId) || state.uncertain) return Promise.resolve();
      const campaignId = state.campaignId;
      return run("draft", async (signal, active) => {
        const d = await options.api.draft(options.enterpriseId, campaignId, signal), c = d?.campaign;
        if (!c || c.id !== campaignId || c.enterpriseId !== options.enterpriseId || c.status !== "draft" || !integer(c.revision) || c.revision > 1000
          || !template(d.template) || typeof c.synthetic !== "boolean") throw new Error("Invalid campaign response");
        if (active()) { retry = null; set({ draft: d, conflict: false, selected: null }); }
      });
    },
    open(campaignId: string, reviewId: string) {
      if (!id(campaignId) || !id(reviewId) || state.uncertain) return Promise.resolve();
      return run("detail", async (signal, active) => {
        const a = validate(await options.api.detail(options.enterpriseId, campaignId, reviewId, signal), campaignId, reviewId);
        if (active()) { retry = null; accept(a); set({ draft: null, notice: "已重读服务器审核；审核意见输入已保留。" }); }
      });
    },
    submit() {
      if (!options.permissions.operate || state.conflict || (!state.draft && retry?.kind !== "submit")) return Promise.resolve();
      if (retry && retry.kind !== "submit") return Promise.resolve();
      if (!retry) retry = { kind: "submit", body: { enterpriseId: options.enterpriseId, campaignId: state.draft!.campaign.id,
        expectedRevision: state.draft!.campaign.revision, idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      const payload = retry;
      return run("submit", async (signal, active) => {
        try {
          const a = validate(await options.api.submit(payload.body, signal), payload.body.campaignId);
          if (a.campaignRevision !== payload.body.expectedRevision) throw new Error("Review binding mismatch");
          if (active()) { retry = null; accept(a); set({ notice: "已提交独立审核申请；活动仍为草稿。" }); }
        } catch (error) { if (active() && ![400, 401, 403, 404, 409].includes(status(error))) set({ uncertain: true }); throw error; }
      });
    },
    decide() {
      const a = state.selected;
      if (!options.permissions.operate || !options.permissions.review || state.conflict || !a || !a.current || a.status !== "pending"
        || !state.reason.trim() || state.reason.trim().length > 2000 || (retry && retry.kind !== "decide")) return Promise.resolve();
      if (!retry) retry = { kind: "decide", id: a.id, body: { enterpriseId: options.enterpriseId, campaignId: a.campaignId, expectedRevision: a.campaignRevision,
        expectedDecisionRevision: a.decisionRevision, decision: state.decision, reason: state.reason.trim(), idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() } };
      const payload = retry;
      return run("decide", async (signal, active) => {
        try {
          const saved = validate(await options.api.decide(payload.id, payload.body, signal), payload.body.campaignId, payload.id);
          if (saved.campaignRevision !== payload.body.expectedRevision || saved.status !== payload.body.decision || saved.decision?.reason !== payload.body.reason) throw new Error("Decision binding mismatch");
          if (active()) { retry = null; accept(saved); set({ notice: saved.status === "approved" ? "当前版本审核通过；发布由独立流程处理。" : "当前版本已退回，请修改为新版本后重新提交。" }); }
        } catch (error) { if (active() && ![400, 401, 403, 404, 409].includes(status(error))) set({ uncertain: true }); throw error; }
      });
    },
  };
  return controller;
}
export type CampaignReviewController = ReturnType<typeof createCampaignReviewController>;
