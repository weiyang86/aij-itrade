import * as C from "./contract";
import type { AdminCampaignLeadsProps, AuditMetadata, Authority, CampaignDetail, CampaignLeadsApi, CampaignSummary, EnterpriseDirectory, LeadDetail, LeadSummary, LedgerKind, Page } from "./types";

export type FeatureState = {
  directory: EnterpriseDirectory | null; enterpriseId: string; directoryLoading: boolean; directoryError: string;
  rows: Page<CampaignSummary | LeadSummary> | null; page: number; loading: boolean; error: string;
  detailId: string; detail: CampaignDetail | LeadDetail | null; detailLoading: boolean; detailError: string;
  audit: Page<AuditMetadata> | null; auditPage: number; auditLoading: boolean; auditError: string; rejected: boolean;
};
export type LedgerState = { kind: LedgerKind; campaign: FeatureState; lead: FeatureState };
export const permitted = (a: Authority, k: LedgerKind) => a.allowedKinds.includes(k) && (k === "campaign" ? a.canViewCampaigns : a.canViewLeads);
const empty = (enterpriseId = ""): FeatureState => ({ directory: null, enterpriseId, directoryLoading: false, directoryError: "",
  rows: null, page: 1, loading: false, error: "", detailId: "", detail: null, detailLoading: false, detailError: "",
  audit: null, auditPage: 1, auditLoading: false, auditError: "", rejected: false });
const status = (e: unknown): number => e && typeof e === "object" && "status" in e && typeof e.status === "number" ? e.status : 503;
export function failureMessage(error: unknown): string {
  if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return "请求已取消，可重新读取。";
  return ({ 400: "请求参数不符合要求（400），请核对企业与记录。", 401: "登录已失效（401），请通过原登录入口重新登录。",
    403: "当前企业或此功能的访问被拒绝（403），请重新验证授权。", 404: "记录当前不可读取（404），请核对企业与记录编号。",
    409: "原记录状态已变化（409），请重新读取。" } as Record<number, string>)[status(error)] ?? "暂时无法读取台账（503），可保留当前选择重试。";
}
type ReadChannel = "directory" | "list" | "detail" | "audit";
/** Memory-only, per-feature scope and sequence checks. No identity, permission or grant owner. */
export function createAdminCampaignLeadsStore(initialApi: CampaignLeadsApi | undefined, authority: Authority,
  initial: Pick<AdminCampaignLeadsProps, "initialKind" | "initialEnterpriseId" | "initialRecordId"> = {}) {
  const first = initial.initialKind && permitted(authority, initial.initialKind) ? initial.initialKind
    : permitted(authority, "campaign") ? "campaign" : "lead";
  function initialState(): LedgerState {
    const value: LedgerState = { kind: first, campaign: empty(), lead: empty() };
    if (initial.initialEnterpriseId && permitted(authority, first)) {
      try { value[first].enterpriseId = C.id(initial.initialEnterpriseId); if (initial.initialRecordId) value[first].detailId = C.id(initial.initialRecordId); }
      catch { value[first].directoryError = "初始企业或记录编号不符合要求。"; }
    }
    return value;
  }
  let state = initialState(), api = initialApi, alive = true, lifetime = 0;
  const scopes = { campaign: 0, lead: 0 }, sequence = {
    campaign: { directory: 0, list: 0, detail: 0, audit: 0 }, lead: { directory: 0, list: 0, detail: 0, audit: 0 },
  }, listeners = new Set<() => void>();
  const update = (k: LedgerKind, patch: Partial<FeatureState>) => {
    if (!alive) return; state = { ...state, [k]: { ...state[k], ...patch } }; listeners.forEach(f => f());
  };
  const allowed = (k: LedgerKind) => alive && !!api && permitted(authority, k);
  const ready = (k: LedgerKind) => allowed(k) && !state[k].directoryLoading && !state[k].rejected &&
    !!state[k].directory?.enterprises.some(e => e.id === state[k].enterpriseId);
  const begin = (k: LedgerKind, channel: ReadChannel) => {
    const l = lifetime, s = scopes[k], n = ++sequence[k][channel];
    return () => alive && l === lifetime && s === scopes[k] && n === sequence[k][channel];
  };
  function failure(k: LedgerKind, error: unknown, field: "directoryError" | "error" | "detailError" | "auditError") {
    if (status(error) === 401) {
      for (const f of ["campaign", "lead"] as const) {
        ++scopes[f]; update(f, { ...empty(state[f].enterpriseId), page: state[f].page, rejected: true, directoryError: failureMessage(error) });
      }
    } else if (status(error) === 403) {
      ++scopes[k]; update(k, { ...empty(state[k].enterpriseId), page: state[k].page, rejected: true, [field]: failureMessage(error) });
    } else update(k, { [field]: failureMessage(error) });
  }
  async function list(k: LedgerKind, p = state[k].page) {
    if (!ready(k)) return; C.pageNumber(p); const current = begin(k, "list"), e = state[k].enterpriseId;
    update(k, { rows: null, page: p, loading: true, error: "" });
    try {
      const rows: Page<CampaignSummary | LeadSummary> = k === "campaign"
        ? C.page(await api!.campaigns(e, p), p, v => C.campaign(v, e)) : C.page(await api!.leads(e, p), p, v => C.lead(v, e));
      if (current()) update(k, { rows });
    } catch (error) { if (current()) failure(k, error, "error"); }
    finally { if (current()) update(k, { loading: false }); }
  }
  async function audit(k: LedgerKind, p = state[k].auditPage) {
    if (!ready(k) || !state[k].detail) return; C.pageNumber(p);
    const current = begin(k, "audit"), e = state[k].enterpriseId, r = state[k].detailId;
    update(k, { audit: null, auditPage: p, auditLoading: true, auditError: "" });
    try { const value = C.page(await api!.audit(k, e, r, p), p, C.audit); if (current()) update(k, { audit: value }); }
    catch (error) { if (current()) failure(k, error, "auditError"); }
    finally { if (current()) update(k, { auditLoading: false }); }
  }
  async function detail(k: LedgerKind, recordId = state[k].detailId) {
    if (!ready(k) || !recordId) return; C.id(recordId); const current = begin(k, "detail"), e = state[k].enterpriseId;
    ++sequence[k].audit; update(k, { detailId: recordId, detail: null, detailLoading: true, detailError: "", audit: null, auditPage: 1, auditLoading: false, auditError: "" });
    try {
      const value = k === "campaign" ? C.campaignDetail(await api!.campaign(e, recordId), e, recordId) : C.leadDetail(await api!.lead(e, recordId), e, recordId);
      if (current()) { update(k, { detail: value }); await audit(k, 1); }
    } catch (error) { if (current()) failure(k, error, "detailError"); }
    finally { if (current()) update(k, { detailLoading: false }); }
  }
  async function directory(k: LedgerKind) {
    if (!allowed(k)) return; ++scopes[k]; const current = begin(k, "directory"), e = state[k].enterpriseId, r = state[k].detailId;
    update(k, { ...empty(e), page: state[k].page, detailId: r, directoryLoading: true });
    try {
      const value = C.directory(await api!.enterprises(k)); if (!current()) return;
      update(k, { directory: value, directoryLoading: false, rejected: false });
      if (e && !value.enterprises.some(v => v.id === e)) {
        update(k, { detailId: "", directoryError: "所选企业不在此功能当前授权目录中；请选择可访问企业。" }); return;
      }
      if (e) await Promise.all([list(k), r ? detail(k, r) : Promise.resolve()]);
    } catch (error) { if (current()) failure(k, error, "directoryError"); }
    finally { if (current()) update(k, { directoryLoading: false }); }
  }
  async function choose(k: LedgerKind, enterpriseId: string) {
    if (!allowed(k) || state[k].directoryLoading || !state[k].directory?.enterprises.some(e => e.id === enterpriseId)) return;
    C.id(enterpriseId); ++scopes[k]; update(k, { ...empty(enterpriseId), directory: state[k].directory }); await list(k, 1);
  }
  function closeDetail(k: LedgerKind) {
    ++sequence[k].detail; ++sequence[k].audit;
    update(k, { detailId: "", detail: null, detailLoading: false, detailError: "", audit: null, auditLoading: false, auditError: "", auditPage: 1 });
  }
  return {
    getSnapshot: () => state, subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setApi: (value: CampaignLeadsApi | undefined) => { api = value; },
    activate: () => { if (!alive) { state = initialState(); alive = true; listeners.forEach(f => f()); } }, directory, choose, list, detail, audit, closeDetail,
    selectKind: (k: LedgerKind) => {
      if (!allowed(k)) return; state = { ...state, kind: k }; listeners.forEach(f => f());
      if (!state[k].directory && !state[k].directoryLoading) void directory(k);
    },
    dispose: () => { ++lifetime; ++scopes.campaign; ++scopes.lead; state = { kind: first, campaign: empty(), lead: empty() }; alive = false; },
  };
}
export type CampaignLeadsStore = ReturnType<typeof createAdminCampaignLeadsStore>;
