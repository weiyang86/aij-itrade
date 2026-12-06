"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import styles from "./ai-progress.module.css";

type UploadPhase = "ready" | "preparing" | "uploading" | "uploaded" | "failed" | "cancelled";
type Props = {
  progress: { loaded: number; total: number | null } | null;
  phase?: UploadPhase;
  fileName?: string;
  fileSize?: number;
  /** Confirmed file association / extraction state supplied by the existing owner. */
  stage?: string;
  detail?: string;
};

export function FileUploadProgress({ progress, phase = progress ? "uploading" : "preparing", fileName, fileSize, stage, detail }: Props) {
  const t = useBusinessText(messages);
  const bytes = (value: number) => t("{count} 字节", { count: value.toLocaleString("zh-CN") });
  const loaded = progress && Number.isFinite(progress.loaded) && progress.loaded >= 0 ? progress.loaded : null;
  const total = progress?.total && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : null;
  const measured = loaded !== null && total !== null;
  const percent = measured ? Math.min(100, Math.floor(loaded / total * 100)) : phase === "ready" || phase === "preparing" ? 0 : undefined;
  const confirmed = phase === "uploaded", stopped = phase === "failed" || phase === "cancelled";
  const label = stage ?? ({ ready: "准备上传 · 请选择文件", preparing: "准备上传 · 正在发起请求…",
    uploading: percent === 100 ? "文件已发送 · 100%，等待服务器确认…" : "正在上传原文件…",
    uploaded: "上传已确认 · 待关联当前企业", failed: "上传失败 · 尚未确认成功", cancelled: "上传已取消 · 尚未确认成功" })[phase];
  const explanation = detail ?? (confirmed ? "文件已上传但未关联。请明确保存；PDF 原文提取需另行操作。"
    : stopped ? "未创建贸易资料关联。请重新选择文件重试；最后发送字节不代表保存成功。"
    : phase === "ready" ? "选定文件后显示真实发送进度；上传、关联保存和文字提取分别进行。"
    : percent === 100 ? "发送完成不代表上传成功，请等待服务器响应；尚未关联或提取原文。"
    : "按浏览器报告的发送字节计算；上传后仍需确认关联，文件不会自动解析。");
  const byteLabel = loaded !== null ? t("{sent} / {total} · 发送字节", { sent: bytes(loaded), total: total === null ? t("总字节数未知，暂不可计算百分比") : bytes(total) })
    : phase === "ready" ? t("尚未发送文件") : t("尚无发送字节报告");
  return <section className={styles.uploadRoot} data-phase={phase} aria-label={t("文件上传进度")} aria-live="polite" aria-atomic="true">
    <div className={styles.uploadHeading}><div className={styles.uploadSummary}>
      <strong>{t(label)}</strong><span>{fileName || t("等待选择本地文件")}{fileSize !== undefined && t(" · 文件大小 {value1}", { value1: bytes(fileSize) })}</span>
    </div><span className={styles.uploadPercent} aria-label={confirmed && percent !== 100 ? t("服务器已确认上传") : percent === undefined ? t("上传百分比暂不可计算") : t("发送进度 {value1}%", { value1: percent })}>
      {confirmed && percent !== 100 ? t("已上传") : percent === undefined ? "—" : `${percent}%`}</span></div>
    <progress className={styles.uploadBar} aria-label={confirmed ? t("文件上传已确认") : stopped ? t("最后报告的发送字节进度") : t("已上传字节进度")}
      aria-valuetext={confirmed ? t("服务器已确认上传；关联保存和提取另行操作") : percent === undefined ? t("总字节数未知") : t("{value1}% 发送进度", { value1: percent })}
      max={100} value={confirmed ? 100 : percent} />
    <small className={styles.uploadBytes}>{byteLabel}</small><p className={styles.uploadDetail}>{t(explanation)}</p>
  </section>;
}
