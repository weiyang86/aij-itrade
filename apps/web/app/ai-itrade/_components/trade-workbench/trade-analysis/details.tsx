"use client";
import type { ReportAnalysis } from "../reports-types";

import { useBusinessText } from "../../business-locale/context";
import { messages } from "./messages";
import styles from "../trade-workbench.module.css";

export const analysisKindLabel = { observation: "重要事实", "data-gap": "待确认问题", "logistics-check": "物流核对", "business-background": "交易背景", "business-value": "商业价值" };
export function AnalysisReportDetails({ analysis: value }: { analysis: ReportAnalysis }) {
  const t = useBusinessText(messages);
  const business = value.suggestion.items.filter(item => item.kind === "business-background" || item.kind === "business-value");
  const risks = value.suggestion.items.filter(item => item.kind !== "business-background" && item.kind !== "business-value");
  return <section aria-label={t("已保存贸易分析来源与人工版本")}>
    <h3>{t("文档摘要")}</h3><p className={styles.excerpt}>{value.review.summary || t("未填写")}</p>
    <details className={styles.trace}><summary>{t("已保存分析技术追溯")}</summary><p>{t("分析源版本 {value1} · 用户保存版本 {value2} · {value3}", { value1: value.sourceRevision, value2: value.review.revision, value3: value.review.confirmedAt })}</p>
      <p>{t("分析 {value1} · 原 Run / Trace {value2} / {value3}", { value1: value.id, value2: value.runId, value3: value.traceId })}</p><p>{t("Prompt 版本 {value1} · 确认成员 {value2}", { value1: value.promptVersion, value2: value.review.confirmedBy })}</p>
      <p>{t("原模型摘要建议：{value1}", { value1: value.suggestion.summary })}</p></details>
    {([{ title: "交易背景与商业价值", items: business }, { title: t("合规与物流核对"), items: risks }]).map(group => group.items.length > 0 && <section key={group.title}>
      <h3>{t(group.title)}</h3>{group.items.map(item => {
        const review = value.review.items.find(saved => saved.id === item.id);
        return <section key={item.id}>
          <h4>{t("{value1} · 待核实 · {value2}", { value1: t(analysisKindLabel[item.kind]), value2: review?.title ?? "" })}</h4>
          <p className={styles.excerpt}>{review?.detail}</p>
          <details className={styles.trace}><summary>{t("原文依据")}</summary><blockquote className={styles.excerpt}>{item.quote}</blockquote>
          <small>{t("原文位置 [{value1}, {value2}) · 第 {value3} 处", { value1: item.start, value2: item.end, value3: item.occurrence })}</small></details>
          {(review?.title !== item.title || review?.detail !== item.detail) && <details className={styles.trace}><summary>{t("原模型建议与保存差异")}</summary><p>{item.title}：{item.detail}</p></details>}
        </section>;
      })}</section>)}
    <h3>{t("后续行动")}</h3><ol>{value.review.items.filter(item => item.kind === "data-gap" || item.kind === "logistics-check").map(item => <li key={item.id}>{t("{value1}。需核实的信息与建议动作见上方对应条目。", { value1: item.title })}</li>)}</ol>
  </section>;
}
