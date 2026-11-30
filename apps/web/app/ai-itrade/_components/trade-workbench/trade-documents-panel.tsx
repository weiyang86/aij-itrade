"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { TradeDocumentsSession } from "./documents-model";
import type { SavedTradeVersion, TradeDocumentsPanelProps } from "./documents-types";
import { TradeWorkbench } from "./trade-workbench";
import { TradeReportsPanel } from "./trade-reports-panel";
import { TradeRecognitionPanel } from "./recognition-panel";
import { SavedSourceAnalysisPanel } from "./trade-analysis/saved-source-panel";
import { TradeVersionCompare } from "../trade-version-compare";
import styles from "./trade-workbench.module.css";

function ScopedDocumentsPanel({ enterprise, api, upload, onDownload, permissions, reports, recognition, analysis, sessionKey, initialRecordId }: TradeDocumentsPanelProps) {
  const session = useMemo(() => new TradeDocumentsSession(api, enterprise.id, upload, onDownload), [api, enterprise.id, upload, onDownload]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const operate = useRef(permissions.operate);
  const saveButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { operate.current = permissions.operate; return () => { operate.current = false; }; }, [permissions.operate]);
  const restoreBoundary = session.restoreBoundary();
  const loadManualDraft = (version: SavedTradeVersion) => {
    const accepted = session.restoreSelected(version, restoreBoundary, operate.current);
    if (accepted) queueMicrotask(() => { if (operate.current && !saveButton.current?.disabled) saveButton.current?.focus(); });
    return accepted;
  };
  useEffect(() => {
    let active = true;
    if (permissions.view) void session.load().then(() => { if (active && initialRecordId) void session.open(initialRecordId); });
    return () => { active = false; session.invalidate(); };
  }, [session, permissions.view, initialRecordId]);
  if (!permissions.view) return <div className={styles.notice} role="alert">当前账号没有此企业贸易文档的查看权限。</div>;
  const busy = !!state.busy;
  return <div className={styles.workbench} aria-busy={busy}>
    <section className={styles.card} aria-label="企业贸易文档管理">
      <h2>{enterprise.name} · 已保存贸易文档</h2>
      <div className={styles.modeSwitch}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void session.load()}>刷新服务端列表</button>
        <button type="button" className={styles.button} disabled={busy || !permissions.operate} onClick={session.newDocument}>新建文档</button>
        <button type="button" className={styles.button} disabled={busy || !state.dirty} onClick={session.discard}>放弃本页未保存草稿</button>
      </div>
      {state.page.items.length ? <ul className={styles.documents}>{state.page.items.map(document => <li key={document.id}>
        <button type="button" disabled={busy} aria-pressed={state.active?.id === document.id} onClick={() => void session.open(document.id)}>
          <strong>{document.file?.originalName ?? (document.draft.text.slice(0, 80) || "人工贸易文档")}</strong>
          <small>版本 {document.revision} · {document.updatedAt} · {document.synthetic ? "合成资料" : "企业资料"}</small>
        </button></li>)}</ul> : <p className={styles.empty}>{state.busy === "list" ? "正在读取服务端列表…" : "当前列表为空。可粘贴文本或上传真实文件后保存。"}</p>}
      <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.page.page <= 1}
        onClick={() => void session.load(state.page.page - 1)}>上一页</button>
        <span>第 {state.page.page} 页 · 共 {state.page.total} 份</span>
        <button type="button" className={styles.button} disabled={busy || state.page.page * state.page.pageSize >= state.page.total}
          onClick={() => void session.load(state.page.page + 1)}>下一页</button></div>
    </section>
    <div className={styles.documentStatus} aria-live="polite">
      {state.pendingFile && <p className={styles.notice}>文件已上传但未关联 · 文件引用 {state.pendingFile.id}。请保存到当前企业，重试无需再次上传。</p>}
      {state.error && <p className={styles.notice} role="alert">{state.error}</p>}
      {state.notice && <p className={styles.notice} role="status">{state.notice}</p>}
      {busy && <p role="status">{({ list: "正在读取列表…", read: "正在读取已保存版本…", save: "正在保存，请等待服务器确认…",
        upload: "正在上传原文件…", versions: "正在读取版本…", download: "正在授权取回原文件…" } as const)[state.busy!]}</p>}
      {state.conflict && state.active && <button type="button" className={styles.button} disabled={busy}
        onClick={() => void session.open(state.active!.id, true)}>放弃本页草稿并读取最新版本</button>}
    </div>
    <TradeWorkbench value={state.value} onChange={permissions.operate ? session.change : session.browse} readOnly={busy || !permissions.operate}
      recognitionAvailable={!!recognition}
      sourceLocked={!!state.active || !!state.pendingFile}
      onFilesSelected={upload && permissions.operate ? files => { void session.upload(files); } : undefined}
      persistence={{ state: state.busy === "save" ? "saving" : state.dirty ? "dirty" : state.active ? "saved" : "new",
        revision: state.active?.revision, onSave: permissions.operate && !busy && state.dirty && !state.conflict ? () => { void session.save(); } : undefined }} />
    <section className={styles.card} aria-label="服务端版本与原文件">
      <h2>服务端已保存版本</h2>
      <p className={styles.help}>{state.active ? `记录 ${state.active.id} · 当前读取版本 ${state.active.revision}` : "尚未创建企业文档记录。"}</p>
      <div className={styles.modeSwitch}>
        <button type="button" ref={saveButton} className={`${styles.button} ${styles.primary}`} disabled={busy || !permissions.operate || !state.dirty || state.conflict}
          onClick={() => void session.save()}>保存人工复核</button>
        <button type="button" className={styles.button} disabled={busy || !state.active} onClick={() => void session.versions()}>读取历史版本</button>
        <button type="button" className={styles.button} disabled={busy || !state.active?.file || !permissions.export || !onDownload} onClick={() => void session.download()}>授权取回原文件</button>
      </div>
      {state.active?.sourceMode === "file" && !state.active.draft.text && <p className={styles.help}>文件未解析。当前只有真实原文件关联；可人工转录文本和字段。</p>}
      {state.versions.length > 0 && <ul className={styles.documents}>{state.versions.map(version => <li key={version.revision}>
        <p>版本 {version.revision} · {version.createdAt} · 操作成员 {version.actorMemberId}</p>
        <p className={styles.excerpt}>{version.draft.text.slice(0, 160) || "无文本 / 文件未解析"} · {version.draft.fields.length} 个人工字段</p>
        <button type="button" className={styles.button} disabled={busy || !permissions.operate || state.dirty}
          onClick={() => loadManualDraft(version)}>将版本 {version.revision} 载入草稿</button>
      </li>)}</ul>}
    </section>
    <TradeVersionCompare enterpriseId={enterprise.id} sessionKey={sessionKey} current={state.active} versions={state.versions}
      permissions={permissions} busy={busy} dirty={state.dirty} conflict={state.conflict}
      onLoadDraft={loadManualDraft} />
    {recognition && state.active && <TradeRecognitionPanel {...recognition} key={`${sessionKey}:${enterprise.id}:${state.active.id}`}
      document={state.active} sourceDirty={state.dirty} documentBusy={busy} permissions={permissions} sessionKey={sessionKey}
      onReviewed={document => { const current = session.snapshot(); if (!current.dirty && !current.busy && current.active?.id === document.id) void session.open(document.id); }} />}
    {analysis && state.active && <SavedSourceAnalysisPanel {...analysis} key={`analysis:${sessionKey}:${enterprise.id}:${state.active.id}`}
      enterprise={enterprise} document={state.active} versions={state.versions} permissions={permissions} sessionKey={sessionKey} />}
    {reports && state.active && <TradeReportsPanel {...reports} document={state.active} documentsApi={api} permissions={permissions} sessionKey={sessionKey} />}
  </div>;
}

/** Mount inside the host's client boundary with stable API/upload ports and authorized enterprise input. */
export function TradeDocumentsPanel(props: TradeDocumentsPanelProps) {
  if (!props.permissions.view) return <div className={styles.notice} role="alert">当前账号没有此企业贸易文档的查看权限。</div>;
  return <ScopedDocumentsPanel key={`${props.sessionKey}:${props.enterprise.id}`} {...props} />;
}
