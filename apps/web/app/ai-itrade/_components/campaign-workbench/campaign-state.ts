import type { Campaign, CampaignApi, CampaignCreate, CampaignDetail, CampaignPage, CampaignSource, CampaignTemplate, CampaignVersionPage } from "./campaign-api";

export type CampaignState = Readonly<{
  page: CampaignPage; detail: CampaignDetail | null; versions: CampaignVersionPage | null; historyRevision: number | null;
  sourceKey: string; editor: CampaignTemplate; dirty: boolean; pending: string | null;
  error: string | null; notice: string | null; conflict: boolean; uncertain: boolean; loaded: boolean;
}>;
export const campaignSourceKey = (s: CampaignSource) => JSON.stringify([s.taskId, s.generationId, s.resultRevision]);
const empty = (): CampaignTemplate => ({ heading: "", body: "", ctaText: "联系我们" });
const initial = (s?: CampaignSource): CampaignTemplate => s ? { heading: s.label.slice(0, 160), body: s.text, ctaText: "联系我们" } : empty();
const same = (a: CampaignTemplate, b: CampaignTemplate) => a.heading === b.heading && a.body === b.body && a.ctaText === b.ctaText;
const valid = (t: CampaignTemplate) => t && [t.heading, t.body, t.ctaText].every(v => typeof v === "string" && !!v.trim())
  && t.heading.length <= 160 && t.body.length <= 20000 && t.ctaText.length <= 80;
const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown, min = 1) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
const status = (e: unknown) => e && typeof e === "object" && "status" in e ? Number(e.status) : 503;
export function campaignFailure(e: unknown) {
  if (status(e) === 401) return "登录已失效，请重新登录后恢复服务器草稿。";
  if (status(e) === 403) return "当前企业授权已失效，请重新核验权限。";
  if (status(e) === 404) return "活动或源结果不可访问，请刷新授权任务与活动列表。";
  if (status(e) === 409) return "活动版本或请求绑定已变化；输入已保留，请重读服务器版本后核对。";
  if (status(e) === 400) return "请检查已保存的源版本与模板字段。输入已保留。";
  return "操作未确认完成，输入已保留；创建请求请使用原请求重试。";
}

/** Ephemeral controlled UI; only the server owns persistence, revisions, scope and permissions. */
export function createCampaignController(options: { api: CampaignApi; enterpriseId: string; sources: readonly CampaignSource[]; canView: boolean; canOperate: boolean; requestKey?: () => string }) {
  let sources = options.sources, canView = options.canView, canOperate = options.canOperate, api = options.api;
  let state: CampaignState = { page: { items: [], total: 0, page: 1, pageSize: 20 }, detail: null, versions: null, historyRevision: null,
    sourceKey: sources[0] ? campaignSourceKey(sources[0]) : "", editor: initial(sources[0]), dirty: false, pending: null,
    error: null, notice: null, conflict: false, uncertain: false, loaded: false };
  let disposed = false, epoch = 0, abort: AbortController | null = null, retry: CampaignCreate | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<CampaignState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const source = () => sources.find(s => campaignSourceKey(s) === state.sourceKey);
  function summary(c: Campaign) {
    if (!c || !id(c.id) || c.enterpriseId !== options.enterpriseId || c.status !== "draft" || !id(c.taskId) || !id(c.generationId)
      || !integer(c.revision) || c.revision > 1000 || !integer(c.resultRevision) || c.resultRevision > 1000 || !integer(c.sourceTaskRevision)
      || typeof c.heading !== "string" || !c.heading.trim() || c.heading.length > 160 || typeof c.synthetic !== "boolean"
      || !id(c.createdByMemberId) || !date(c.createdAt) || !date(c.updatedAt)) throw new Error("Invalid campaign summary");
    return c;
  }
  function detail(v: CampaignDetail, expectedId?: string) {
    const c = summary(v?.campaign);
    if ((expectedId && c.id !== expectedId) || !valid(v.template) || v.template.heading !== c.heading
      || typeof v.sourceText !== "string" || !v.sourceText.trim() || v.sourceText.length > 20000) throw new Error("Invalid campaign response");
    return v;
  }
  function accept(v: CampaignDetail, preserve = false) {
    retry = null;
    set({ detail: v, editor: preserve ? state.editor : v.template, dirty: preserve && !same(state.editor, v.template),
      historyRevision: null, versions: null, conflict: false, uncertain: false,
      page: { ...state.page, items: state.page.items.some(c => c.id === v.campaign.id)
        ? state.page.items.map(c => c.id === v.campaign.id ? v.campaign : c) : [v.campaign, ...state.page.items].slice(0, 20) } });
  }
  function failure(e: unknown) {
    if ([401, 403].includes(status(e))) {
      retry = null; set({ detail: null, versions: null, editor: empty(), sourceKey: "", dirty: false, historyRevision: null,
        page: { items: [], total: 0, page: 1, pageSize: 20 }, uncertain: false });
    }
    set({ error: campaignFailure(e), conflict: status(e) === 409 });
  }
  async function run(name: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || state.pending || !canView) return;
    const token = ++epoch; abort?.abort(); abort = new AbortController();
    const active = () => !disposed && token === epoch;
    set({ pending: name, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (e) { if (active()) failure(e); }
    finally { if (active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    start() { disposed = false; return controller.list(1); },
    dispose() { disposed = true; epoch++; abort?.abort(); retry = null; set({ pending: null }); },
    setPermissions(view: boolean, operate: boolean) {
      if (canView === view && canOperate === operate) return;
      const resume = !canView && view;
      canView = view; canOperate = operate;
      // Retain unsaved input on same-identity permission changes, but cancel every old operation.
      epoch++; abort?.abort(); set({ pending: null });
      if (resume) void controller.list(1);
    },
    setSources(next: readonly CampaignSource[]) {
      sources = next;
      if (!state.detail && !state.dirty && !state.uncertain && !source() && next[0]) set({ sourceKey: campaignSourceKey(next[0]), editor: initial(next[0]) });
    },
    setApi(next: CampaignApi) { api = next; },
    edit(field: keyof CampaignTemplate, value: string) {
      if (disposed || state.pending || !canView || !canOperate || state.uncertain || state.historyRevision !== null) return;
      retry = null;
      const editor = { ...state.editor, [field]: value };
      set({ editor, dirty: !same(editor, state.detail?.template ?? initial(source())), notice: null });
    },
    selectSource(key: string) {
      if (disposed || state.pending || state.detail || state.uncertain || !canView || !canOperate) return;
      const found = sources.find(s => campaignSourceKey(s) === key); if (!found) return;
      const editor = state.dirty ? state.editor : initial(found);
      retry = null; set({ sourceKey: key, detail: null, editor, dirty: !same(editor, initial(found)), versions: null, historyRevision: null,
        conflict: false, error: null, notice: state.dirty ? "已更换源版本，当前人工文案已保留；保存时会引用新的服务器源快照。" : null });
    },
    newDraft() {
      if (disposed || state.pending || state.dirty || !canView || !canOperate) return;
      retry = null; set({ detail: null, editor: initial(source()), versions: null, historyRevision: null, conflict: false, uncertain: false, error: null });
    },
    newRequest() { if (!disposed && !state.pending && !state.detail && !state.uncertain && canView && canOperate) { retry = null; set({ conflict: false, error: null }); } },
    copyToNewDraft() {
      if (disposed || state.pending || state.uncertain || !canView || !canOperate || !state.detail) return;
      const row = state.detail.campaign;
      const selected = sources.find(s => s.taskId === row.taskId && s.generationId === row.generationId && s.resultRevision === row.resultRevision);
      retry = null; set({ detail: null, sourceKey: selected ? campaignSourceKey(selected) : "", dirty: true, versions: null,
        historyRevision: null, conflict: false, error: null, notice: "文案已保留为新草稿输入，请选择有权访问的已保存源版本后创建。" });
    },
    list(page = state.page.page) {
      return run("list", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, signal);
        if (!result || result.page !== page || result.pageSize !== 20 || !integer(result.total, 0) || !Array.isArray(result.items) || result.items.length > 20
          || result.items.length > result.total || new Set(result.items.map(c => c.id)).size !== result.items.length) throw new Error("Invalid campaign page");
        result.items.forEach(summary);
        if (active()) set({ page: result, loaded: true });
      });
    },
    open(campaignId: string) {
      if (state.dirty || state.uncertain) { set({ notice: "请先保存当前输入，再打开其他活动。" }); return Promise.resolve(); }
      return run("detail", async (signal, active) => {
        const value = detail(await api.detail(options.enterpriseId, campaignId, signal), campaignId);
        if (active()) accept(value);
      });
    },
    reload() {
      const current = state.detail; if (!current) return Promise.resolve();
      return run("reload", async (signal, active) => {
        const value = detail(await api.detail(options.enterpriseId, current.campaign.id, signal), current.campaign.id);
        if (active()) { accept(value, true); set({ notice: `已重读服务器版本 ${value.campaign.revision}；当前输入已保留，请核对后保存。` }); }
      });
    },
    create() {
      const selected = source();
      if (state.detail || (!selected && !retry) || !canOperate || !valid(state.editor)) return Promise.resolve();
      if (!retry) {
        if (!selected) return Promise.resolve();
        retry = { enterpriseId: options.enterpriseId, taskId: selected.taskId, generationId: selected.generationId,
          resultRevision: selected.resultRevision, idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))(), template: { ...state.editor } };
      }
      const payload = retry;
      return run("create", async (signal, active) => {
        try {
          const value = detail(await api.create(payload, signal));
          if (value.campaign.taskId !== payload.taskId || value.campaign.generationId !== payload.generationId || value.campaign.resultRevision !== payload.resultRevision) throw new Error("Campaign source mismatch");
          if (active()) {
            const isNew = !state.page.items.some(c => c.id === value.campaign.id);
            accept(value); set({ page: { ...state.page, total: state.page.total + (isNew ? 1 : 0) }, notice: "活动草稿已保存到服务器；请前往独立审核，批准后再明确发布。" });
          }
        } catch (e) { if (active() && ![400, 401, 403, 404, 409].includes(status(e))) set({ uncertain: true }); throw e; }
      });
    },
    save() {
      const current = state.detail;
      if (!current || !canOperate || !state.dirty || state.conflict || state.historyRevision !== null || !valid(state.editor) || current.campaign.revision >= 1000) return Promise.resolve();
      const template = { ...state.editor };
      return run("save", async (signal, active) => {
        const value = detail(await api.update(current.campaign.id, { enterpriseId: options.enterpriseId, expectedRevision: current.campaign.revision, template }, signal), current.campaign.id);
        if (value.campaign.revision !== current.campaign.revision + 1) throw new Error("Invalid campaign revision");
        if (active()) { accept(value); set({ notice: `已保存活动版本 ${value.campaign.revision}。` }); }
      });
    },
    history(page = 1) {
      const current = state.detail; if (!current) return Promise.resolve();
      return run("history", async (signal, active) => {
        const value = await api.versions(options.enterpriseId, current.campaign.id, page, signal);
        if (!value || value.campaignId !== current.campaign.id || value.page !== page || value.pageSize !== 20 || !integer(value.total)
          || value.total > 1000 || !Array.isArray(value.items) || value.items.length > 20 || value.items.length > value.total
          || new Set(value.items.map(v => v.revision)).size !== value.items.length
          || value.items.some(v => !integer(v.revision) || v.revision > value.total || !valid(v.template) || !id(v.actorMemberId) || !date(v.createdAt))) throw new Error("Invalid campaign versions");
        if (active()) set({ versions: value });
      });
    },
    selectVersion(revision: number | null) {
      if (disposed || state.pending || state.dirty || !canView) return;
      if (revision === null) { set({ historyRevision: null }); return; }
      if (state.versions?.items.some(v => v.revision === revision)) set({ historyRevision: revision });
    },
  };
  return controller;
}
export type CampaignController = ReturnType<typeof createCampaignController>;
