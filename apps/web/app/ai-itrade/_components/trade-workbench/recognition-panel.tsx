"use client";

import { AiProgress, modelCompletedStages } from "../ai-progress/ai-progress";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { TradePanelActivity } from "./types";
import type { SavedTradeDocument } from "./documents-types";
import { createRecognitionController } from "./recognition-state";
import type { RecognitionDocumentType, TradeRecognitionPort } from "./recognition-types";
import styles from "./trade-workbench.module.css";

type Props = TradeRecognitionPort & { document: SavedTradeDocument; sourceDirty: boolean; documentBusy: boolean;
  permissions: { view: boolean; operate: boolean }; sessionKey: string; onReviewed?: (document: SavedTradeDocument) => void;
  onActivityChange?: (activity: TradePanelActivity) => void };
const typeLabel = { contract: "合同", invoice: "发票", "packing-list": "单据 / 装箱单", customs: "报关资料", other: "其他文档" };
const statusLabel = { queued: "原运行排队中", running: "原运行执行中", succeeded: "原运行成功", failed: "原运行失败", unknown: "原运行结果不确定（可能已计费）" };
function ScopedRecognitionPanel(props: Props) {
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
  const setField = (index: number, key: "label" | "value", value: string) => {
    if (editor) controller.edit({ ...editor, fields: editor.fields.map((field, position) => position === index ? { ...field, [key]: value } : field) });
  };
  return <section className={styles.card} aria-label="AI贸易文本识别与人工更正" aria-busy={busy}>
    {(busy || row) && <AiProgress completedStages={modelCompletedStages(row?.status, !!suggestion)} phase={row?.status === "succeeded" && suggestion ? "complete" : row?.status === "unknown" || row?.status === "failed" || row?.parseErrorCode ? "error" : row?.status === "running" ? "generating" : row?.status === "queued" ? "queued" : "preparing"} />}
    <h2>识别文档</h2>
    <p className={styles.help}>仅识别已保存原文。AI 建议和引用独立留存；确认人工更正后才追加文档版本。此识别结果不代表风险分析报告。</p>
    {!sourceReady && <p role="alert">请先保存文档原文。文字 PDF 可提取并保存；扫描件需提供可核对文字。</p>}
    {sourceDirty && <p role="status">本页存在未保存文档草稿，请先保存或明确放弃；识别结果不会覆盖草稿。</p>}
    {!executeAllowed && <p role="alert">当前账号缺少模型执行权限，不能提交识别。</p>}
    {!readRunAllowed && <p role="alert">当前账号缺少模型运行读取权限，不能同步模型结果。</p>}
    <div className={styles.modeSwitch}>
      <button type="button" className={`${styles.button} ${!state.dirty && !sourceDirty ? styles.primary : ""}`} disabled={busy || documentBusy || !permissions.operate || !executeAllowed || !sourceReady || sourceDirty || state.dirty || state.conflict}
        onClick={() => void controller.submit()}>{state.uncertain || row && row.status !== "succeeded" ? "继续原识别请求" : "识别文档（AI）"}</button>
      <button type="button" className={styles.button} disabled={busy} onClick={() => void controller.list()}>读取识别历史</button>
      {(state.uncertain || state.conflict || row?.status === "failed" || row?.status === "unknown") && <button type="button" className={styles.button}
        disabled={busy || documentBusy || !permissions.operate || !executeAllowed || !sourceReady || sourceDirty || state.dirty}
        onClick={() => void controller.newRequest()}>明确另建一次识别（可能重复计费）</button>}
      <button type="button" className={styles.button} disabled={busy || documentBusy || !row?.requestedByCurrentMember || !permissions.operate || !readRunAllowed || !executeAllowed}
        onClick={() => void controller.refresh()}>继续读取当前识别</button>
    </div>
    <p className={styles.help}>同步使用原 Run 或原幂等键；失败/不确定运行不会自动生成新付费请求。新建按钮由你明确发起下一次识别。</p>
    {state.error && <p className={styles.notice} role="alert">{state.error}</p>}
    {state.notice && <p role="status">{state.notice}</p>}
    {busy && <p role="status">正在等待保存完成…</p>}
    <details className={styles.trace}><summary>识别历史</summary><ul className={styles.documents}>{state.page.items.map(item => <li key={item.id}><button type="button" disabled={busy || state.dirty}
      aria-pressed={row?.id === item.id} onClick={() => void controller.open(item.id)}>
      源版本 {item.sourceRevision} · {item.status ? statusLabel[item.status] : "尚未绑定原运行"} · {item.createdAt}
    </button></li>)}</ul>
    <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.page.page <= 1}
      onClick={() => void controller.list(state.page.page - 1)}>上一页</button><span>第 {state.page.page} 页 · 共 {state.page.total} 次</span>
      <button type="button" className={styles.button} disabled={busy || state.page.page * 20 >= state.page.total} onClick={() => void controller.list(state.page.page + 1)}>下一页</button></div></details>
    {row && <div aria-live="polite">
      <p>源版本 {row.sourceRevision} · {row.status ? statusLabel[row.status] : "请求已保存，运行绑定尚未确认"}</p>
      <details className={styles.trace}><summary>识别技术追溯</summary><p>识别记录 {row.id} · Run {row.runId ?? "待确认"}</p>
        <p className={styles.help}>Prompt {row.promptVersion} · Trace {state.detail?.traceId ?? "尚未取得"}</p></details>
      {!current && <p role="alert">该识别属于旧源版本或发生版本冲突，不能写回当前文档。</p>}
      {row.parseErrorCode && <p role="alert">模型输出未通过严格 JSON / 原文证据校验，没有可采用建议；原运行及真实消耗仍保留。</p>}
      {row.status === "failed" && <p role="alert">本次识别未完成。请核对原文与运行配置后明确重试，系统不会自动重新收费。</p>}
      {row.status === "unknown" && <p role="alert">结果尚不能确认，可能已产生费用。请继续读取当前请求或联系管理员核查。</p>}
      {row.status === "succeeded" && !suggestion && !row.parseErrorCode && <p>原运行已成功，请同步原运行结果以校验并读取建议。</p>}
      {suggestion && <div><h3>文档摘要 · {typeLabel[suggestion.documentType]}</h3><p className={styles.excerpt}>{suggestion.summary}</p><h3>提取的关键字段</h3>
        <ul>{suggestion.fields.map(field => <li key={field.id}><strong>{field.label}</strong>：{field.value}<blockquote>{field.quote}</blockquote>
          <small>原文 UTF-16 [{field.start}, {field.end}) · 第 {field.occurrence} 处</small></li>)}</ul></div>}
      {editor && <details className={styles.trace}><summary>编辑识别字段与摘要</summary><fieldset disabled={!editable}><legend>{row.reviewedRevision ? `已保存人工复核 · 文档版本 ${row.reviewedRevision}` : "人工确认 / 更正（尚未写入文档）"}</legend>
        <label className={styles.typeInput}>人工文档分类 <select value={editor.documentType} onChange={event => controller.edit({ ...editor, documentType: event.target.value as RecognitionDocumentType })}>
          {Object.entries(typeLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className={styles.textInput}>人工摘要 <textarea maxLength={2000} value={editor.summary} onChange={event => controller.edit({ ...editor, summary: event.target.value })} /></label>
        <div className={styles.fields}>{editor.fields.map((field, index) => <div className={styles.fieldRow} key={field.id}><label>字段名称 <input maxLength={80} value={field.label} onChange={event => setField(index, "label", event.target.value)} /></label>
          <label>{field.label} · 人工值 <textarea maxLength={4000} value={field.value} onChange={event => setField(index, "value", event.target.value)} /></label>
          <button type="button" className={styles.textButton} onClick={() => controller.edit({ ...editor, fields: editor.fields.filter(item => item.id !== field.id) })}>移除此人工字段</button></div>)}</div>
        <button type="button" className={styles.button} disabled={!editable || editor.fields.length >= 16}
          onClick={() => controller.edit({ ...editor, fields: [...editor.fields, { id: "manual-" + crypto.randomUUID(), label: "人工字段", value: "" }] })}>新增人工字段</button>
      </fieldset></details>}
      <div className={styles.modeSwitch}><button type="button" className={`${styles.button} ${state.dirty && !sourceDirty ? styles.primary : ""}`} disabled={!editable || sourceDirty || documentBusy || row.status !== "succeeded"}
        onClick={() => void controller.save()}>确认人工复核并保存文档新版本</button>
        <button type="button" className={styles.button} disabled={busy || !state.dirty} onClick={controller.discard}>放弃本页未保存识别更正</button></div>
    </div>}
  </section>;
}
export function TradeRecognitionPanel(props: Props) {
  if (!props.permissions.view) return null;
  return <ScopedRecognitionPanel key={`${props.sessionKey}:${props.document.enterpriseId}:${props.document.id}`} {...props} />;
}
