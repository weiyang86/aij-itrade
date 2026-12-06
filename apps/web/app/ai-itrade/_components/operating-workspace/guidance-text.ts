import { metricLabelsV2, type BusinessOverviewSnapshotV2 } from "../business-overview-extension/types";
import { metricReason } from "../business-overview/metric-text";
import type { InterfaceText } from "../business-overview/ui-text";

const nextChecks: Readonly<Record<string, string>> = {
  "marketing-tasks": "打开营销记录核对任务与已保存文案。",
  "trade-documents": "打开贸易记录逐份查看识别与分析状态。",
  "lead-records": "打开线索台账人工核实联系与跟进情况。",
};
/** Only fixed UI rules over counts; model advice and arbitrary server labels never enter the dictionary. */
export function guidanceText(t: InterfaceText, overview: BusinessOverviewSnapshotV2, rule: { id: string; text: string }): string {
  const template = "本范围内{label}为 {count}。{next}";
  if (t(template) === template) return rule.text;
  const metric = overview.metrics.find(item => item.id === rule.id);
  if (!metric || !Object.hasOwn(nextChecks, rule.id)) return rule.text;
  const label = t(metricLabelsV2[metric.id]);
  if (metric.status !== "ready") return t("{label}暂不可用：{reason}。", { label, reason: metricReason(t, metric.reason) ?? t("尚无可用统计") });
  return t(template, { label, count: metric.value ?? 0, next: t(metric.value === 0 ? "可调整时间范围核对历史记录。" : nextChecks[rule.id]) });
}
