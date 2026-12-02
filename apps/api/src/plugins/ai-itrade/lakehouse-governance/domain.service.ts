import { createHash, randomUUID } from "node:crypto";
import type { BusinessScope } from "../business-access/types";
import { leadCsv } from "../leads/leads-csv";
import { GovernanceError } from "./errors";
import { REQUEST_KEY } from "./lakehouse-governance.dto";
import { assessGovernance, governanceCounts, initialGovernanceState, isCanonicalGovernanceState, repairGovernance, stableJson } from "./rules";
import { GOVERNANCE_MAX_RUNS, type GovernanceRepository } from "./store";
import { GOVERNANCE_MODE, GOVERNANCE_SCOPE_STATEMENT, type GovernanceExport, type GovernanceMutation, type GovernancePage, type GovernanceResult, type GovernanceRun, type GovernanceRunRecord, type GovernanceState, type GovernanceView, type RuleId } from "./types";

export function governanceRunWire(r: GovernanceRunRecord): GovernanceRun {
  return { id: r.id, synthetic: true, operation: r.operation, ruleId: r.ruleId, ruleVersion: 1,
    revisionBefore: r.revisionBefore, revisionAfter: r.revisionAfter, before: governanceCounts(r.before), after: governanceCounts(r.after),
    rowsChanged: structuredClone(r.rowsChanged), actorMemberId: r.actorMemberId, createdAt: r.createdAt };
}
/** Real production serializer used by HTTP and the exported producer fixture. */
export function governanceViewWire(enterpriseId: string, state: GovernanceState, history: GovernancePage<GovernanceRunRecord>): GovernanceView {
  return { schemaVersion: 1, mode: GOVERNANCE_MODE, scope: "own", scopeStatement: GOVERNANCE_SCOPE_STATEMENT,
    enterpriseId, revision: state.revision, ...assessGovernance(state), history: { ...history, items: history.items.map(governanceRunWire) } };
}
/** No auth/DB owner: callers supply the ORIGINAL Gate's scope and transaction only. */
export class GovernanceDomainService {
  constructor(private readonly repository: GovernanceRepository) {}
  private async state(c: BusinessScope): Promise<GovernanceState> {
    const state = await this.repository.read(c);
    if (state === null) return initialGovernanceState();
    if (!isCanonicalGovernanceState(state, GOVERNANCE_MAX_RUNS)) throw new GovernanceError(503, "Governance state unavailable");
    return state;
  }
  private async history(c: BusinessScope, state: GovernanceState, page: number, pageSize: number) {
    const history = await this.repository.history(c, page, pageSize);
    if (!Number.isSafeInteger(history.total) || history.total < 0) throw new GovernanceError(503, "Governance history unavailable");
    if (history.total > GOVERNANCE_MAX_RUNS) throw new GovernanceError(422, "Governance history exceeds 500 rows");
    const expected = Math.max(0, Math.min(pageSize, history.total - (page - 1) * pageSize));
    if (history.total !== state.revision || history.page !== page || history.pageSize !== pageSize || history.items.length !== expected ||
      history.items.some((r, index) => !this.validRun(c, r) || r.revisionAfter !== history.total - (page - 1) * pageSize - index)) throw new GovernanceError(503, "Governance history unavailable");
    return history;
  }
  private validRun(c: BusinessScope, r: GovernanceRunRecord): boolean {
    const countsValid = (a: GovernanceRun["before"]) => a && [a.tested, a.passed, a.failed, a.isolated].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 12) &&
      a.tested + a.isolated === 12 && a.passed + a.failed === a.tested && a.isolated <= 1;
    if (!r || !countsValid(r.before) || !countsValid(r.after) || !Array.isArray(r.rowsChanged)) return false;
    const outcomeValid = r.operation === "check" ? stableJson(r.before) === stableJson(r.after) :
      r.ruleId !== null && ["source", "country", "event"].includes(r.ruleId) &&
      stableJson(r.rowsChanged) === stableJson(repairGovernance(initialGovernanceState(), r.ruleId).rowsChanged) &&
      r.after.failed === r.before.failed - 1 && r.after.passed === r.before.passed + (r.ruleId === "event" ? 0 : 1) &&
      r.after.tested === r.before.tested - (r.ruleId === "event" ? 1 : 0) && r.after.isolated === r.before.isolated + (r.ruleId === "event" ? 1 : 0);
    return outcomeValid && r.synthetic === true && r.actorMemberId === c.memberId && /^[a-f0-9]{64}$(?![\s\S])/.test(r.inputDigest) && REQUEST_KEY.test(r.requestKey) &&
      typeof r.id === "string" && /^[a-f0-9-]{36}$(?![\s\S])/.test(r.id) && typeof r.createdAt === "string" && Number.isFinite(Date.parse(r.createdAt)) &&
      Number.isSafeInteger(r.revisionBefore) && r.revisionBefore >= 0 && r.revisionBefore < GOVERNANCE_MAX_RUNS && r.revisionAfter === r.revisionBefore + 1 &&
      r.ruleVersion === 1 && ((r.operation === "check" && r.ruleId === null && r.rowsChanged.length === 0) ||
        (r.operation === "repair" && ["source", "country", "event"].includes(r.ruleId ?? "") && r.rowsChanged.length === 1));
  }
  async view(c: BusinessScope, page = 1, pageSize = 20): Promise<GovernanceView> {
    // A transaction-scoped advisory lock is read-only and keeps state/history coherent.
    await this.repository.lock(c);
    const state = await this.state(c);
    return governanceViewWire(c.enterpriseId, state, await this.history(c, state, page, pageSize));
  }
  async mutate(c: BusinessScope, d: GovernanceMutation, operation: "check" | "repair", ruleId: RuleId | null): Promise<GovernanceResult> {
    if (d.enterpriseId !== c.enterpriseId || (operation === "check" ? ruleId !== null : ruleId === null)) throw new GovernanceError(503, "Governance scope unavailable");
    await this.repository.lock(c);
    const state = await this.state(c);
    const inputDigest = createHash("sha256").update(JSON.stringify([GOVERNANCE_MODE, d.enterpriseId, operation, ruleId, d.expectedRevision])).digest("hex");
    const prior = await this.repository.findRun(c, d.requestKey);
    if (prior) {
      if (prior.inputDigest !== inputDigest) throw new GovernanceError(409, "Governance request key input changed");
      if (!this.validRun(c, prior) || prior.operation !== operation || prior.ruleId !== ruleId || prior.revisionAfter > state.revision) throw new GovernanceError(503, "Governance replay unavailable");
      return { ...governanceViewWire(c.enterpriseId, state, await this.history(c, state, 1, 20)), run: governanceRunWire(prior), idempotentReplay: true };
    }
    if (d.expectedRevision !== state.revision) throw new GovernanceError(409, "Governance revision changed");
    if (state.revision >= GOVERNANCE_MAX_RUNS) throw new GovernanceError(409, "Governance history limit reached");
    const before = governanceCounts(assessGovernance(state).assessment);
    const repair = operation === "repair" ? repairGovernance(state, ruleId!) : { state, rowsChanged: [] };
    if (operation === "repair" && repair.rowsChanged.length === 0) throw new GovernanceError(409, "Governance rule already repaired");
    const next = { ...repair.state, revision: state.revision + 1 };
    const run: GovernanceRunRecord = { id: randomUUID(), synthetic: true, operation, ruleId, ruleVersion: 1, requestKey: d.requestKey, inputDigest,
      revisionBefore: state.revision, revisionAfter: next.revision, before, after: governanceCounts(assessGovernance(next).assessment),
      rowsChanged: repair.rowsChanged, actorMemberId: c.memberId, createdAt: new Date().toISOString() };
    // No catch here: state, immutable run and original AuditLog MUST roll back together.
    await this.repository.write(c, next);
    await this.repository.appendRun(c, run);
    await this.repository.audit(c, { event: operation, runId: run.id, ...(ruleId ? { ruleId } : {}), revision: next.revision });
    return { ...governanceViewWire(c.enterpriseId, next, await this.history(c, next, 1, 20)), run: governanceRunWire(run), idempotentReplay: false };
  }
  async export(c: BusinessScope): Promise<GovernanceExport> {
    await this.repository.lock(c);
    const state = await this.state(c), history = await this.history(c, state, 1, GOVERNANCE_MAX_RUNS);
    if (history.items.length !== history.total) throw new GovernanceError(422, "Governance export exceeds 500 rows");
    const csv = leadCsv([
      ["模式", "范围", "企业", "审计关联运行编号", "操作", "规则", "操作成员", "时间", "变更前版本", "变更后版本", "检查前通过", "检查前参检", "检查后通过", "检查后参检", "检查后失败", "隔离行", "行级变更", "统计说明"],
      ...history.items.map(r => [GOVERNANCE_MODE, "own", c.enterpriseId, r.id, r.operation, r.ruleId ?? "all", r.actorMemberId, r.createdAt,
        r.revisionBefore, r.revisionAfter, r.before.passed, r.before.tested, r.after.passed, r.after.tested, r.after.failed, r.after.isolated, JSON.stringify(r.rowsChanged), GOVERNANCE_SCOPE_STATEMENT]),
    ]);
    await this.repository.audit(c, { event: "export", revision: state.revision, total: history.total });
    return { filename: "AI-iTrade-本人合成治理记录.csv", contentType: "text/csv;charset=utf-8", csv, total: history.total, enterpriseId: c.enterpriseId };
  }
}
