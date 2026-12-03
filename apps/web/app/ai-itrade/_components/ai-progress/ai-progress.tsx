"use client";

import styles from "./ai-progress.module.css";

export type AiProgressPhase = "preparing" | "retrieving" | "queued" | "generating" | "saving" | "complete" | "error";
const labels = { preparing: "正在校验与提交", retrieving: "正在检索有权资料", queued: "已排队，等待处理", generating: "AI 正在处理", saving: "正在保存结果", complete: "处理完成", error: "本次处理未完成" } as const;
/** Indeterminate activity, never a guessed completion percentage. The caller supplies actual owner state. */
export function AiProgress({ phase, detail, onCancel }: { phase: AiProgressPhase; detail?: string; onCancel?: () => void }) {
  const active = phase !== "complete" && phase !== "error";
  return <div className={styles.root} role="status" aria-live="polite" aria-busy={active}>
    <div className={styles.heading}><strong>{labels[phase]}</strong>{active && <span>处理中，请稍候</span>}</div>
    {active && <div className={styles.track} role="progressbar" aria-label={labels[phase]}><span /></div>}
    <p>{detail ?? (phase === "queued" ? "请求已保存，可刷新同一请求查看进展，请勿重复生成。" : phase === "complete" ? "结果已返回，请核对内容与来源。" : "请稍候，阶段将按实际请求状态更新。")}</p>
    {active && onCancel && <button type="button" onClick={onCancel}>取消本页等待</button>}
  </div>;
}
