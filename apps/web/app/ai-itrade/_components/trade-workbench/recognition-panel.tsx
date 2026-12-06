"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { AiProgress, modelCompletedStages } from "../ai-progress/ai-progress";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { TradePanelActivity } from "./types";
import type { SavedTradeDocument } from "./documents-types";
import { createRecognitionController } from "./recognition-state";
import type { RecognitionState } from "./recognition-state";
import { recognitionDisplay } from "./recognition-status";
import type { RecognitionDocumentType, TradeRecognitionPort } from "./recognition-types";
import { TradeDocumentIntroduction, recognitionTypeLabels as typeLabel } from "./document-introduction";
export { RecognitionResult } from "./document-introduction";
import styles from "./trade-workbench.module.css";
import recognitionStyles from "./recognition-panel.module.css";

type Props = TradeRecognitionPort & { document: SavedTradeDocument; sourceDirty: boolean; documentBusy: boolean;
  permissions: { view: boolean; operate: boolean }; sessionKey: string; onReviewed?: (document: SavedTradeDocument) => void;
  onActivityChange?: (activity: TradePanelActivity) => void };
const statusLabel = { queued: "原运行排队中", running: "原运行执行中", succeeded: "原运行成功", failed: "原运行失败", unknown: "原运行结果不确定（可能已计费）" };
export function RecognitionStatus({ state }: { state: RecognitionState }) {
  const t = useBusinessText(messages);
  const display = recognitionDisplay(state);
  if (display.processing) return <AiProgress completedStages={modelCompletedStages(state.detail?.recognition.status, false)} phase={display.phase!} detail={t(display.description)} />;
  return <div className={recognitionStyles.status} role={state.error ? "alert" : "status"}>
    <strong>{t(display.heading)}</strong><p className={styles.help}>{t(display.description)}</p>
  </div>;
}
function ScopedRecognitionPanel(props: Props) {
  const t = useBusinessText(messages);
  const { document, api, permissions, executeAllowed, readRunAllowed, sourceDirty, documentBusy, onReviewed, onActivityChange } = props;
  // Keyed wrapper owns identity. Same-identity permission/API changes preserve human input.
  const [controller] = useState(() => createRecognitionController({ api, document, onReviewed,
    access: { operate: permissions.operate, execute: executeAllowed, readRun: readRunAllowed, sourceDirty, documentBusy } }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { onActivityChange?.({ dirty: state.dirty, busy: !!state.pending }); }, [onActivityChange, state.dirty, state.pending]);
  useLayoutEffect(() => () => { onActivityChange?.({ dirty: false, busy: false }); }, [onActivityChange]);
  useEffect(() => { controller.update(document, { operate: permissions.operate, execute: executeAllowed, readRun: readRunAllowed, sourceDirty, documentBusy }, api); },
    [controller, api, document, permissions.operate, executeAllowed, readRunAllowed, sourceDirty, documentBusy]);
  useEffect(() => { void controller.start(); return controller.dispose; }, [controller]);
  const row = state.detail?.recognition, suggestion = state.detail?.suggestion, editor = state.editor;
  const busy = !!state.pending, current = !!row && row.sourceIsCurrent && row.sourceRevision === document.revision && !state.conflict;
  const sourceReady = !!document.draft.text.trim() && ["contract", "invoice", "packing-list", "customs", "other"].includes(document.draft.documentType);
  const editable = !!suggestion && !busy && permissions.operate && current && row?.reviewedRevision === null;
  const display = recognitionDisplay(state);
  const setField = (index: number, key: "label" | "value", value: string) => {
    if (editor) controller.edit({ ...editor, fields: editor.fields.map((field, position) => position === index ? { ...field, [key]: value } : field) });
  };
  return <section className={`${styles.card} ${recognitionStyles.panel}`} aria-label={t("AI贸易文本识别与人工更正")} aria-busy={busy}>
    <h2>{t("识别文档")}</h2>
    <TradeDocumentIntroduction document={document} detail={state.detail} sourceDirty={sourceDirty} conflict={state.conflict} />
    <RecognitionStatus state={state} />
    <p className={styles.help}>{t("AI 建议和引用独立留存；确认人工更正后才追加文档版本。此识别结果不代表风险分析报告。")}</p>
    {!sourceReady && <p role="alert">{t("请先保存文档原文。文字 PDF 可提取并保存；扫描件需提供可核对文字。")}</p>}
    {sourceDirty && <p role="status">{t("本页存在未保存文档草稿，请先保存或明确放弃；识别结果不会覆盖草稿。")}</p>}
    {!executeAllowed && <p role="alert">{t("当前账号缺少模型执行权限，不能提交识别。")}</p>}
    {!readRunAllowed && <p role="alert">{t("当前账号缺少模型运行读取权限，不能同步模型结果。")}</p>}
    {row && !row.requestedByCurrentMember && <p className={styles.help}>{t("该识别由其他成员提交，可查看已有结果；请联系提交成员恢复原请求。")}</p>}
    <div className={styles.modeSwitch}>
      {!suggestion && <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || documentBusy || !permissions.operate || !executeAllowed || !sourceReady || sourceDirty || state.dirty || state.conflict || !!row && (!row.requestedByCurrentMember || !readRunAllowed)}
        onClick={() => void controller.submit()}>{t(display.primaryLabel)}</button>}
      {suggestion && <button type="button" className={`${styles.button} ${!sourceDirty ? styles.primary : ""}`} disabled={!editable || sourceDirty || documentBusy || row?.status !== "succeeded"}
        onClick={() => void controller.save()}>{row?.reviewedRevision ? t("人工复核已保存") : t("确认人工复核并保存文档新版本")}</button>}
    </div>
    {state.notice && <p role="status">{uiStatus(t, state.notice)}</p>}
    {busy && !display.processing && <p role="status">{state.pending === "review" ? t("正在保存人工复核…") : state.pending === "submit" ? t("正在提交原识别请求…") : state.pending === "refresh" ? t("正在核验原识别请求…") : t("正在读取已保存识别记录…")}</p>}
    {row && <div aria-live="polite">
      <p className={styles.help}>{t("源版本 {value1}{value2}", { value1: row.sourceRevision, value2: row.reviewedRevision ? t(" · 人工复核已保存为版本 {part1}", { part1: row.reviewedRevision }) : "" })}</p>
      {!current && <p role="alert">{t("该识别属于旧源版本或发生版本冲突，不能写回当前文档。")}</p>}
      {editor && <details className={styles.trace}><summary>{t("编辑识别字段与摘要")}</summary><fieldset disabled={!editable}><legend>{row.reviewedRevision ? t("已保存人工复核 · 文档版本 {value1}", { value1: row.reviewedRevision }) : t("人工确认 / 更正（尚未写入文档）")}</legend>
        <label className={styles.typeInput}>{t("人工文档分类")} <select value={editor.documentType} onChange={event => controller.edit({ ...editor, documentType: event.target.value as RecognitionDocumentType })}>
          {Object.entries(typeLabel).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <label className={styles.textInput}>{t("人工摘要")} <textarea maxLength={2000} value={editor.summary} onChange={event => controller.edit({ ...editor, summary: event.target.value })} /></label>
        <div className={styles.fields}>{editor.fields.map((field, index) => <div className={styles.fieldRow} key={field.id}><label>{t("字段名称")} <input maxLength={80} value={field.label} onChange={event => setField(index, "label", event.target.value)} /></label>
          <label>{t("{value1} · 人工值", { value1: field.label })} <textarea maxLength={4000} value={field.value} onChange={event => setField(index, "value", event.target.value)} /></label>
          <button type="button" className={styles.textButton} onClick={() => controller.edit({ ...editor, fields: editor.fields.filter(item => item.id !== field.id) })}>{t("移除此人工字段")}</button></div>)}</div>
        <button type="button" className={styles.button} disabled={!editable || editor.fields.length >= 16}
          onClick={() => controller.edit({ ...editor, fields: [...editor.fields, { id: "manual-" + crypto.randomUUID(), label: "人工字段", value: "" }] })}>{t("新增人工字段")}</button>
      </fieldset></details>}
      {state.dirty && <button type="button" className={styles.button} disabled={busy} onClick={controller.discard}>{t("放弃本页未保存识别更正")}</button>}
    </div>}
    <details className={styles.trace}><summary>{t("识别历史与更多操作")}</summary>
      <button type="button" className={styles.button} disabled={busy} onClick={() => void controller.list()}>{t("读取识别历史")}</button>
      <ul className={styles.documents}>{state.page.items.map(item => <li key={item.id}><button type="button" disabled={busy || state.dirty}
        aria-pressed={row?.id === item.id} onClick={() => void controller.open(item.id)}>{t("源版本 {value1} · {value2} · {value3}", { value1: item.sourceRevision, value2: item.status ? t(statusLabel[item.status]) : t("提交未完成 · 尚未绑定运行"), value3: item.createdAt })}</button></li>)}</ul>
      <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.page.page <= 1}
        onClick={() => void controller.list(state.page.page - 1)}>{t("上一页")}</button><span>{t("第 {value1} 页 · 共 {value2} 次", { value1: state.page.page, value2: state.page.total })}</span>
        <button type="button" className={styles.button} disabled={busy || state.page.page * 20 >= state.page.total} onClick={() => void controller.list(state.page.page + 1)}>{t("下一页")}</button></div>
      {row && <><button type="button" className={styles.button} disabled={busy || documentBusy || !row.requestedByCurrentMember || !permissions.operate || !readRunAllowed || !executeAllowed || !row.runId && (sourceDirty || state.dirty || !current)}
        onClick={() => void controller.refresh()}>{row.runId ? t("读取原识别结果") : t("重试原识别请求")}</button>
        <details className={styles.trace}><summary>{t("识别技术追溯")}</summary><p>{t("识别记录 {value1} · Run {value2}", { value1: row.id, value2: row.runId ?? t("未绑定") })}</p>
          <p className={styles.help}>Prompt {row.promptVersion} · Trace {state.detail?.traceId ?? t("尚未取得")}</p></details></>}
      {(row || state.uncertain || state.conflict) && <div className={recognitionStyles.newRequest}>
        <p className={styles.help}>{t("只有明确另建才会发起下一次识别，可能重复计费；常规恢复请使用原请求。")}</p>
        <button type="button" className={styles.button} disabled={busy || documentBusy || !permissions.operate || !executeAllowed || !sourceReady || sourceDirty || state.dirty}
          onClick={() => void controller.newRequest()}>{t("明确另建一次识别（可能重复计费）")}</button>
      </div>}
    </details>
  </section>;
}
export function TradeRecognitionPanel(props: Props) {
  if (!props.permissions.view) return null;
  return <ScopedRecognitionPanel key={`${props.sessionKey}:${props.document.enterpriseId}:${props.document.id}`} {...props} />;
}
