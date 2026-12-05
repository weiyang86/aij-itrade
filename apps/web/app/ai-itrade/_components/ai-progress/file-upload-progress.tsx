"use client";
import styles from "./ai-progress.module.css";
export function FileUploadProgress({ progress }: { progress: { loaded: number; total: number | null } | null }) {
  const total = progress?.total, loaded = progress?.loaded ?? 0;
  const percent = total && total > 0 && Number.isFinite(total) && Number.isFinite(loaded) ? Math.min(100, Math.max(0, Math.floor(loaded / total * 100))) : loaded === 0 ? 0 : undefined;
  const label = percent === 100 ? "文件已发送 · 100%，正在确认保存…" : percent === undefined ? "正在上传文件，等待可计算的总字节数…" : `正在上传文件 · ${percent}%`;
  return <section className={styles.root} aria-label="文件上传进度" aria-live="polite"><strong>{label}</strong>
    <progress aria-label="已上传字节进度" max={100} value={percent} style={{ width: "100%" }} />
    <small>上传与文字提取分别进行，确认保存完成后才能继续。</small></section>;
}
