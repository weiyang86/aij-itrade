"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { TradeReportsSession, type ReportsState } from "./reports-state";
import type { ReportRecognition, TradeReport, TradeReportsPanelProps } from "./reports-types";
import { AnalysisReportDetails } from "./trade-analysis/details";
import { savedAnalysisMessage } from "./trade-analysis/saved-result";
import { analysisKindLabel } from "./trade-analysis/details";
import { documentTypes } from "./model";
import styles from "./trade-workbench.module.css";

export function TradeReportDetails({ report }: { report: TradeReport }) {
  const t = useBusinessText(messages);
  const snapshot = report.snapshot, source = snapshot.source;
  return <section className={styles.card} aria-label={t("已保存报告详情")}>
    <h3>{snapshot.title}</h3>
    <p>{snapshot.enterprise.name} · {snapshot.enterprise.synthetic ? t("合成资料") : t("企业资料")}</p>
    <p className={styles.help}>{t("{value1} · 版本 {value2}", { value1: source.filename ?? (source.sourceMode === "file" ? t("已保存文件") : t("粘贴文本")), value2: source.sourceRevision })}{t(" · {value1}", { value1: documentTypes.find(item => item.value === source.draft.documentType)?.label ?? t("贸易文档") })}</p>
    <details className={styles.trace}><summary>{t("报告来源与保存记录")}</summary>
    <dl className={styles.facts}>
      <div><dt>{t("来源文件")}</dt><dd>{source.filename ?? (source.sourceMode === "file" ? t("历史快照未保存文件名") : t("粘贴文本"))}</dd></div>
      <div><dt>{t("源文档与人工复核版本")}</dt><dd>{t("版本 {value1} · {value2}", { value1: source.sourceRevision, value2: source.sourceMode === "file" ? t("原文件关联") : t("粘贴文本") })}</dd></div>
      <div><dt>{t("报告创建")}</dt><dd>{report.createdAt}</dd></div>
      <div><dt>{t("源版本保存")}</dt><dd>{source.versionCreatedAt}</dd></div>
    </dl></details>
    <details className={styles.trace}><summary>{t("报告技术追溯")}</summary><p>{t("报告 {value1} · JSON 格式版本 {value2}", { value1: report.id, value2: report.formatVersion })}</p>
      <p>{t("文档 {value1} · 创建成员 {value2} · 源版本成员 {value3}", { value1: source.recordId, value2: report.createdBy, value3: source.versionActorMemberId })}</p></details>
    <details className={styles.trace}><summary>{t("当时已保存的原文 / 人工转录与字段")}</summary>
    <pre className={styles.original}>{source.draft.text || t("无文本 / 文件未解析")}</pre>
    <h3>{t("当时已保存的人工字段")}</h3>
    {source.draft.fields.length ? <dl className={styles.facts}>{source.draft.fields.map(field => <div key={field.id}>
      <dt>{t("{value1} · 人工填写", { value1: field.label })}</dt><dd className={styles.excerpt}>{field.value}</dd></div>)}</dl> : <p className={styles.empty}>{t("此源版本没有人工字段。")}</p>}</details>
    {snapshot.recognition && <details className={styles.trace}><summary>{t("文档识别与人工复核来源")}</summary><RecognitionDetails recognition={snapshot.recognition} /></details>}
    {snapshot.formatVersion === 3 && <AnalysisReportDetails analysis={snapshot.analysis} />}
    {source.originalFile && <details className={styles.trace}><summary>{t("原文件来源")}</summary>
      <p>{t("原文件受控引用需独立核验。需要核对原件时，请在来源区“授权取回原文件”。")}</p><p>{t("文档 {value1}", { value1: source.originalFile.recordId })}</p></details>}
  </section>;
}

function RecognitionDetails({ recognition: r }: { recognition: ReportRecognition }) {
  const t = useBusinessText(messages);
  const ids = Array.from(new Set([...r.suggestion.fields.map(field => field.id), ...r.review.fields.map(field => field.id)]));
  return <section aria-label={t("已接受的AI识别来源")}>
    <h3>{t("AI识别来源与当时人工复核")}</h3>
    <p className={styles.notice}>{r.appliesToSelectedRevision
      ? t("此AI建议已由人工接受，复核版本与选定报告源版本一致。")
      : t("历史关联：此AI建议仅在下述人工复核版本被接受；选定源版本为后续人工保存版本，未重新识别。")}</p>
    <details className={styles.trace}><summary>{t("识别来源技术追溯")}</summary><dl className={styles.facts}>
      <div><dt>{t("识别来源")}</dt><dd>{r.id}</dd></div>
      <div><dt>{t("原Run / Trace")}</dt><dd>{r.runId} / {r.traceId}</dd></div>
      <div><dt>{t("Prompt版本")}</dt><dd>{r.promptVersion}</dd></div>
    </dl></details>
    <dl className={styles.facts}>
      <div><dt>{t("识别源版本 / 人工复核版本")}</dt><dd>{r.sourceRevision} / {r.reviewedRevision}</dd></div>
      <div><dt>{t("模型建议文档类型 / 人工复核文档类型")}</dt><dd>{r.suggestion.documentType} / {r.review.documentType}</dd></div>
      <div><dt>{t("模型摘要建议")}</dt><dd className={styles.excerpt}>{r.suggestion.summary}</dd></div>
      <div><dt>{t("人工复核摘要")}</dt><dd className={styles.excerpt}>{r.review.summary || t("未填写")}</dd></div>
    </dl>
    <h3>{t("模型建议与人工值差异")}</h3>
    <dl className={styles.facts}>{ids.map(id => {
      const suggestion = r.suggestion.fields.find(field => field.id === id), review = r.review.fields.find(field => field.id === id);
      return <div key={id}><dt>{review?.label ?? suggestion?.label}</dt><dd className={styles.excerpt}>
        <p>{t("模型建议：{value1}", { value1: suggestion ? `${suggestion.label}：${suggestion.value}` : t("无此建议（人工新增）") })}</p>
        <p>{t("人工复核：{value1}", { value1: review ? `${review.label}：${review.value}` : t("未接受此字段") })}</p>
        <p>{suggestion && review && suggestion.value === review.value && suggestion.label === review.label ? t("字段一致") : t("人工复核有差异")}</p>
        {suggestion && <p>{t("原文引用：{value1} · 第 {value2} 次 · 位置 [{value3}, {value4})", { value1: suggestion.quote, value2: suggestion.occurrence, value3: suggestion.start, value4: suggestion.end })}</p>}
      </dd></div>;
    })}</dl>
  </section>;
}

function ScopedReportsPanel({ api, documentsApi, document, onExport, permissions, renderEvidence, analyses, sourceDirty, selection }: TradeReportsPanelProps) {
  const session = useMemo(() => new TradeReportsSession(api, documentsApi, document.enterpriseId, document.id, onExport, analyses,
    { revision: document.revision, selection }),
    [api, documentsApi, document.enterpriseId, document.id, document.revision, onExport, analyses, selection]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  useLayoutEffect(() => () => session.invalidate(), [session, permissions.view, permissions.operate, permissions.export, sourceDirty]);
  useEffect(() => { if (permissions.view && !sourceDirty) void session.load(); return session.invalidate; },
    [session, permissions.view, permissions.operate, permissions.export, sourceDirty]);
  return <TradeReportsView session={session} state={state} permissions={permissions} exportEnabled={!!onExport} renderEvidence={renderEvidence} analysisEnabled={!!analyses} sourceDirty={sourceDirty} />;
}

/** Pure view also lets target tests render real waiting/failure/read-only states without network I/O. */
export function TradeReportsView({ session, state, permissions, exportEnabled, renderEvidence, analysisEnabled, sourceDirty }: {
  session: TradeReportsSession; state: ReportsState; permissions: TradeReportsPanelProps["permissions"]; exportEnabled: boolean;
  renderEvidence?: TradeReportsPanelProps["renderEvidence"];
  analysisEnabled?: boolean; sourceDirty?: boolean;
}) {
  const t = useBusinessText(messages);
  const busy = !!state.busy;
  const selected = state.versions.find(version => version.revision === state.sourceRevision);
  const content = state.analysis?.review ?? state.analysis?.suggestion;
  const ready = !analysisEnabled || !!state.analysis?.suggestion;
  return <section className={`${styles.workbench} ${styles.documentStatus}`} aria-label={t("企业文档人工复核报告")} aria-busy={busy}>
    <section className={styles.card}>
      <h2>{t("保存的报告与 Word 成果")}</h2>
      <p className={styles.help}>{t("核对分析后保存报告，即可预览并下载 Word。保存不会重新分析或产生新的分析费用。")}</p>
      <p className={styles.excerpt}>{selected ? t("当前来源：已保存版本 {value1}", { value1: selected.revision }) : t("请先保存文档来源。")}
        {state.analysis && t(" · {value1}", { value1: state.analysis.review ? t("沿用已保存的分析内容") : t("分析结果已就绪") })}</p>
      {state.analysisIssue && <p role="status" className={styles.notice}>{t(savedAnalysisMessage[state.analysisIssue])}</p>}
      <div className={styles.modeSwitch}>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || !permissions.operate || !selected || sourceDirty || !ready}
          aria-label={analysisEnabled ? t("保存分析草稿与报告") : t("保存选定版本的人工复核报告")}
          onClick={() => void session.save()}>{t("保存报告")}</button>
        {state.active && <button type="button" className={styles.button} disabled={busy || !permissions.export || !exportEnabled || !session.wordAvailable()}
          onClick={() => void session.downloadWord()}>{t("下载 Word 报告")}</button>}
      </div>
      {!permissions.operate && <p className={styles.help}>{t("当前为只读；没有报告保存权限。")}</p>}
      {sourceDirty && <p role="status">{t("文档或分析有待处理内容。请先返回原步骤保存、放弃输入或继续读取原请求，再创建报告。已有报告仍可浏览。")}</p>}
      <div className={styles.documentStatus} aria-live="polite">
        {busy && <p role="status">{({ load: "正在读取当前成果…", list: "正在读取报告历史…", read: "正在读取已保存报告…", save: "正在保存报告，请等待保存完成…", export: "正在核验导出权限并取回文件…" } as const)[state.busy!]}</p>}
        {state.error && <><p className={styles.notice} role="alert">{t(state.error)}</p>
          <button type="button" className={styles.button} disabled={busy} onClick={() => void session.load()}>{t("重新读取成果")}</button></>}
        {state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.notice)}</p>}
      </div>
      {content && !state.active && <section aria-label={t("当前可保存的分析成果")}><h3>{t("报告内容预览 · 待核实")}</h3>
        <p className={styles.excerpt}>{content.summary}</p>{content.items.map(item => <div key={item.id}>
          <h4>{t(analysisKindLabel[item.kind])} · {item.title}</h4><p className={styles.excerpt}>{item.detail}</p></div>)}
        <p className={styles.help}>{t("保存后，Word 与报告预览使用同一份已保存内容。")}</p></section>}
      <details className={styles.trace}><summary>{t("版本与报告历史")}</summary>
      <label className={styles.typeInput}>{t("选择已保存源版本")}<select value={state.sourceRevision ?? ""} disabled={busy || !state.versions.length} onChange={event => session.select(Number(event.target.value))}>
          {!state.versions.length && <option value="">{t("暂无可用已保存版本")}</option>}
          {state.versions.map(version => <option key={version.revision} value={version.revision}>{t("版本 {value1} · {value2}", { value1: version.revision, value2: version.createdAt })}</option>)}
        </select>
      </label>
      {selected && <p className={styles.excerpt}>{t("选定版本 {value1} · {value2} 个人工字段 · {value3}", { value1: selected.revision, value2: selected.draft.fields.length, value3: selected.draft.text.slice(0, 160) || t("无文本 / 文件未解析") })}</p>}
      <div className={styles.modeSwitch}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void session.load()}>{t("刷新源版本与报告历史")}</button>
      </div>
      <h3>{t("人工复核报告历史")}</h3>
      {state.page.items.length ? <ul className={styles.documents}>{state.page.items.map(report => <li key={report.id}>
        <button type="button" disabled={busy} aria-pressed={state.active?.id === report.id} onClick={() => void session.open(report.id)}>
          <strong>{t("{value1} · 源版本 {value2}", { value1: report.title, value2: report.sourceRevision })}</strong>
          <small>{report.createdAt} · {report.synthetic ? t("合成资料") : t("企业资料")}</small>
        </button></li>)}</ul> : !busy && <p className={styles.empty}>{state.error ? t("报告历史尚未读取成功。") : t("当前文档尚无已保存报告。")}</p>}
      <div className={styles.footer}>
        <button type="button" className={styles.button} disabled={busy || state.page.page <= 1} onClick={() => void session.history(state.page.page - 1)}>{t("报告上一页")}</button>
        <span>{t("第 {value1} 页 · 共 {value2} 份", { value1: state.page.page, value2: state.page.total })}</span>
        <button type="button" className={styles.button} disabled={busy || state.page.page * state.page.pageSize >= state.page.total} onClick={() => void session.history(state.page.page + 1)}>{t("报告下一页")}</button>
      </div></details>
    </section>
    {state.active && <>
      {!session.wordAvailable() && <p className={styles.help}>{t("Word 下载服务尚未装配，可继续查看快照或下载 JSON。")}</p>}
      <p className={styles.help}>{t("下方预览与 Word 下载均来自同一已保存报告快照。AI 草稿仍需核实，保存不代表事实验证。")}</p>
      <h3>{t("已保存报告预览 · 源版本 {value1}", { value1: state.active.sourceRevision })}</h3>
      <TradeReportDetails report={state.active} />
      <details className={styles.trace}><summary>{t("报告来源与其他导出")}</summary>
      <button type="button" className={styles.button} disabled={busy || !permissions.export || !exportEnabled} onClick={() => void session.download()}>{t("下载选定人工复核报告 JSON")}</button>
      {!permissions.export && <p className={styles.help}>{t("当前没有导出权限；历史报告仍需每次重新核验导出资格。")}</p>}
      {renderEvidence?.(state.active)}</details>
    </>}
  </section>;
}

export function TradeReportsPanel(props: TradeReportsPanelProps) {
  const t = useBusinessText(messages);
  if (!props.permissions.view) return <p className={styles.notice} role="alert">{t("当前没有此企业文档报告的查看权限。")}</p>;
  return <ScopedReportsPanel key={`${props.sessionKey}:${props.document.enterpriseId}:${props.document.id}`} {...props} />;
}
