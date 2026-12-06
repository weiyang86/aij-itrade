import type { InterfaceText } from "../business-overview/ui-text";
import type { DecisionId } from "./types";

/** Frozen server-defined report types. This is UI metadata, never a mutation of the saved report. */
const reportTypes = {
  d7: { title: "业务综合分析报告", days: 7 },
  d30: { title: "业务综合分析报告", days: 30 },
  d90: { title: "业务综合分析报告", days: 90 },
} as const;
type SavedTitle = { questionId: string; title: string };
const reportType = (id: string) => Object.hasOwn(reportTypes, id) ? reportTypes[id as DecisionId] : null;

export function fixedDecisionTitle(t: InterfaceText, question: SavedTitle): string {
  const type = reportType(question.questionId);
  return type ? t(type.title) : question.title;
}
export function fixedDecisionHistoryTitle(t: InterfaceText, question: SavedTitle): string {
  const type = reportType(question.questionId);
  return type ? t("最近 {value0} 天报告", { value0: type.days }) : question.title;
}
