import type { GovernanceExport, GovernanceMutation, GovernanceResult, GovernanceView, RuleId } from "./contract";
import type { GovernancePermissions, LakehouseGovernanceApi } from "./types";

export type GovernanceUiState = Readonly<{
  view: GovernanceView | null; loading: boolean; pending: "check" | "repair" | "export" | null;
  error: string; conflict: boolean; loaded: boolean; denied: boolean; selectedCase: RuleId;
  evidence: RuleId | null; evidenceRevision: number | null; evidenceView: GovernanceView | null; confirmed: boolean;
  retry: "check" | RuleId | null;
  operation: GovernanceResult["run"] | null; replay: boolean;
}>;
export function initialUiState(): GovernanceUiState {
  return { view: null, loading: false, pending: null, error: "", conflict: false, loaded: false, denied: false,
    selectedCase: "source", evidence: null, evidenceRevision: null, evidenceView: null, confirmed: false, retry: null, operation: null, replay: false };
}
const statusOf = (error: unknown) => error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
const aborted = (error: unknown) => error && typeof error === "object" && "name" in error && error.name === "AbortError";
function errorText(error: unknown): string {
  const cid = error && typeof error === "object" && "correlationId" in error && typeof error.correlationId === "string" ? ` · CID ${error.correlationId}` : "";
  const code = statusOf(error);
  if (code === 409) return `版本冲突；证据与确认输入已保留。请重读当前版本后重新确认${cid}`;
  if (code === 401 || code === 403) return `会话或权限已变化，请重新登录或核对授权${cid}`;
  if (code === 413) return `导出超过 500 行，请联系管理员核对范围${cid}`;
  return `请求未完成，未确认的操作可使用原请求编号重试${cid}`;
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
/** Fail closed on a missing/other producer. Counts and row evidence are never synthesized here. */
export function assertGovernanceView(value: unknown, enterpriseId: string): asserts value is GovernanceView {
  if (!object(value) || value.schemaVersion !== 1 || value.mode !== "synthetic-governance/v1" || value.scope !== "own" || value.enterpriseId !== enterpriseId
    || typeof value.scopeStatement !== "string" || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0 || !Array.isArray(value.rules) || value.rules.length !== 3
    || !object(value.assessment) || !object(value.history) || !Array.isArray(value.history.items)) throw new Error("Governance contract mismatch");
  const ids = new Set<string>();
  for (const item of value.rules) {
    if (!object(item) || !["source", "country", "event"].includes(String(item.id)) || ids.has(String(item.id)) || !object(item.rule)
      || item.rule.version !== 1 || item.rule.id !== item.id || !Array.isArray(item.rows) || !Array.isArray(item.failedRowIds) || !Array.isArray(item.proposedRepairs)) throw new Error("Governance rule contract mismatch");
    ids.add(String(item.id));
    if (item.rows.some(row => !object(row) || row.synthetic !== true || !object(row.raw) || row.raw.synthetic !== true)) throw new Error("Synthetic row marker missing");
    for (const key of ["tested", "passed", "failed", "isolated"]) if (!Number.isSafeInteger(item[key]) || Number(item[key]) < 0) throw new Error("Governance count mismatch");
  }
  for (const key of ["tested", "passed", "failed", "isolated", "openRules", "high", "impact"]) {
    if (!Number.isSafeInteger(value.assessment[key]) || Number(value.assessment[key]) < 0) throw new Error("Governance assessment mismatch");
  }
  if (typeof value.assessment.score !== "number" || !Number.isFinite(value.assessment.score) || value.assessment.score < 0 || value.assessment.score > 100) throw new Error("Governance score mismatch");
}
export function assertGovernanceExport(value: GovernanceExport, enterpriseId: string) {
  if (value.enterpriseId !== enterpriseId || value.contentType !== "text/csv;charset=utf-8" || typeof value.csv !== "string" || typeof value.filename !== "string"
    || !Number.isSafeInteger(value.total) || value.total < 0 || value.total > 500) throw new Error("Governance export contract mismatch");
}

/** No automatic mutation, polling, storage or download. Repeated uncertain writes retain one key/body. */
export function createGovernanceController(options: {
  api: LakehouseGovernanceApi; enterpriseId: string; permissions: GovernancePermissions;
  onExport?: (response: GovernanceExport) => void; requestKey?: () => string;
}) {
  let state = initialUiState(), generation = 0, active = true, readTurn = 0;
  let mutation: { kind: "check" | "repair"; ruleId?: RuleId; body: GovernanceMutation } | null = null;
  const listeners = new Set<() => void>(), requests = new Set<AbortController>();
  const update = (patch: Partial<GovernanceUiState>) => { if (active) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); } };
  const isCurrent = (turn: number, request: AbortController) => active && generation === turn && !request.signal.aborted;
  const request = () => { const controller = new AbortController(); requests.add(controller); return controller; };
  const mayView = () => active && options.permissions.view && !state.denied;
  const mayWrite = () => mayView() && options.permissions.operate && options.permissions.manage;
  const fail = (error: unknown, turn: number, controller: AbortController) => {
    if (!isCurrent(turn, controller) || aborted(error)) return;
    if ([401, 403].includes(statusOf(error))) {
      requests.forEach(r => r.abort()); generation++; mutation = null;
      update({ ...initialUiState(), denied: true, error: errorText(error) }); return;
    }
    if (statusOf(error) === 409) mutation = null;
    update({ error: errorText(error), conflict: statusOf(error) === 409, retry: mutation ? mutation.ruleId ?? "check" : null });
  };
  const key = () => options.requestKey?.() ?? globalThis.crypto.randomUUID();

  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); },
    start() { active = true; return this.read(); },
    async read(page = state.view?.history.page ?? 1) {
      if (!mayView() || state.pending || !Number.isSafeInteger(page) || page < 1) return;
      const turn = generation, serial = ++readTurn, r = request(); update({ loading: true, error: "" });
      try {
        const view = await options.api.read(options.enterpriseId, page, r.signal);
        if (!isCurrent(turn, r) || serial !== readTurn) return;
        assertGovernanceView(view, options.enterpriseId);
        // A conflict read preserves the old evidence and confirmation until explicit re-confirmation.
        update({ view, loaded: true });
      } catch (error) { if (serial === readTurn) fail(error, turn, r); }
      finally { requests.delete(r); if (isCurrent(turn, r) && serial === readTurn) update({ loading: false }); }
    },
    selectCase(id: RuleId) { if (["source", "country", "event"].includes(id)) update({ selectedCase: id }); },
    openEvidence(id: RuleId) {
      if (!mayView() || !state.view || state.pending) return;
      if (mutation) return;
      update({ evidence: id, evidenceRevision: state.view.revision, evidenceView: state.view, confirmed: false, error: "", conflict: false });
    },
    closeEvidence() { if (!state.pending) update({ evidence: null, evidenceRevision: null, evidenceView: null, confirmed: false }); },
    confirm(confirmed: boolean) { if (!state.pending) update({ confirmed }); },
    useCurrentEvidence() {
      if (!state.view || !state.evidence || state.pending || mutation) return;
      update({ evidenceRevision: state.view.revision, evidenceView: state.view, confirmed: false, conflict: false, error: "" });
    },
    async scan() { if (!mayWrite()) return; await this.mutate("check"); },
    async repair() {
      if (!mayWrite() || !state.evidence || !state.confirmed || state.evidenceRevision !== state.view?.revision || state.conflict) return;
      await this.mutate("repair", state.evidence);
    },
    async retry() { if (mutation && mayWrite()) await this.mutate(mutation.kind, mutation.ruleId, true); },
    async mutate(kind: "check" | "repair", ruleId?: RuleId, retry = false) {
      if (!mayWrite() || !state.view || state.pending || state.loading) return;
      if (kind === "repair" && !(retry && mutation) && (!ruleId || !state.confirmed || state.evidence !== ruleId || state.evidenceRevision !== state.view.revision || state.conflict)) return;
      if (mutation && (mutation.kind !== kind || mutation.ruleId !== ruleId)) {
        update({ error: "上次请求结果尚未确认，请先使用原请求编号重试同一操作" }); return;
      }
      mutation ??= { kind, ruleId, body: { enterpriseId: options.enterpriseId, expectedRevision: state.view.revision, requestKey: key() } };
      const input = mutation, turn = generation, r = request(); readTurn++;
      update({ pending: kind, error: "" });
      try {
        const result = kind === "check" ? await options.api.check(input.body, r.signal) : await options.api.repair(ruleId!, input.body, r.signal);
        if (!isCurrent(turn, r)) return;
        assertGovernanceView(result, options.enterpriseId);
        if (!result.run || result.run.synthetic !== true || typeof result.idempotentReplay !== "boolean" || result.run.operation !== kind
          || result.run.ruleId !== (ruleId ?? null) || result.run.revisionBefore !== input.body.expectedRevision
          || result.run.revisionAfter !== input.body.expectedRevision + 1 || result.revision < result.run.revisionAfter) throw new Error("Governance result mismatch");
        mutation = null;
        update({ view: result, operation: result.run, replay: result.idempotentReplay, confirmed: false, conflict: false, retry: null,
          evidenceRevision: state.evidence ? result.revision : null, evidenceView: state.evidence ? result : null });
      } catch (error) { fail(error, turn, r); }
      finally { requests.delete(r); if (isCurrent(turn, r)) update({ pending: null }); }
    },
    async export() {
      if (!mayView() || !options.permissions.export || !options.permissions.manage || !options.onExport || state.pending || state.loading) return;
      const turn = generation, r = request(); update({ pending: "export", error: "" });
      try {
        const value = await options.api.export(options.enterpriseId, r.signal);
        if (!isCurrent(turn, r)) return;
        assertGovernanceExport(value, options.enterpriseId);
        options.onExport(value); // unchanged receipt, root's original fence owns the sink
      } catch (error) { fail(error, turn, r); }
      finally { requests.delete(r); if (isCurrent(turn, r)) update({ pending: null }); }
    },
    dispose() { active = false; generation++; readTurn++; requests.forEach(r => r.abort()); requests.clear(); listeners.clear(); mutation = null; state = initialUiState(); },
  };
  return controller;
}
export type GovernanceController = ReturnType<typeof createGovernanceController>;
