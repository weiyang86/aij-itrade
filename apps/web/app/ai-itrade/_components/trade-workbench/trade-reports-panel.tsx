"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { TradeReportsSession, type ReportsState } from "./reports-model";
import { REPORT_TITLE, type TradeReport, type TradeReportsPanelProps } from "./reports-types";
import styles from "./trade-workbench.module.css";

export function TradeReportDetails({ report }: { report: TradeReport }) {
  const snapshot = report.snapshot, source = snapshot.source;
  return <section className={styles.card} aria-label="已保存报告详情">
    <h3>{REPORT_TITLE}</h3>
    <p>{snapshot.enterprise.name} · {snapshot.enterprise.synthetic ? "合成资料" : "企业资料"}</p>
    <dl className={styles.facts}>
      <div><dt>报告</dt><dd>{report.id} · JSON 格式版本 {report.formatVersion}</dd></div>
      <div><dt>源文档与人工复核版本</dt><dd>{source.recordId} · 版本 {source.sourceRevision} · {source.sourceMode === "file" ? "原文件关联" : "粘贴文本"} · {source.draft.documentType}</dd></div>
      <div><dt>报告创建</dt><dd>{report.createdAt} · 成员 {report.createdBy}</dd></div>
      <div><dt>源版本保存</dt><dd>{source.versionCreatedAt} · 成员 {source.versionActorMemberId}</dd></div>
    </dl>
    <h3>当时已保存的原文 / 人工转录</h3>
    <pre className={styles.original}>{source.draft.text || "无文本 / 文件未解析"}</pre>
    <h3>当时已保存的人工字段</h3>
    {source.draft.fields.length ? <dl className={styles.facts}>{source.draft.fields.map(field => <div key={field.id}>
      <dt>{field.label} · 人工填写</dt><dd className={styles.excerpt}>{field.value}</dd></div>)}</dl> : <p className={styles.empty}>此源版本没有人工字段。</p>}
    {source.originalFile && <p className={styles.notice}>原文件受控引用：文档 {source.originalFile.recordId}。状态：需独立授权核验。报告不包含原文件字节；原文件状态与资格需通过上方“授权取回原文件”独立核验。</p>}
  </section>;
}

function ScopedReportsPanel({ api, documentsApi, document, onExport, permissions }: TradeReportsPanelProps) {
  const session = useMemo(() => new TradeReportsSession(api, documentsApi, document.enterpriseId, document.id, onExport),
    [api, documentsApi, document.enterpriseId, document.id, onExport]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  useEffect(() => { if (permissions.view) void session.load(); return session.invalidate; }, [session, permissions.view]);
  return <TradeReportsView session={session} state={state} permissions={permissions} exportEnabled={!!onExport} />;
}

/** Pure view also lets target tests render real waiting/failure/read-only states without network I/O. */
export function TradeReportsView({ session, state, permissions, exportEnabled }: {
  session: TradeReportsSession; state: ReportsState; permissions: TradeReportsPanelProps["permissions"]; exportEnabled: boolean;
}) {
  const busy = !!state.busy;
  const selected = state.versions.find(version => version.revision === state.sourceRevision);
  return <section className={`${styles.workbench} ${styles.documentStatus}`} aria-label="企业文档人工复核报告" aria-busy={busy}>
    <section className={styles.card}>
      <h2>{REPORT_TITLE}</h2>
      <p className={styles.help}>仅使用服务端已保存的人工复核版本创建不可变报告。可选择旧版本；本页未保存草稿不进入报告。</p>
      <label className={styles.typeInput}>选择已保存源版本
        <select value={state.sourceRevision ?? ""} disabled={busy || !state.versions.length} onChange={event => session.select(Number(event.target.value))}>
          {!state.versions.length && <option value="">暂无可用已保存版本</option>}
          {state.versions.map(version => <option key={version.revision} value={version.revision}>版本 {version.revision} · {version.createdAt}</option>)}
        </select>
      </label>
      {selected && <p className={styles.excerpt}>选定版本 {selected.revision} · {selected.draft.fields.length} 个人工字段 · {selected.draft.text.slice(0, 160) || "无文本 / 文件未解析"}</p>}
      <div className={styles.modeSwitch}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void session.load()}>刷新源版本与报告历史</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || !permissions.operate || !selected}
          onClick={() => void session.save()}>保存选定版本的人工复核报告</button>
      </div>
      {!permissions.operate && <p className={styles.help}>当前为只读；没有报告保存权限。</p>}
      <div className={styles.documentStatus} aria-live="polite">
        {busy && <p role="status">{({ load: "正在读取源版本与报告历史…", list: "正在读取报告历史…", read: "正在读取已保存报告…", save: "正在保存报告，请等待服务器确认…", export: "正在核验导出权限并取回 JSON…" } as const)[state.busy!]}</p>}
        {state.error && <p className={styles.notice} role="alert">{state.error}</p>}
        {state.notice && <p className={styles.notice} role="status">{state.notice}</p>}
      </div>
      <h3>人工复核报告历史</h3>
      {state.page.items.length ? <ul className={styles.documents}>{state.page.items.map(report => <li key={report.id}>
        <button type="button" disabled={busy} aria-pressed={state.active?.id === report.id} onClick={() => void session.open(report.id)}>
          <strong>人工复核报告 · 源版本 {report.sourceRevision} · JSON</strong>
          <small>{report.createdAt} · {report.synthetic ? "合成资料" : "企业资料"} · {report.id}</small>
        </button></li>)}</ul> : !busy && <p className={styles.empty}>{state.error ? "报告历史尚未读取成功。" : "当前文档尚无已保存报告。"}</p>}
      <div className={styles.footer}>
        <button type="button" className={styles.button} disabled={busy || state.page.page <= 1} onClick={() => void session.history(state.page.page - 1)}>报告上一页</button>
        <span>第 {state.page.page} 页 · 共 {state.page.total} 份</span>
        <button type="button" className={styles.button} disabled={busy || state.page.page * state.page.pageSize >= state.page.total} onClick={() => void session.history(state.page.page + 1)}>报告下一页</button>
      </div>
    </section>
    {state.active && <>
      <TradeReportDetails report={state.active} />
      <button type="button" className={styles.button} disabled={busy || !permissions.export || !exportEnabled} onClick={() => void session.download()}>下载选定人工复核报告 JSON</button>
      {!permissions.export && <p className={styles.help}>当前没有导出权限；历史报告仍需每次重新核验导出资格。</p>}
    </>}
  </section>;
}

export function TradeReportsPanel(props: TradeReportsPanelProps) {
  if (!props.permissions.view) return <p className={styles.notice} role="alert">当前没有此企业文档报告的查看权限。</p>;
  return <ScopedReportsPanel key={`${props.sessionKey}:${props.document.enterpriseId}:${props.document.id}`} {...props} />;
}
