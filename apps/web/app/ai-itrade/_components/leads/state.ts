import { LEAD_STATUSES, type Lead, type LeadApi, type LeadDetail, type LeadExport, type LeadPage, type LeadPermissions, type LeadStatus, type ManualLeadInput, type PublicLeadApi, type PublicLeadInput } from "./types";
// eslint-disable-next-line no-control-regex -- reject untrusted hidden controls; keep multiline plain-text messages.
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v);
const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown, min = 1) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
const status = (e: unknown) => e && typeof e === "object" && "status" in e ? Number(e.status) : 0;
const cancelled = (e: unknown) => e && typeof e === "object" && (("name" in e && e.name === "AbortError") || ("code" in e && e.code === "UI_RESPONSE_STALE"));
export function leadError(error: unknown): string {
  const code = status(error);
  let message = ({ 400: "请核对输入后重试。", 401: "会话已失效，请重新登录。", 403: "当前身份无权执行此操作。", 404: "活动或线索当前不可用。",
    409: "最新保存版本已变化，当前输入已保留；请重读后核对再保存。", 429: "请求过于频繁，请稍后再试。" } as Record<number, string>)[code] ?? "请求未完成，请重试读取最新状态。";
  const value = error && typeof error === "object" && "correlationId" in error ? error.correlationId : null;
  if (typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value)) message += ` 关联编号：${value}`;
  return message;
}
function validateLead(l: Lead, enterpriseId: string, expectedId?: string): Lead {
  if (!l || !id(l.id) || l.enterpriseId !== enterpriseId || (expectedId && l.id !== expectedId) || !id(l.campaignId) || !id(l.sourceRecordId)
    || !text(l.contactName, 100) || !l.contactName.trim() || !text(l.email, 254) || !l.email.includes("@") || !text(l.company, 160) || !text(l.phone, 40) || !text(l.message, 2000)
    || !LEAD_STATUSES.includes(l.status) || !text(l.note, 2000) || !integer(l.revision) || typeof l.synthetic !== "boolean"
    || !date(l.createdAt) || !date(l.updatedAt)
    || (l.source === "manual" ? l.publicationId !== null || l.consent !== null || l.consentAt !== null || !id(l.recordedByMemberId)
      : (l.source !== undefined && l.source !== "landing-form") || !id(l.publicationId) || l.consent !== true || !date(l.consentAt))) throw new Error("Invalid lead response");
  return l;
}
function validateDetail(value: LeadDetail, enterpriseId: string, expectedId: string): LeadDetail {
  validateLead(value?.lead, enterpriseId, expectedId);
  if (!Array.isArray(value.changes) || value.changes.length > 100 || value.changes.length !== Math.min(100, value.lead.revision - 1)
    || value.changes.some((c, i) => c.revision !== value.lead.revision - i || !LEAD_STATUSES.includes(c.status) || !text(c.note, 2000) || !id(c.actorMemberId) || !date(c.createdAt))
    || (value.changes[0] && (value.changes[0].status !== value.lead.status || value.changes[0].note !== value.lead.note))) throw new Error("Invalid follow-up history");
  return value;
}
export function validateLeadExport(value: LeadExport, enterpriseId: string): LeadExport {
  if (!value || value.enterpriseId !== enterpriseId || value.filename !== `leads-${enterpriseId}.csv` || value.contentType !== "text/csv;charset=utf-8"
    || typeof value.csv !== "string" || !value.csv.startsWith("\ufeff") || value.csv.length > 16000000 || !integer(value.total, 0) || value.total > 2000) throw new Error("Invalid lead export");
  return value; // Preserve original one-use SideEffectFence receipt object identity.
}

export type LeadState = { page: LeadPage; loaded: boolean; filter: LeadStatus | ""; detail: LeadDetail | null; editor: { status: LeadStatus; note: string };
  manual: { contactName: string; email: string; company: string; phone: string; message: string }; manualUncertain: boolean;
  dirty: boolean; conflict: boolean; pending: string | null; error: string | null; notice: string | null };
const initial = (): LeadState => ({ page: { items: [], total: 0, page: 1, pageSize: 20 }, loaded: false, filter: "", detail: null,
  editor: { status: "new", note: "" }, manual: { contactName: "", email: "", company: "", phone: "", message: "" }, manualUncertain: false,
  dirty: false, conflict: false, pending: null, error: null, notice: null });
export function createLeadController(options: { api: LeadApi; enterpriseId: string; campaignId?: string; permissions: LeadPermissions; onExport: (value: LeadExport) => void; requestKey?: () => string }) {
  let state = initial(), api = options.api, permissions = options.permissions, onExport = options.onExport;
  let epoch = 0, disposed = false, abort: AbortController | null = null;
  let manualRetry: ManualLeadInput | null = null;
  function scopedLead(lead: Lead) {
    if (options.campaignId && lead.campaignId !== options.campaignId) throw new Error("Lead activity mismatch");
    return lead;
  }
  const listeners = new Set<() => void>();
  const set = (patch: Partial<LeadState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const reset = () => { state = initial(); listeners.forEach(fn => fn()); };
  const stop = () => { epoch++; abort?.abort(); abort = null; };
  async function run(name: string, action: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || !permissions.view || state.pending) return;
    const turn = ++epoch; abort = new AbortController(); const signal = abort.signal;
    const active = () => !disposed && permissions.view && turn === epoch && !signal.aborted;
    set({ pending: name, error: null, notice: null });
    try { await action(signal, active); }
    catch (e) {
      if (!active() || cancelled(e)) return;
      if ([401, 403].includes(status(e))) { stop(); manualRetry = null; permissions = { view: false, operate: false, export: false }; reset(); set({ error: leadError(e) }); }
      else set({ error: leadError(e), ...(name === "save" ? { conflict: true } : {}),
        ...(name === "manual" ? { manualUncertain: ![400,401,403,404,409].includes(status(e)) } : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  function accept(value: LeadDetail, preserve = false) {
    const editor = preserve ? state.editor : { status: value.lead.status, note: value.lead.note };
    set({ detail: value, editor, dirty: editor.status !== value.lead.status || editor.note !== value.lead.note, conflict: false,
      page: { ...state.page, items: state.page.items.map(row => row.id === value.lead.id ? value.lead : row) } });
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    start(initialLeadId?: string) {
      disposed = false;
      const loading = controller.list(1), turn = epoch;
      return loading.then(() => { if (!disposed && turn === epoch && permissions.view && initialLeadId) return controller.open(initialLeadId); });
    },
    dispose() { disposed = true; stop(); manualRetry = null; state = initial(); listeners.clear(); },
    setApi(next: LeadApi, sink: (value: LeadExport) => void) { api = next; onExport = sink; },
    setPermissions(next: LeadPermissions) {
      if (permissions.view === next.view && permissions.operate === next.operate && permissions.export === next.export) return;
      const resume = next.view && (!!state.pending || !state.loaded); stop(); permissions = next;
      if (!next.view) { manualRetry = null; reset(); } else set({ pending: null });
      if (resume) void controller.list();
    },
    edit(field: "status" | "note", value: string) {
      if (disposed || !permissions.view || !permissions.operate || state.pending || !state.detail) return;
      if (field === "status" && !LEAD_STATUSES.includes(value as LeadStatus)) return;
      const editor = { ...state.editor, [field]: value };
      set({ editor, dirty: editor.status !== state.detail.lead.status || editor.note !== state.detail.lead.note });
    },
    list(page = state.page.page, filter = state.filter) {
      return run("list", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, filter || undefined, signal, options.campaignId);
        if (!result || result.page !== page || result.pageSize !== 20 || !integer(result.total, 0) || !Array.isArray(result.items) || result.items.length > 20
          || result.items.length > result.total || new Set(result.items.map(l => l.id)).size !== result.items.length) throw new Error("Invalid lead page");
        result.items.forEach(l => { scopedLead(validateLead(l, options.enterpriseId)); if (filter && l.status !== filter) throw new Error("Invalid lead filter"); });
        if (active()) set({ page: result, filter, loaded: true });
      });
    },
    open(leadId: string) {
      if (state.dirty) { set({ notice: "请先保存当前跟进输入，再打开其他线索。" }); return Promise.resolve(); }
      return run("detail", async (signal, active) => { const result = validateDetail(await api.detail(options.enterpriseId, leadId, signal), options.enterpriseId, leadId); scopedLead(result.lead); if (active()) accept(result); });
    },
    reload() {
      const current = state.detail; if (!current) return Promise.resolve();
      return run("reload", async (signal, active) => {
        const result = validateDetail(await api.detail(options.enterpriseId, current.lead.id, signal), options.enterpriseId, current.lead.id);
        scopedLead(result.lead);
        if (active()) { accept(result, true); set({ notice: `已读取版本 ${result.lead.revision}，输入已保留；请核对后保存。` }); }
      });
    },
    save() {
      const current = state.detail;
      if (!current || !permissions.operate || !state.dirty || state.conflict || !text(state.editor.note, 2000) || current.lead.revision >= 2147483647) return Promise.resolve();
      const body = { enterpriseId: options.enterpriseId, expectedRevision: current.lead.revision, ...state.editor };
      return run("save", async (signal, active) => {
        const result = validateDetail(await api.update(current.lead.id, body, signal), options.enterpriseId, current.lead.id);
        scopedLead(result.lead);
        if (result.lead.revision !== body.expectedRevision + 1 || result.lead.status !== body.status || result.lead.note !== body.note.trim().replace(/\r\n?/g, "\n")) throw new Error("Invalid saved lead");
        if (active()) { accept(result); set({ notice: "跟进已保存。" }); }
      });
    },
    editManual(field: keyof LeadState["manual"], value: string) {
      if (disposed || !permissions.operate || !permissions.view || state.pending || state.manualUncertain) return;
      manualRetry = null; set({ manual: { ...state.manual, [field]: value } });
    },
    createManual() {
      if (!permissions.operate || !permissions.view || !options.campaignId || state.pending || state.dirty) return Promise.resolve();
      if (!manualRetry) {
        const input = state.manual;
        if (!input.contactName.trim() || !text(input.contactName,100) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())
          || !text(input.email,254) || !text(input.company,160) || !text(input.phone,40) || !text(input.message,2000)) {
          set({ error: "请填写联系人与有效邮箱，并核对线索信息。" }); return Promise.resolve();
        }
        manualRetry = { ...input, enterpriseId: options.enterpriseId, campaignId: options.campaignId,
          idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() };
      }
      const attempt = manualRetry;
      return run("manual", async (signal, active) => {
        const response = await api.createManual(attempt, signal);
        const result = validateDetail(response, options.enterpriseId, response.lead.id); scopedLead(result.lead);
        if (result.lead.source !== "manual") throw new Error("Manual lead provenance mismatch");
        if (active()) {
          manualRetry = null; accept(result);
          const known = state.page.items.some(lead => lead.id === result.lead.id);
          set({ manual: initial().manual, manualUncertain: false, filter: "", page: { ...state.page,
            items: [result.lead,...state.page.items.filter(lead => lead.id !== result.lead.id)].slice(0,20), total: state.page.total + (known ? 0 : 1) }, notice: "手工线索已录入。" });
        }
      });
    },
    export() {
      if (!permissions.export) return Promise.resolve();
      return run("export", async (signal, active) => { const result = validateLeadExport(await api.export(options.enterpriseId, signal, options.campaignId), options.enterpriseId); if (active() && permissions.export) onExport(result); });
    },
  };
  return controller;
}
export type LeadController = ReturnType<typeof createLeadController>;

export type PublicLeadState = { input: { contactName: string; email: string; company: string; phone: string; message: string; consent: boolean };
  pending: boolean; received: boolean; unavailable: boolean; rateLimited: boolean; error: string | null };
const publicInitial = (): PublicLeadState => ({ input: { contactName: "", email: "", company: "", phone: "", message: "", consent: false }, pending: false, received: false, unavailable: false, rateLimited: false, error: null });
export function createPublicLeadController(options: { api: PublicLeadApi; slug: string }) {
  let state = publicInitial(), disposed = false, epoch = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PublicLeadState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    start() { disposed = false; },
    dispose() { disposed = true; epoch++; abort?.abort(); state = publicInitial(); listeners.clear(); },
    edit(field: keyof PublicLeadState["input"], value: string | boolean) {
      if (!disposed && !state.pending && !state.received) set({ input: { ...state.input, [field]: value } });
    },
    async submit() {
      if (disposed || state.pending || state.received || state.unavailable || state.rateLimited || !state.input.consent) return;
      const input = state.input;
      if (!input.contactName.trim() || !text(input.contactName, 100) || !text(input.email, 254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())
        || !text(input.company, 160) || !text(input.phone, 40) || !text(input.message, 2000)) { set({ error: "请核对联系人、邮箱和留言。" }); return; }
      const payload: PublicLeadInput = { ...input, consent: true };
      const turn = ++epoch; abort = new AbortController(); const signal = abort.signal;
      set({ pending: true, error: null });
      try {
        const value = await options.api.submit(options.slug, payload, signal);
        if (disposed || turn !== epoch || signal.aborted) return;
        if (!value || value.received !== true || Object.keys(value).length !== 1) throw new Error("Invalid lead receipt");
        set({ input: publicInitial().input, received: true });
      } catch (e) {
        if (!disposed && turn === epoch && !signal.aborted && !cancelled(e)) set({ error: leadError(e), unavailable: status(e) === 404, rateLimited: status(e) === 429 });
      } finally { if (!disposed && turn === epoch) { abort = null; set({ pending: false }); } }
    },
  };
}
export type PublicLeadController = ReturnType<typeof createPublicLeadController>;
