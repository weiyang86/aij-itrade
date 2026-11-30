import { accessRequest, createBody, decisionBody, enterprise as parseEnterprise, page, reason, target } from "./contract";
import type { AccessRequest, AccessReviewApi, Authority, CreateRequest, DecisionRequest, Enterprise, Page, Target } from "./types";

export type ReviewState = {
  enterprises: Page<Enterprise> | null; targets: Page<Target> | null; requests: Page<AccessRequest> | null;
  enterprise: Enterprise | null; selectedTarget: Target | null; requestReason: string;
  detail: AccessRequest | null; detailId: string; decisionReason: string; decision: "approve" | "return";
  expectedRevision: number | null; conflict: boolean; latestReady: boolean;
  directoryLoading: boolean; targetsLoading: boolean; requestsLoading: boolean; detailLoading: boolean;
  saving: "create" | "decision" | null; createAttempted: boolean; decisionAttempted: boolean;
  directoryError: string; targetsError: string; requestsError: string; detailError: string; mutationError: string;
  accessRejected: boolean; receipt: string;
  directoryPage: number; targetsPage: number; requestsPage: number;
  createConflict: boolean; createLatestReady: boolean;
};
export function failureStatus(error: unknown): number {
  return error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 503;
}
export function failureMessage(error: unknown): string {
  if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return "请求已取消；未确认保存结果，可重试原提交。";
  const s = failureStatus(error);
  return s === 400 ? "输入不符合要求（400），请检查后开始新操作。"
    : s === 401 ? "登录已失效（401），请通过原登录入口重新登录。"
    : s === 403 ? "当前访问被拒绝（403），请重新验证原企业与功能授权。"
    : s === 404 ? "记录当前不可读取（404），请刷新并核对企业范围。"
    : s === 409 ? "服务端状态已变化（409）；输入已保留，请读取最新记录并明确开始新操作。"
    : "暂时无法确认服务端结果（503）；输入已保留，可重试原提交或重新读取。";
}
export function reviewDenial(r: AccessRequest | null, a: Authority, now: number): string {
  if (!a.canReview) return "当前账号没有复核权限。";
  if (!r) return "请先读取有效的服务端申请详情。";
  try { accessRequest(r); } catch { return "申请数据异常，复核已关闭。"; }
  if (r.applicant.sysUserId === a.sysUserId) return "申请人不能复核自己的申请。";
  if (r.target.sysUserId === a.sysUserId) return "目标管理员不能复核此申请。";
  if (r.state !== "pending") return "申请已有不可变复核结果。";
  if (!Number.isFinite(now) || now < Date.parse(r.createdAt) || now >= Date.parse(r.expiresAt)) return "申请已过期或时间无效；服务端会重新核验原申请会话。";
  return "";
}
const empty = (): ReviewState => ({ enterprises: null, targets: null, requests: null, enterprise: null, selectedTarget: null,
  requestReason: "", detail: null, detailId: "", decisionReason: "", decision: "approve", expectedRevision: null,
  conflict: false, latestReady: false, directoryLoading: false, targetsLoading: false, requestsLoading: false, detailLoading: false,
  saving: null, createAttempted: false, decisionAttempted: false, directoryError: "", targetsError: "", requestsError: "",
  detailError: "", mutationError: "", accessRejected: false, receipt: "", directoryPage: 1, targetsPage: 1, requestsPage: 1,
  createConflict: false, createLatestReady: false });

/** Identity-bound, memory-only store follows migrated plugin-settings lifetime/CAS conventions.
 * Exact failed mutation retries reuse frozen bodies/keys; only explicit new actions release them. */
export function createAdminAccessReviewStore(initialApi: AccessReviewApi | undefined, authority: Authority,
  options: { now?: () => number; key?: () => string } = {}) {
  let api = initialApi, state = empty(), alive = true, lifetime = 0, scope = 0;
  let createAttempt: CreateRequest | null = null, decisionAttempt: DecisionRequest | null = null;
  let decisionBase: AccessRequest | null = null;
  const sequence = { directory: 0, targets: 0, requests: 0, detail: 0 };
  const listeners = new Set<() => void>();
  const now = options.now ?? Date.now, key = options.key ?? (() => crypto.randomUUID());
  const allowed = () => alive && !!api && (authority.canView ?? (authority.canRequest || authority.canReview));
  const update = (patch: Partial<ReviewState>) => { if (alive) { state = { ...state, ...patch }; listeners.forEach(f => f()); } };
  const current = (l: number, s: number) => alive && l === lifetime && s === scope;
  function reject(error: unknown, field: "directoryError" | "targetsError" | "requestsError" | "detailError" | "mutationError") {
    if ([401, 403].includes(failureStatus(error))) {
      ++scope;
      update({ enterprises: null, targets: null, requests: null, detail: null, enterprise: null, receipt: "", accessRejected: true,
        directoryLoading: false, targetsLoading: false, requestsLoading: false, detailLoading: false, saving: null });
    }
    update({ [field]: failureMessage(error), receipt: "" });
  }
  async function directory(p = state.directoryPage) {
    if (!allowed() || state.saving) return;
    const l = lifetime, s = scope, n = ++sequence.directory;
    update({ directoryLoading: true, directoryError: "", enterprises: null, directoryPage: p });
    try {
      const value = page(await api!.enterprises(p), p, parseEnterprise);
      if (current(l, s) && n === sequence.directory) update({ enterprises: value, accessRejected: false });
    } catch (e) { if (current(l, s) && n === sequence.directory) reject(e, "directoryError"); }
    finally { if (current(l, s) && n === sequence.directory) update({ directoryLoading: false }); }
  }
  async function targets(p = state.targetsPage) {
    if (!allowed() || !authority.canRequest || !state.enterprise || state.accessRejected) return;
    const e = state.enterprise, l = lifetime, s = scope, n = ++sequence.targets;
    update({ targetsLoading: true, targetsError: "", targets: null, targetsPage: p });
    try {
      const value = page(await api!.targets(e.enterpriseId, p), p, target);
      if (value.items.some(t => t.sysUserId === authority.sysUserId)) throw new Error("Invalid target directory");
      if (current(l, s) && n === sequence.targets) update({ targets: value });
    } catch (error) { if (current(l, s) && n === sequence.targets) reject(error, "targetsError"); }
    finally { if (current(l, s) && n === sequence.targets) update({ targetsLoading: false }); }
  }
  async function requests(p = state.requestsPage) {
    if (!allowed() || !state.enterprise || state.accessRejected) return;
    const e = state.enterprise, l = lifetime, s = scope, n = ++sequence.requests;
    update({ requestsLoading: true, requestsError: "", requests: null, requestsPage: p, createLatestReady: false });
    try {
      const value = page(await api!.requests(e.enterpriseId, p), p, v => accessRequest(v, e.enterpriseId));
      if (value.items.some(r => r.workspaceId !== e.workspaceId)) throw new Error("Wrong workspace");
      if (current(l, s) && n === sequence.requests) update({ requests: value, createLatestReady: true });
    } catch (error) { if (current(l, s) && n === sequence.requests) reject(error, "requestsError"); }
    finally { if (current(l, s) && n === sequence.requests) update({ requestsLoading: false }); }
  }
  async function detail(requestId = state.detailId) {
    if (!allowed() || !state.enterprise || !requestId || state.saving || state.accessRejected) return;
    const e = state.enterprise, l = lifetime, s = scope, n = ++sequence.detail;
    const same = requestId === state.detailId;
    if (!same) { decisionAttempt = null; decisionBase = null; }
    update({ detailLoading: true, detailError: "", detailId: requestId, detail: null, receipt: "",
      ...(!same ? { decisionReason: "", expectedRevision: null, conflict: false, latestReady: false, decisionAttempted: false } : {}) });
    try {
      const value = accessRequest(await api!.detail(e.enterpriseId, requestId), e.enterpriseId, requestId);
      if (value.workspaceId !== e.workspaceId) throw new Error("Wrong workspace");
      if (!current(l, s) || n !== sequence.detail) return;
      const changed = !!decisionBase && JSON.stringify(decisionBase) !== JSON.stringify(value);
      if (!decisionBase) decisionBase = value;
      update({ detail: value, expectedRevision: state.expectedRevision ?? value.revision,
        conflict: state.conflict || changed, latestReady: true });
    } catch (error) { if (current(l, s) && n === sequence.detail) { update({ latestReady: false }); reject(error, "detailError"); } }
    finally { if (current(l, s) && n === sequence.detail) update({ detailLoading: false }); }
  }
  async function choose(value: Enterprise) {
    if (!allowed() || state.saving || state.accessRejected) return;
    const e = parseEnterprise(value);
    if (!state.enterprises?.items.some(v => v.enterpriseId === e.enterpriseId && v.workspaceId === e.workspaceId)) return;
    if (state.enterprise?.enterpriseId !== e.enterpriseId) {
      ++scope; createAttempt = null; decisionAttempt = null; decisionBase = null;
      update({ ...empty(), enterprises: state.enterprises, enterprise: e });
    }
    await Promise.all([targets(), requests()]);
  }
  async function create() {
    if (!allowed() || !authority.canRequest || !state.enterprise || !state.selectedTarget || state.saving || state.accessRejected || state.createConflict
      || state.targetsLoading || state.targetsError || !state.targets?.items.some(t => t.sysUserId === state.selectedTarget?.sysUserId)) return;
    const e = state.enterprise, t = state.selectedTarget, l = lifetime, s = scope;
    if (t.sysUserId === authority.sysUserId) return;
    try { createAttempt ??= createBody({ enterpriseId: e.enterpriseId, targetSysUserId: t.sysUserId, reason: state.requestReason, idempotencyKey: key() }); }
    catch { update({ mutationError: failureMessage({ status: 400 }) }); return; }
    const input = createAttempt;
    update({ saving: "create", createAttempted: true, mutationError: "", receipt: "" });
    try {
      const result = accessRequest(await api!.create({ ...input }), e.enterpriseId);
      if (!current(l, s)) return;
      if (result.workspaceId !== e.workspaceId || result.target.sysUserId !== input.targetSysUserId
        || result.applicant.sysUserId !== authority.sysUserId || result.reason !== input.reason) throw new Error("Unmatched create receipt");
      createAttempt = null;
      update({ requestReason: "", selectedTarget: null, createAttempted: false,
        receipt: `申请已由服务端保存：${result.id}。待复核不代表任何权限；请刷新读取保存结果。` });
      await requests();
    } catch (error) { if (current(l, s)) {
      reject(error, "mutationError");
      if (failureStatus(error) === 409) { update({ createConflict: true, createLatestReady: false }); await requests(); }
    } }
    finally { if (current(l, s)) update({ saving: null }); }
  }
  async function decide() {
    const r = state.detail;
    if (!allowed() || state.saving || state.detailLoading || state.conflict || state.accessRejected || !r || !state.enterprise
      || reviewDenial(r, authority, now())) return;
    const l = lifetime, s = scope, e = state.enterprise;
    try { decisionAttempt ??= decisionBody({ expectedRevision: state.expectedRevision, idempotencyKey: key(), decision: state.decision, reason: state.decisionReason }); }
    catch { update({ mutationError: failureMessage({ status: 400 }) }); return; }
    const input = decisionAttempt;
    update({ saving: "decision", decisionAttempted: true, mutationError: "", receipt: "" });
    try {
      const result = accessRequest(await api!.decide(e.enterpriseId, r.id, { ...input }), e.enterpriseId, r.id);
      if (!current(l, s)) return;
      if (result.workspaceId !== r.workspaceId || result.applicant.sysUserId !== r.applicant.sysUserId
        || result.target.sysUserId !== r.target.sysUserId || result.reason !== r.reason || result.createdAt !== r.createdAt
        || result.expiresAt !== r.expiresAt || result.revision !== input.expectedRevision + 1
        || result.decision?.reviewer.sysUserId !== authority.sysUserId || result.decision.decision !== input.decision
        || result.decision.reason !== input.reason) throw new Error("Unmatched decision receipt");
      decisionAttempt = null; decisionBase = result;
      update({ detail: result, expectedRevision: result.revision, decisionAttempted: false, decisionReason: "",
        receipt: input.decision === "approve" ? "服务端已保存批准结果。仅申请企业访问 read；当前是否仍可访问须重新验证原授权，功能、操作、导出与复核权限仍独立检查。"
          : "服务端已保存退回结果，本次申请未授予企业访问。" });
      await requests();
    } catch (error) {
      if (!current(l, s)) return;
      reject(error, "mutationError");
      if (failureStatus(error) === 409) {
        update({ conflict: true, latestReady: false, saving: null });
        await detail(r.id); // Never adjusts expectedRevision or resubmits a decision.
      }
    } finally { if (current(l, s)) update({ saving: null }); }
  }
  return {
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }, getSnapshot: () => state,
    setApi(value: AccessReviewApi | undefined) { api = value; },
    activate() { alive = true; }, directory, targets, requests, detail, choose, create, decide,
    editRequest(value: string) { if (allowed() && !state.saving && !createAttempt && !state.accessRejected) update({ requestReason: value, receipt: "" }); },
    selectTarget(sysUserId: string) {
      if (!allowed() || state.saving || createAttempt || state.accessRejected) return;
      const value = state.targets?.items.find(t => t.sysUserId === sysUserId);
      if (value && value.sysUserId !== authority.sysUserId) update({ selectedTarget: value, receipt: "" });
    },
    editDecision(value: string, decision = state.decision) {
      if (allowed() && !state.saving && !decisionAttempt && !state.accessRejected) update({ decisionReason: value, decision, receipt: "" });
    },
    newRequestAction() {
      if (!allowed() || state.saving || state.accessRejected || state.createConflict && !state.createLatestReady) return;
      createAttempt = null; update({ createAttempted: false, createConflict: false, mutationError: "", receipt: "" });
    },
    newDecisionAction() {
      if (!allowed() || state.saving || !state.detail || !state.latestReady || state.accessRejected || reviewDenial(state.detail, authority, now())) return;
      decisionAttempt = null; decisionBase = state.detail;
      update({ decisionAttempted: false, expectedRevision: state.detail.revision, conflict: false, mutationError: "", receipt: "" });
    },
    closeDetail() {
      if (state.saving) return;
      ++sequence.detail; decisionAttempt = null; decisionBase = null;
      update({ detail: null, detailId: "", detailLoading: false, detailError: "", decisionReason: "", decisionAttempted: false,
        expectedRevision: null, conflict: false, latestReady: false });
    },
    canSubmitReason(value: string) { try { reason(value); return true; } catch { return false; } },
    dispose() { alive = false; ++lifetime; ++scope; createAttempt = null; decisionAttempt = null; decisionBase = null; state = empty(); listeners.clear(); },
  };
}
export type AdminAccessReviewStore = ReturnType<typeof createAdminAccessReviewStore>;
