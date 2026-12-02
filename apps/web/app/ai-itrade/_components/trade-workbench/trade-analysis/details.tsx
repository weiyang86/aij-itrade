import type { ReportAnalysis } from "../reports-types";
import styles from "../trade-workbench.module.css";

export const analysisKindLabel = { observation: "观察建议", "data-gap": "资料缺口", "logistics-check": "物流核对" };
export function AnalysisReportDetails({ analysis: value }: { analysis: ReportAnalysis }) {
  return <section aria-label="已保存贸易分析来源与人工版本">
    <h3>贸易分析建议 · 待人工核实，不构成合规结论</h3>
    <dl className={styles.facts}>
      <div><dt>分析源版本</dt><dd>{value.sourceRevision}</dd></div>
      <div><dt>人工保存版本</dt><dd>{value.review.revision} · {value.review.confirmedAt}</dd></div>
      <div><dt>原模型摘要建议</dt><dd className={styles.excerpt}>{value.suggestion.summary}</dd></div>
      <div><dt>已保存人工摘要</dt><dd className={styles.excerpt}>{value.review.summary || "未填写"}</dd></div>
    </dl>
    <details className={styles.trace}><summary>已保存分析技术追溯</summary><p>分析 {value.id} · 原 Run / Trace {value.runId} / {value.traceId}</p><p>Prompt 版本 {value.promptVersion} · 确认成员 {value.review.confirmedBy}</p></details>
    {value.suggestion.items.map(item => {
      const review = value.review.items.find(saved => saved.id === item.id);
      return <section key={item.id}>
        <h4>{analysisKindLabel[item.kind]} · 待核实 · {item.title}</h4>
        <p className={styles.excerpt}>原模型建议：{item.detail}</p>
        <blockquote className={styles.excerpt}>{item.quote}</blockquote>
        <p>原文位置 [{item.start}, {item.end}) · 第 {item.occurrence} 处</p>
        <p className={styles.excerpt}>已保存人工内容：{review?.title} · {review?.detail}</p>
      </section>;
    })}
  </section>;
}
