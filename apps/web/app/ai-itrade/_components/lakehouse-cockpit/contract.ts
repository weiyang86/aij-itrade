/** Frozen wire contract for the prototype's own synthetic exercise; never business data. */
export const GOVERNANCE_MODE = "synthetic-governance/v1" as const;
export const GOVERNANCE_SCOPE_STATEMENT = "数字仅统计当前项目、企业、工作区内本人持久化的 12 行合成治理演练；首次读取为冻结初始样例，不代表企业全量业务、真实知识、线索或渠道事件。";
export const RULE_IDS = ["source", "country", "event"] as const;
export type RuleId = typeof RULE_IDS[number];
export type RawSyntheticRow = Readonly<{
  id: string; name: string; synthetic: true;
  source_ref?: string; country?: string; platform?: string; event_id?: string; verified?: string;
}>;
export type GovernanceRow = Readonly<RawSyntheticRow & { quarantined: boolean; raw: RawSyntheticRow }>;
export type RuleDefinition = Readonly<{
  id: RuleId; code: "DQ-001" | "DQ-002" | "DQ-003"; version: 1;
  severity: "critical" | "warning"; name: string; dimension: string; owner: string;
  consumer: string; route: string; path: readonly string[]; fields: readonly string[];
  consequence: string; remediation: string; downstream: string; fixLabel: string;
  field: "source_ref" | "country" | "event_id";
}>;
export type GovernanceCounts = Readonly<{ tested: number; passed: number; failed: number; isolated: number }>;
export type GovernanceAssessment = GovernanceCounts & Readonly<{
  score: number; openRules: number; high: number; impact: number;
}>;
export type RuleAssessment = GovernanceCounts & Readonly<{
  id: RuleId; rule: RuleDefinition; rows: readonly GovernanceRow[];
  failedRowIds: readonly string[];
  proposedRepairs: readonly { rowId: string; field: string; before: string; after: string }[];
}>;
export type GovernanceState = Readonly<{
  schemaVersion: 1; mode: typeof GOVERNANCE_MODE; revision: number;
  rows: Readonly<Record<RuleId, readonly GovernanceRow[]>>;
}>;
export type RowDiff = Readonly<{
  ruleId: RuleId; rowId: string; field: "source_ref" | "country" | "quarantined";
  before: string | boolean; after: string | boolean; raw: RawSyntheticRow; synthetic: true;
}>;
export type GovernanceRun = Readonly<{
  id: string; synthetic: true; operation: "check" | "repair"; ruleId: RuleId | null; ruleVersion: 1;
  revisionBefore: number; revisionAfter: number; before: GovernanceCounts; after: GovernanceCounts;
  rowsChanged: readonly RowDiff[]; actorMemberId: string; createdAt: string;
}>;
export type GovernanceRunRecord = GovernanceRun & Readonly<{ requestKey: string; inputDigest: string }>;
export type GovernancePage<T> = Readonly<{ items: readonly T[]; page: number; pageSize: number; total: number }>;
export type GovernanceView = Readonly<{
  schemaVersion: 1; mode: typeof GOVERNANCE_MODE; scope: "own"; scopeStatement: string;
  enterpriseId: string; revision: number; rules: readonly RuleAssessment[];
  assessment: GovernanceAssessment; history: GovernancePage<GovernanceRun>;
}>;
export type GovernanceResult = GovernanceView & Readonly<{ run: GovernanceRun; idempotentReplay: boolean }>;
export type GovernanceMutation = Readonly<{ enterpriseId: string; expectedRevision: number; requestKey: string }>;
export type GovernanceExport = Readonly<{
  filename: string; contentType: "text/csv;charset=utf-8"; csv: string; total: number; enterpriseId: string;
}>;
