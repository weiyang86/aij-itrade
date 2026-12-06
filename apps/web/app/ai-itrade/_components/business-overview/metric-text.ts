import type { InterfaceText } from "./ui-text";

/** Frozen UI definitions from the baseline API metrics owners, keyed by stable metric IDs. */
export const metricDefinitions: Readonly<Record<string, string>> = {
  "marketing-tasks": "当前可见 active 营销任务，按任务创建时间落在 [from,to) 内统计。",
  "marketing-results": "可见 active 营销任务下已保存的生成或人工编辑文案版本，按版本创建时间统计。",
  "trade-documents": "当前可见 active 贸易文档，按文档创建时间落在 [from,to) 内统计。",
  "recognized-documents": "识别记录创建于 [from,to)、原 Run 成功且保存建议通过严格原文校验的可见 active 文档去重数；明细选每文档最新合格识别。",
  "review-reports": "可见 active 贸易文档下创建于 [from,to) 的报告快照数，包含实际已安装的全部报告格式版本。",
  "campaign-drafts": "可见 active 营销任务下当前仍为 draft 且创建于 [from,to) 的活动数。",
  "publication-records": "当前可见 active 营销任务下按首次发布时间落在 [from,to) 的发布记录数，包含 published 与 withdrawn；不代表当前有效链接。",
  "lead-records": "当前可见 active 营销任务下按线索创建时间落在 [from,to) 的原始线索记录数，包含手工与落地页来源、全部跟进状态及已撤回发布的线索；沿用原提交去重，不代表唯一客户数或成交数。",
};
export function metricDefinition(t: InterfaceText, metric: { id: string; definition: string }): string {
  const source = metricDefinitions[metric.id];
  // An older or unknown definition remains literal instead of being guessed from its text.
  return source && source === metric.definition ? t(source) : metric.definition;
}
export function metricReason(t: InterfaceText, reason: string | undefined): string | undefined {
  return reason === "DATA_SOURCE_NOT_INSTALLED" ? t("数据来源尚未安装") : reason;
}
