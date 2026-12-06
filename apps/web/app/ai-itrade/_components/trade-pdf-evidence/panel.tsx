"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createEvidenceController, type EvidenceController, type EvidenceState } from "./state";
import type { TradePdfEvidenceProps } from "./types";
import styles from "../trade-workbench/trade-workbench.module.css";

export function TradePdfEvidenceView({ state, controller, canExport }: { state: EvidenceState; controller: EvidenceController; canExport: boolean }) {
  const t = useBusinessText(messages);
  const manifest = state.manifest, busy = !!state.pending;
  return <section className={styles.workbench} aria-label={t("贸易 PDF 证据包")} aria-busy={busy}><div className={styles.card}>
    <h3>{t("PDF 证据包")}</h3>
    <p className={styles.help}>{t("将已保存报告、原 PDF 页码、识别引文和人工修订关联为 JSON。仅支持合成数据的 v2 复核报告。")}</p>
    {localizeMessage(t, state.error) && <p role="alert" className={styles.notice}>{localizeMessage(t, state.error)}</p>}
    {localizeMessage(t, state.notice) && <p role="status" className={styles.help}>{localizeMessage(t, state.notice)}</p>}
    <div className={styles.modeSwitch}>
      <button className={styles.button} type="button" disabled={busy || state.denied} onClick={() => void controller.read()}>{t("读取证据摘要")}</button>
      <button className={styles.button} type="button" disabled={busy || state.denied || state.unsupported || !canExport || !manifest} onClick={() => void controller.download()}>{t("下载证据包 JSON")}</button>
      {busy && <button className={styles.button} type="button" onClick={controller.cancel}>{t("取消等待")}</button>}
    </div>
    {busy && <p role="status">{state.pending === "read" ? t("正在核验证据摘要…") : t("正在核验授权并读取证据包…")}</p>}
    {!canExport && <p className={styles.help}>{t("当前为只读权限，不能导出证据包。")}</p>}
    {!manifest && !busy && !localizeMessage(t, state.error) && <p className={styles.empty}>{t("请先读取所选已保存报告的证据摘要。")}</p>}
    {manifest && <>
      <p className={styles.notice}>{manifest.disclaimer}</p>
      <dl className={styles.facts}>
        <dt>{t("PDF 源 / 接受 / 报告保存版本")}</dt><dd>{manifest.sourceRevision} / {manifest.reviewedRevision} / {manifest.manualRevision}</dd>
        <dt>{t("页数 / 引文字段 / 人工修订字段")}</dt><dd>{manifest.pageCount} / {manifest.fieldCount} / {manifest.correctionCount}</dd>
        <dt>{t("证据摘要 SHA256")}</dt><dd style={{ overflowWrap: "anywhere", marginInlineStart: 0 }}>{manifest.evidenceDigest.value}</dd>
      </dl>
    </>}
  </div></section>;
}
function Connected(props: TradePdfEvidenceProps) {
  const [controller] = useState(() => createEvidenceController({ api: props.api!, canExport: props.permissions.export,
    selectors: { enterpriseId: props.enterpriseId, recordId: props.recordId, reportId: props.reportId, ...(props.pdfImportId ? { pdfImportId: props.pdfImportId } : {}) } }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.updateApi(props.api!); }, [controller, props.api]);
  useLayoutEffect(() => { controller.activate(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clear(), hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", hidden); };
  }, [controller]);
  return <TradePdfEvidenceView state={state} controller={controller} canExport={props.permissions.export} />;
}
export function TradePdfEvidencePanel(props: TradePdfEvidenceProps) {
  const t = useBusinessText(messages);
  if (!props.identityKey.trim() || !props.enterpriseId || !props.recordId || !props.reportId) return <p role="status">{t("请先选择当前企业的已保存报告。")}</p>;
  if (!props.permissions.view) return <p role="alert">{t("当前没有贸易文档查看权限。")}</p>;
  if (props.unsupportedMessage) return <section className={styles.workbench} aria-label={t("贸易 PDF 证据包")}><div className={styles.card}><h3>{t("PDF 证据包")}</h3>
    <p role="status">{props.unsupportedMessage}</p><button type="button" className={styles.button} disabled>{t("下载证据包 JSON")}</button></div></section>;
  if (!props.api) return <p role="status">{t("证据包接口尚未接线。")}</p>;
  // Keyed scope unmounts/aborts/clears synchronously at the React commit boundary.
  return <Connected key={JSON.stringify([props.identityKey, props.enterpriseId, props.recordId, props.reportId, props.pdfImportId, props.permissions.export])} {...props} />;
}
