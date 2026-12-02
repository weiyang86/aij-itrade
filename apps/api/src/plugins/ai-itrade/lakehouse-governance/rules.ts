import { GOVERNANCE_MODE, RULE_IDS, type GovernanceAssessment, type GovernanceCounts, type GovernanceRow, type GovernanceState, type RawSyntheticRow, type RowDiff, type RuleAssessment, type RuleDefinition, type RuleId } from "./types";

// Directed business adaptation of AI-iTrade-Brain.html:3220–3335, baseline 63d35a00.
// Frozen synthetic rules only. No executable client rule or arbitrary expression support.
export const GOVERNANCE_RULES: readonly RuleDefinition[] = [
  { id: "source", code: "DQ-001", version: 1, severity: "critical", name: "引用来源缺失", dimension: "来源完整性", owner: "知识资料管理员",
    consumer: "RAG 知识检索", route: "rag/compliance", path: ["ods_industry_document", "dwd_knowledge_chunk", "dws_trade_compliance", "ads_rag_citations"],
    fields: ["source_ref", "source_ref", "source_ref", "source_ref"], consequence: "资料没有可追溯出处，当前演练将该行排除在可引用知识之外。",
    remediation: "核对原资料与版本，补齐来源引用后复核。", downstream: "可引用的行业资料", fixLabel: "补齐来源并复核", field: "source_ref" },
  { id: "country", code: "DQ-002", version: 1, severity: "warning", name: "线索国家编码未归一", dimension: "字段标准化", owner: "营销运营人员",
    consumer: "AI 数字营销", route: "marketing", path: ["ods_marketing_lead", "dwd_lead_profile", "dws_market_signals", "ads_campaign_insight"],
    fields: ["country", "country_code", "country_code", "country_code"], consequence: "未识别的国家码进入待修区，对应询盘暂无法归入目标市场。",
    remediation: "按已确认的国家映射将三位码转换为两位码。", downstream: "已归类市场的询盘", fixLabel: "归一国家码并复核", field: "country" },
  { id: "event", code: "DQ-003", version: 1, severity: "warning", name: "渠道回调事件重复", dimension: "事件键唯一性", owner: "渠道运维人员",
    consumer: "AI 分析决策", route: "analysis", path: ["ods_channel_event", "dwd_session_event", "dws_trade_operations", "ads_operating_metrics"],
    fields: ["event_id", "event_id", "event_id", "event_id"], consequence: "同一渠道事件重复入账会抬高会话事件量，影响经营汇总口径。",
    remediation: "同一渠道与事件编号保留首条，隔离重放记录并保留原始证据。", downstream: "去重后的渠道事件", fixLabel: "隔离重复行并复核", field: "event_id" },
];
function row(raw: RawSyntheticRow): GovernanceRow { return { ...raw, quarantined: false, raw: { ...raw } }; }
export function initialGovernanceState(): GovernanceState {
  return { schemaVersion: 1, mode: GOVERNANCE_MODE, revision: 0, rows: {
    source: [
      row({ id: "K-016", name: "印尼工业设备许可核对", synthetic: true, source_ref: "", verified: "IND-equipment-1@V1" }),
      row({ id: "K-017", name: "设备采购需求简报", synthetic: true, source_ref: "IND-equipment-2@V1", verified: "IND-equipment-2@V1" }),
      row({ id: "K-018", name: "设备合同交付记录", synthetic: true, source_ref: "IND-equipment-3@V1", verified: "IND-equipment-3@V1" }),
      row({ id: "K-019", name: "汽摩配件出货记录", synthetic: true, source_ref: "IND-automotive-1@V1", verified: "IND-automotive-1@V1" }),
    ], country: [
      row({ id: "L-186", name: "印尼设备询盘", synthetic: true, country: "IDN", verified: "ID" }),
      row({ id: "L-187", name: "越南配件询盘", synthetic: true, country: "VN", verified: "VN" }),
      row({ id: "L-188", name: "泰国样品询盘", synthetic: true, country: "TH", verified: "TH" }),
      row({ id: "L-189", name: "印尼备件询盘", synthetic: true, country: "ID", verified: "ID" }),
    ], event: [
      row({ id: "E-041", name: "WhatsApp", synthetic: true, platform: "WhatsApp", event_id: "WA-826" }),
      row({ id: "E-042", name: "WhatsApp", synthetic: true, platform: "WhatsApp", event_id: "WA-826" }),
      row({ id: "E-043", name: "Telegram", synthetic: true, platform: "Telegram", event_id: "TG-052" }),
      row({ id: "E-044", name: "企业微信", synthetic: true, platform: "企业微信", event_id: "WX-171" }),
    ],
  } };
}

export function assessGovernanceRule(rule: RuleDefinition, rows: readonly GovernanceRow[]): RuleAssessment {
  const seen = new Set<string>(), failed: GovernanceRow[] = [];
  for (const r of rows) {
    if (r.quarantined) continue;
    let invalid: boolean;
    if (rule.id === "source") invalid = !r.source_ref?.trim() || r.source_ref !== r.verified;
    else if (rule.id === "country") invalid = r.country !== r.verified;
    else {
      const key = JSON.stringify([r.platform, r.event_id]);
      invalid = seen.has(key); seen.add(key);
    }
    if (invalid) failed.push(r);
  }
  const isolated = rows.filter(r => r.quarantined).length, tested = rows.length - isolated;
  return { id: rule.id, rule: structuredClone(rule), rows: structuredClone(rows), tested, passed: tested - failed.length, failed: failed.length, isolated,
    failedRowIds: failed.map(r => r.id), proposedRepairs: failed.map(r => ({ rowId: r.id, field: rule.id === "event" ? "quarantined" : rule.field,
      before: rule.id === "event" ? "false" : String(r[rule.field] ?? ""), after: rule.id === "event" ? "隔离重复行" : r.verified! })) };
}
export function assessGovernance(state: GovernanceState): { rules: readonly RuleAssessment[]; assessment: GovernanceAssessment } {
  const rules = GOVERNANCE_RULES.map(r => assessGovernanceRule(r, state.rows[r.id]));
  const totals = rules.reduce((a, r) => ({ tested: a.tested + r.tested, passed: a.passed + r.passed, failed: a.failed + r.failed, isolated: a.isolated + r.isolated }),
    { tested: 0, passed: 0, failed: 0, isolated: 0 });
  const open = rules.filter(r => r.failed > 0);
  return { rules, assessment: { ...totals, score: totals.tested ? Math.round(1000 * totals.passed / totals.tested) / 10 : 0,
    openRules: open.length, high: open.filter(r => r.rule.severity === "critical").length, impact: new Set(open.map(r => r.rule.consumer)).size } };
}
export function governanceCounts(a: GovernanceCounts): GovernanceCounts { return { tested: a.tested, passed: a.passed, failed: a.failed, isolated: a.isolated }; }
/** Pure canonical repair. Caller enforces CAS/idempotency and rejects a rule with no failures. */
export function repairGovernance(state: GovernanceState, ruleId: RuleId): { state: GovernanceState; rowsChanged: readonly RowDiff[] } {
  const rule = GOVERNANCE_RULES.find(r => r.id === ruleId)!;
  const failed = new Set(assessGovernanceRule(rule, state.rows[ruleId]).failedRowIds), rowsChanged: RowDiff[] = [];
  const rows = state.rows[ruleId].map(r => {
    if (!failed.has(r.id)) return structuredClone(r);
    const field = ruleId === "event" ? "quarantined" : ruleId === "source" ? "source_ref" : "country";
    const after = ruleId === "event" ? true : r.verified!;
    rowsChanged.push({ ruleId, rowId: r.id, field, before: r[field]!, after, raw: structuredClone(r.raw), synthetic: true });
    return { ...structuredClone(r), [field]: after };
  });
  return { state: { ...state, rows: { ...structuredClone(state.rows), [ruleId]: rows } }, rowsChanged };
}

/** Persisted JSON must remain exactly one of the 8 canonical exercise states.
 * Reject extra/changed raw rows and partial repairs instead of accepting a shadow business dataset.
 */
export function isCanonicalGovernanceState(value: unknown, maxRevision: number): value is GovernanceState {
  if (!value || typeof value !== "object") return false;
  const state = value as GovernanceState;
  if (state.schemaVersion !== 1 || state.mode !== GOVERNANCE_MODE || !Number.isSafeInteger(state.revision) || state.revision < 0 || state.revision > maxRevision) return false;
  for (let mask = 0; mask < 8; mask++) {
    let candidate = initialGovernanceState();
    for (let i = 0; i < RULE_IDS.length; i++) if (mask & (1 << i)) candidate = repairGovernance(candidate, RULE_IDS[i]).state;
    if (stableJson(state) === stableJson({ ...candidate, revision: state.revision }) && (mask === 0 || state.revision >= bitCount(mask))) return true;
  }
  return false;
}
const bitCount = (value: number) => value.toString(2).replaceAll("0", "").length;
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ":" + stableJson(v)).join(",") + "}";
  return JSON.stringify(value) ?? "undefined";
}
