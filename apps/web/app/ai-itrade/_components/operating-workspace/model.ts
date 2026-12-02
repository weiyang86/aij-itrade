import type { BusinessOverviewSnapshotV2, MetricIdV2 } from "../business-overview-extension/types";
import type { OperatingWorkspaceProps } from "./types";

export const recentCategories = [
  { id: "marketing-tasks", label: "营销任务" },
  { id: "trade-documents", label: "贸易文档" },
  { id: "review-reports", label: "已保存报告" },
  { id: "lead-records", label: "线索记录" },
] as const satisfies readonly { id: MetricIdV2; label: string }[];

/** Only use an entry actually returned by the host's authorized navigation. */
export function mainActions(items: OperatingWorkspaceProps["navigationItems"]) {
  const groups = [
    { ids: ["marketing"], label: "营销工作台", description: "创建任务与查看已保存文案" },
    { ids: ["trade"], label: "贸易文档", description: "上传资料与查看处理记录" },
    { ids: ["analysis", "analysis-decision", "business-questions", "business-overview"], label: "AI 分析决策", description: "核对经营概览与预设业务问数" },
  ];
  return groups.flatMap(group => {
    const item = group.ids.map(id => items.find(row => row.id === id)).find(row => row
      && row.href.startsWith("/ai-itrade/") && !/[\s\\]/.test(row.href));
    return item ? [{ ...item, actionLabel: group.label, description: group.description }] : [];
  });
}

/** Explanatory rules over returned counts; these never infer pending work or model advice. */
export function ruleGuidance(overview: BusinessOverviewSnapshotV2) {
  const rules = [
    { id: "marketing-tasks", next: "打开营销记录核对任务与已保存文案。" },
    { id: "trade-documents", next: "打开贸易记录逐份查看识别与分析状态。" },
    { id: "lead-records", next: "打开线索台账人工核实联系与跟进情况。" },
  ] as const;
  return rules.map(rule => {
    const metric = overview.metrics.find(item => item.id === rule.id)!;
    return { id: rule.id, text: metric.status === "ready"
      ? `本范围内${metric.label}为 ${metric.value}。${metric.value === 0 ? "可调整时间范围核对历史记录。" : rule.next}`
      : `${metric.label}暂不可用：${metric.reason ?? "尚无可用统计"}。` };
  });
}
