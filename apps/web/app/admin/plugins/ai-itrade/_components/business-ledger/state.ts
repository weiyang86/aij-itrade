import type { AuditItem, Enterprise, HistoryItem, LedgerDetail, LedgerKind, LedgerRecord, LedgerRequest, Page } from "./types";

export type LedgerState = {
  kind: LedgerKind | null; enterprises: Enterprise[]; enterpriseId: string; directoryLoading: boolean;
  list: Page<LedgerRecord> | null; listLoading: boolean; recordId: string;
  detail: LedgerDetail | null; detailLoading: boolean; historyId: string;
  audit: Page<AuditItem> | null; auditLoading: boolean; error: string | null;
};
const blank = (kind: LedgerKind | null): LedgerState => ({ kind, enterprises: [], enterpriseId: "", directoryLoading: false,
  list: null, listLoading: false, recordId: "", detail: null, detailLoading: false, historyId: "", audit: null, auditLoading: false, error: null });
const statusOf = (error: unknown) => {
  if (!error || typeof error !== "object") return 0;
  const value = error as { status?: number; statusCode?: number };
  return value.status ?? value.statusCode ?? 0;
};
/** Pure state owner, supplied only the host's original Admin request. Every request is read-only. */
export function createBusinessLedgerStore(request: LedgerRequest, allowedKinds: readonly LedgerKind[], initialEnterpriseId?: string, initialRecordId?: string) {
  let send = request;
  let state = blank(allowedKinds[0] ?? null), active = true, scope = 0, listTicket = 0, detailTicket = 0, auditTicket = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<LedgerState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const invalidate = () => { scope++; listTicket++; detailTicket++; auditTicket++; };
  const current = (version: number) => active && version === scope;
  const fail = (error: unknown) => {
    if ([401, 403].includes(statusOf(error))) {
      invalidate(); publish({ ...blank(state.kind), error: "会话或授权已变化，请重新验证访问。" });
    } else publish({ error: "读取失败，请刷新重试。" });
  };
  const path = (kind: LedgerKind) => `/plugins/ai-itrade/admin/ledger/${kind}`;
  const query = (enterpriseId: string, page: number) => "?" + new URLSearchParams({ enterpriseId, page: String(page), pageSize: "20" });
  const clearDetail = () => ({ recordId: "", detail: null, detailLoading: false, historyId: "", audit: null, auditLoading: false });
  async function list(page = 1) {
    if (!active || !state.kind || !state.enterpriseId || !Number.isInteger(page) || page < 1 || page > 1000000) return;
    const version = scope, ticket = ++listTicket, kind = state.kind, enterpriseId = state.enterpriseId;
    detailTicket++; auditTicket++;
    publish({ ...clearDetail(), list: null, listLoading: true, error: null });
    try {
      const result = await send<Page<LedgerRecord>>(path(kind) + query(enterpriseId, page));
      if (current(version) && ticket === listTicket) {
        if (result.items.some(row => row.enterpriseId !== enterpriseId)) throw new Error("Scope mismatch");
        publish({ list: result, listLoading: false });
      }
    } catch (error) { if (current(version) && ticket === listTicket) { publish({ listLoading: false }); fail(error); } }
  }
  async function directory() {
    if (!active || !state.kind) return;
    invalidate(); const version = scope, kind = state.kind;
    publish({ ...blank(kind), directoryLoading: true });
    try {
      const result = await send<{ projectId: string; enterprises: Enterprise[] }>(path(kind) + "/enterprises");
      if (!current(version)) return;
      const enterpriseId = initialEnterpriseId === undefined ? result.enterprises[0]?.id ?? ""
        : result.enterprises.find(enterprise => enterprise.id === initialEnterpriseId)?.id ?? "";
      publish({ enterprises: result.enterprises, enterpriseId, directoryLoading: false,
        error: initialEnterpriseId !== undefined && !enterpriseId ? "目标企业不在当前类别的授权目录中，无法打开该企业台账。" : null });
      if (state.enterpriseId) await list();
      if (current(version) && state.enterpriseId && initialRecordId && /^[A-Za-z0-9_-]{1,128}$/.test(initialRecordId)) await detail(initialRecordId, 1, true);
    } catch (error) { if (current(version)) { publish({ directoryLoading: false }); fail(error); } }
  }
  async function detail(id: string, page = 1, initialTarget = false) {
    if (!active || !state.kind || !state.enterpriseId || (!state.list?.items.some(row => row.id === id)
      && !(initialTarget && id === initialRecordId && /^[A-Za-z0-9_-]{1,128}$/.test(id)))
      || !Number.isInteger(page) || page < 1 || page > 1000000) return;
    const version = scope, ticket = ++detailTicket, kind = state.kind, enterpriseId = state.enterpriseId;
    auditTicket++;
    publish({ recordId: id, detail: null, detailLoading: true, historyId: "", audit: null, auditLoading: false, error: null });
    try {
      const result = await send<LedgerDetail>(path(kind) + "/" + encodeURIComponent(id) + query(enterpriseId, page));
      if (current(version) && ticket === detailTicket) {
        if (result.record.id !== id || result.record.enterpriseId !== enterpriseId) throw new Error("Scope mismatch");
        publish({ detail: result, detailLoading: false, historyId: result.history.items[0]?.id ?? "" });
      }
    } catch (error) { if (current(version) && ticket === detailTicket) { publish({ detailLoading: false }); fail(error); } }
  }
  async function audit(page = 1) {
    if (!active || !state.detail || !state.kind || !Number.isInteger(page) || page < 1 || page > 1000000) return;
    const version = scope, ticket = ++auditTicket, kind = state.kind, id = state.recordId, enterpriseId = state.enterpriseId;
    publish({ audit: null, auditLoading: true, error: null });
    try {
      const result = await send<Page<AuditItem>>(path(kind) + "/" + encodeURIComponent(id) + "/audit" + query(enterpriseId, page));
      if (current(version) && ticket === auditTicket) publish({ audit: result, auditLoading: false });
    } catch (error) { if (current(version) && ticket === auditTicket) { publish({ auditLoading: false }); fail(error); } }
  }
  return {
    getSnapshot: () => state,
    setRequest(value: LedgerRequest) { send = value; },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() { active = true; return directory(); },
    dispose() { active = false; invalidate(); listeners.clear(); },
    directory, list, detail, audit,
    setKind(kind: LedgerKind) {
      if (!active || !allowedKinds.includes(kind)) return Promise.resolve();
      invalidate(); publish(blank(kind)); return directory();
    },
    setEnterprise(id: string) {
      if (!active || !state.enterprises.some(enterprise => enterprise.id === id)) return Promise.resolve();
      invalidate(); publish({ ...clearDetail(), enterpriseId: id, list: null, error: null }); return list();
    },
    selectHistory(id: string) { if (state.detail?.history.items.some((row: HistoryItem) => row.id === id)) publish({ historyId: id }); },
    closeDetail() { detailTicket++; auditTicket++; publish(clearDetail()); },
  };
}
export type BusinessLedgerStore = ReturnType<typeof createBusinessLedgerStore>;
