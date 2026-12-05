"use client";

import styles from "./ai-progress.module.css";

export type AiProgressPhase = "preparing" | "retrieving" | "queued" | "generating" | "saving" | "complete" | "error";
const labels = { preparing: "正在校验与提交", retrieving: "正在检索有权资料", queued: "已排队，等待处理", generating: "AI 正在处理", saving: "正在保存结果", complete: "处理完成", error: "本次处理未完成" } as const;
export function modelCompletedStages(status: string | null | undefined, hasResult: boolean): 0 | 1 | 2 | 3 {
  return status === "succeeded" ? hasResult ? 3 : 2 : status ? 1 : 0;
}
export function AiProgress({ phase, detail, onCancel, completedStages }: { phase: AiProgressPhase; detail?: string; onCancel?: () => void; completedStages?: 0 | 1 | 2 | 3 }) {
  const active = phase !== "complete" && phase !== "error";
  if (phase === "error") return <div className={`${styles.root} ${styles.error}`} role="status" aria-live="polite" aria-busy={false}>
    <div className={styles.heading}><strong>{labels.error}</strong></div>
    <p>{detail ?? "本次处理已结束，请查看原因和下方可用操作。"}</p>
  </div>;
  return <div className={styles.root} role="status" aria-live="polite" aria-busy={active}>
    <div className={styles.heading}><strong>{labels[phase]}</strong>{active && <span>处理中，请稍候</span>}</div>
    {completedStages !== undefined ? <><progress max={3} value={completedStages} aria-label="已完成处理阶段" style={{ width: "100%" }} />
      <small>阶段进度 {Math.floor(completedStages / 3 * 100)}% · {completedStages}/3（请求已接收、结果已返回、结果已校验保存）。不是模型生成百分比。</small></>
      : active && <div className={styles.track} role="progressbar" aria-label={labels[phase]}><span /></div>}
    <p>{detail ?? (phase === "queued" ? "请求已保存，可刷新同一请求查看进展，请勿重复生成。" : phase === "complete" ? "结果已返回，请核对内容与来源。" : "请稍候，阶段将按实际请求状态更新。")}</p>
    {active && onCancel && <button type="button" onClick={onCancel}>取消本页等待</button>}
  </div>;
}
