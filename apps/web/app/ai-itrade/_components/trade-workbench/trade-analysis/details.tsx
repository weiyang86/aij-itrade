import type { ReportAnalysis } from "../reports-types";
import styles from "../trade-workbench.module.css";

export const analysisKindLabel = { observation: "重要事实", "data-gap": "待确认问题", "logistics-check": "物流核对", "business-background": "交易背景", "business-value": "商业价值" };
export function AnalysisReportDetails({ analysis: value }: { analysis: ReportAnalysis }) {
  const business = value.suggestion.items.filter(item => item.kind === "business-background" || item.kind === "business-value");
  const risks = value.suggestion.items.filter(item => item.kind !== "business-background" && item.kind !== "business-value");
  return <section aria-label="已保存贸易分析来源与人工版本">
    <h3>文档摘要</h3><p className={styles.excerpt}>{value.review.summary || "未填写"}</p>
    <details className={styles.trace}><summary>已保存分析技术追溯</summary><p>分析源版本 {value.sourceRevision} · 用户保存版本 {value.review.revision} · {value.review.confirmedAt}</p>
      <p>分析 {value.id} · 原 Run / Trace {value.runId} / {value.traceId}</p><p>Prompt 版本 {value.promptVersion} · 确认成员 {value.review.confirmedBy}</p>
      <p>原模型摘要建议：{value.suggestion.summary}</p></details>
    {([{ title: "交易背景与商业价值", items: business }, { title: "合规与物流核对", items: risks }]).map(group => group.items.length > 0 && <section key={group.title}>
      <h3>{group.title}</h3>{group.items.map(item => {
        const review = value.review.items.find(saved => saved.id === item.id);
        return <section key={item.id}>
          <h4>{analysisKindLabel[item.kind]} · 待核实 · {review?.title}</h4>
          <p className={styles.excerpt}>{review?.detail}</p>
          <details className={styles.trace}><summary>原文依据</summary><blockquote className={styles.excerpt}>{item.quote}</blockquote>
          <small>原文位置 [{item.start}, {item.end}) · 第 {item.occurrence} 处</small></details>
          {(review?.title !== item.title || review?.detail !== item.detail) && <details className={styles.trace}><summary>原模型建议与保存差异</summary><p>{item.title}：{item.detail}</p></details>}
        </section>;
      })}</section>)}
    <h3>后续行动</h3><ol>{value.review.items.filter(item => item.kind === "data-gap" || item.kind === "logistics-check").map(item => <li key={item.id}>{item.title}。需核实的信息与建议动作见上方对应条目。</li>)}</ol>
  </section>;
}
