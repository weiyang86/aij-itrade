import { AuditInputError, auditId, auditKind, auditPage, defaultDraft, directory as parseDirectory, positive, queryFromDraft, row, selectorQuery, timestamp } from "./contract";
import { AUDIT_KINDS } from "./types";
import type { AuditApi, AuditAuthority, AuditDraft, AuditKind, AuditPage, AuditQuery, AuditRow, AuditSelectors, AuditSource, EnterpriseBusinessAuditProps, EnterpriseDirectory } from "./types";

export type AuditState = {
  kind: AuditKind | null; enterpriseId: string; directory: EnterpriseDirectory | null; directoryLoading: boolean; directoryError: string;
  draft: AuditDraft; query: AuditQuery | null; rows: AuditPage | null; loading: boolean; error: string;
  page: number; pageSize: number; detailId: string; detail: AuditRow | null; detailLoading: boolean; detailError: string;
  sourceLoading: boolean; sourceError: string; rejected: boolean; selectorNotice: string;
};
export function permittedKinds(a: AuditAuthority): AuditKind[] {
  return a.canReadAudit && a.canViewBusinessAudit ? AUDIT_KINDS.filter(k => a.allowedKinds.includes(k)) : [];
}
export function failureStatus(e: unknown): number {
  return e && typeof e === "object" && "status" in e && typeof e.status === "number" ? e.status : 503;
}
export function failureMessage(e: unknown): string {
  if (e instanceof AuditInputError) return e.message;
  if (e && typeof e === "object" && "name" in e && e.name === "AbortError") return "读取已取消，可重试当前筛选。";
  const s = failureStatus(e);
  return s === 400 ? "筛选不符合要求（400），请检查 ID 和最多 90 天的时间范围。"
    : s === 401 ? "登录已失效（401），请通过原登录入口重新登录后访问当前查询网址。"
    : s === 403 ? "当前企业或功能访问被拒绝（403），请重新验证授权。筛选输入已保留。"
    : s === 404 ? "记录当前不可读取（404），请核对企业范围或刷新列表。"
    : "暂时无法读取审计数据（503），筛选输入已保留，可重试。";
}
type Ports = Pick<EnterpriseBusinessAuditProps, "onSelectionChange" | "onAccessRejected" | "canOpenSource" | "onOpenSource">;
function initialState(a: AuditAuthority, selectors: AuditSelectors, now: number): AuditState {
  const kinds = permittedKinds(a), draft = defaultDraft(now);
  let kind = kinds[0] ?? null, enterpriseId = "", page = 1, pageSize = 20, selectorNotice = "";
  const notice = () => { selectorNotice = "网址含有无效或当前未授权的选择，请核对当前功能、企业和筛选后重新查询。"; };
  if (selectors.kind !== undefined) { try { const k = auditKind(selectors.kind); if (kinds.includes(k)) kind = k; else notice(); } catch { notice(); } }
  if (selectors.enterpriseId !== undefined) { try { enterpriseId = auditId(selectors.enterpriseId); } catch { notice(); } }
  for (const field of ["resourceId", "correlationId", "from", "to", "status"] as const) {
    if (selectors[field] === undefined) continue;
    if (typeof selectors[field] !== "string" || (selectors[field] as string).length > 128) { notice(); continue; }
    Object.assign(draft, { [field]: selectors[field] });
  }
  if (selectors.from === undefined && typeof selectors.to === "string") {
    try { draft.from = defaultDraft(Date.parse(timestamp(selectors.to))).from; } catch { notice(); }
  }
  try { if (selectors.page !== undefined) page = positive(selectors.page, 10000); } catch { notice(); }
  try { if (selectors.pageSize !== undefined) pageSize = positive(selectors.pageSize, 50); } catch { notice(); }
  if (enterpriseId) { try { queryFromDraft(enterpriseId, draft, page, pageSize); } catch { notice(); } }
  return { kind, enterpriseId, directory: null, directoryLoading: false, directoryError: "", draft, query: null, rows: null, loading: false, error: "",
    page, pageSize, detailId: "", detail: null, detailLoading: false, detailError: "", sourceLoading: false, sourceError: "", rejected: false, selectorNotice };
}
/** Identity-scoped read store: actual AbortSignals plus generations protect even non-cooperative transports. */
export function createEnterpriseBusinessAuditStore(initialApi: AuditApi | undefined, authority: AuditAuthority,
  selectors: AuditSelectors = {}, initialPorts: Ports = {}, now = Date.now()) {
  let api = initialApi, ports = initialPorts, state = initialState(authority, selectors, now), alive = true, epoch = 0;
  const listeners = new Set<() => void>();
  const controllers: Partial<Record<"directory" | "list" | "detail" | "source", AbortController>> = {};
  const current = (e: number, type: keyof typeof controllers, c: AbortController) => alive && e === epoch && controllers[type] === c && !c.signal.aborted;
  const update = (patch: Partial<AuditState>) => { if (alive) { state = { ...state, ...patch }; listeners.forEach(f => f()); } };
  function abort(...types: (keyof typeof controllers)[]) { for (const type of types) { controllers[type]?.abort(); delete controllers[type]; } }
  function start(type: keyof typeof controllers) { abort(type); const c = new AbortController(); controllers[type] = c; return c; }
  const enabled = () => alive && !!api && !!state.kind && permittedKinds(authority).includes(state.kind);
  const ready = () => enabled() && !state.rejected && !state.directoryLoading && !!state.directory?.enterprises.some(e => e.id === state.enterpriseId);
  function clearDetail() {
    abort("detail", "source");
    update({ detailId: "", detail: null, detailLoading: false, detailError: "", sourceLoading: false, sourceError: "" });
  }
  function reject(error: unknown, field: "directoryError" | "error" | "detailError" | "sourceError") {
    const status = failureStatus(error);
    if (status === 401 || status === 403) {
      ++epoch; abort("directory", "list", "detail", "source");
      update({ directory: null, rows: null, detail: null, detailId: "", query: null, rejected: true,
        directoryLoading: false, loading: false, detailLoading: false, sourceLoading: false, error: failureMessage(error) });
      ports.onAccessRejected?.(status);
    }
    update({ [field]: failureMessage(error) });
  }
  async function load(q: AuditQuery) {
    if (!ready() || !state.kind) return;
    const k = state.kind, e = epoch, c = start("list"); clearDetail();
    update({ loading: true, rows: null, error: "", query: q, page: q.page, pageSize: q.pageSize, selectorNotice: "" });
    ports.onSelectionChange?.(selectorQuery(k, q));
    try {
      const result = auditPage(await api!.list(k, q, c.signal), k, q);
      if (!current(e, "list", c)) return;
      // Concurrent deletions or an old URL can leave a valid page beyond the current total.
      if (!result.items.length && q.page > 1 && (q.page - 1) * q.pageSize >= result.total) {
        await load({ ...q, page: Math.max(1, Math.ceil(result.total / q.pageSize)) }); return;
      }
      update({ rows: result });
    } catch (error) { if (current(e, "list", c)) reject(error, "error"); }
    finally { if (current(e, "list", c)) update({ loading: false }); }
  }
  async function submit(page = 1, pageSize = state.pageSize) {
    if (!ready()) return;
    let q: AuditQuery;
    try { q = queryFromDraft(state.enterpriseId, state.draft, page, pageSize); }
    catch (error) { abort("list"); clearDetail(); update({ rows: null, query: null, loading: false, error: failureMessage(error) }); return; }
    await load(q);
  }
  async function directory() {
    if (!enabled() || !state.kind) return;
    ++epoch; abort("list", "detail", "source");
    const k = state.kind, e = epoch, c = start("directory");
    update({ directoryLoading: true, directory: null, directoryError: "", rows: null, query: null, loading: false, detail: null,
      detailId: "", detailLoading: false, sourceLoading: false, detailError: "", sourceError: "", error: "", rejected: false });
    try {
      const value = parseDirectory(await api!.enterprises(k, c.signal));
      if (!current(e, "directory", c)) return;
      update({ directory: value, directoryLoading: false });
      if (state.enterpriseId) {
        if (!value.enterprises.some(v => v.id === state.enterpriseId)) {
          update({ enterpriseId: "", selectorNotice: "所选企业不在当前功能的服务端授权目录中，请重新选择。" }); return;
        }
        if (state.selectorNotice) return;
        await submit(state.page);
      }
    } catch (error) { if (current(e, "directory", c)) reject(error, "directoryError"); }
    finally { if (current(e, "directory", c)) update({ directoryLoading: false }); }
  }
  async function detail(id: string) {
    if (!ready() || !state.kind || !state.query || !state.rows?.items.some(r => r.id === id)) return;
    const k = state.kind, q = state.query, e = epoch, c = start("detail"); abort("source");
    update({ detailId: id, detail: null, detailLoading: true, detailError: "", sourceLoading: false, sourceError: "" });
    try { const value = row(await api!.detail(k, id, q, c.signal), k, q, id); if (current(e, "detail", c)) update({ detail: value }); }
    catch (error) { if (current(e, "detail", c)) reject(error, "detailError"); }
    finally { if (current(e, "detail", c)) update({ detailLoading: false }); }
  }
  function sourceDenial(s: AuditSource | null): string {
    if (!s) return "原业务来源未提供。";
    if (!s.available) return s.reason || "原业务来源当前不可用。";
    if (!ready() || s.kind !== state.kind || s.enterpriseId !== state.enterpriseId) return "请重新验证当前企业与功能。";
    if (!ports.onOpenSource || !ports.canOpenSource?.(s)) return "当前账号没有原台账入口权限，或来源读取尚未接入。";
    return "";
  }
  return {
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }, getSnapshot: () => state,
    activate() {
      // React's effect replay is the same identity, but dispose has erased all
      // private results. Re-validate only the original untrusted URL selectors;
      // never resurrect a response, directory, source or old controller.
      if (!alive) state = initialState(authority, selectors, Date.now());
      alive = true;
    }, setPorts(value: Ports) { ports = value; }, setApi(value: AuditApi | undefined) { api = value; },
    directory, submit, detail, closeDetail: clearDetail, sourceDenial,
    async chooseEnterprise(id: string) {
      if (!enabled() || state.directoryLoading || !state.directory?.enterprises.some(v => v.id === id)) return;
      ++epoch; abort("list"); clearDetail();
      update({ enterpriseId: id, rows: null, query: null, page: 1, rejected: false, error: "", loading: false }); await submit();
    },
    async chooseKind(value: unknown) {
      let k: AuditKind; try { k = auditKind(value); } catch { return; }
      if (!permittedKinds(authority).includes(k) || k === state.kind) return;
      ++epoch; abort("directory", "list"); clearDetail();
      update({ kind: k, enterpriseId: "", directory: null, rows: null, query: null, page: 1, rejected: false, error: "", loading: false, selectorNotice: "" });
      ports.onSelectionChange?.(new URLSearchParams({ kind: k }).toString()); await directory();
    },
    edit(patch: Partial<AuditDraft>) {
      if (!enabled()) return;
      abort("list"); clearDetail(); update({ draft: { ...state.draft, ...patch }, rows: null, query: null, loading: false, error: "" });
    },
    async reset() { if (!enabled()) return; update({ draft: defaultDraft(), page: 1, pageSize: 20 }); await submit(); },
    async page(page: number, pageSize: number) {
      if (!ready() || !state.query || state.loading) return;
      try { await load({ ...state.query, page: positive(page, 10000), pageSize: positive(pageSize, 50) }); }
      catch { update({ error: failureMessage(new AuditInputError()) }); }
    },
    async openSource() {
      const s = state.detail?.source ?? null;
      if (!s || sourceDenial(s) || state.sourceLoading) return;
      const e = epoch, c = start("source"); update({ sourceLoading: true, sourceError: "" });
      try { await ports.onOpenSource!({ ...s }, c.signal); }
      catch (error) { if (current(e, "source", c)) reject(error, "sourceError"); }
      finally { if (current(e, "source", c)) update({ sourceLoading: false }); }
    },
    dispose() { alive = false; ++epoch; abort("directory", "list", "detail", "source"); state = initialState(authority, {}, Date.now()); listeners.clear(); },
  };
}
export type EnterpriseBusinessAuditStore = ReturnType<typeof createEnterpriseBusinessAuditStore>;
