"use client";

import { AiProgress, modelCompletedStages } from "../../ai-progress/ai-progress";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { TradeReportDetails } from "../trade-reports-panel";
import { analysisKindLabel } from "./details";
import { analysisInputIssue } from "./source";
import { createAnalysisController, type AnalysisController, type AnalysisState } from "./state";
import type { AnalysisPanelProps, AnalysisReviewVersion } from "./types";
import styles from "../trade-workbench.module.css";
import local from "./analysis.module.css";

const statusLabel = { queued: "等待分析", running: "正在分析", succeeded: "AI 已返回结果", failed: "分析执行失败", unknown: "结果尚未确认（可能已计费）" };
function SavedReview({ review, view }: { review: AnalysisReviewVersion; view?: AnalysisPanelProps["view"] }) {
  return <section aria-label="已保存人工分析版本">
    <h3>已保存人工版本 {review.revision}</h3>
    <p>{review.confirmedAt}</p><details className={styles.trace}><summary>人工版本追溯</summary><p>确认成员 {review.confirmedBy}</p></details>
    <p className={styles.excerpt}>{review.summary || "未填写摘要"}</p>
    {review.items.filter(item => !view || (view === "risk" ? item.kind !== "business-background" && item.kind !== "business-value" : item.kind === "business-background" || item.kind === "business-value")).map(item => <div className={local.item} key={item.id}><h4>{analysisKindLabel[item.kind]} · 待核实 · {item.title}</h4>
      <p className={styles.excerpt}>{item.detail}</p></div>)}
  </section>;
}

/** Pure view for target SSR state checks. The controller owns no browser or document writes. */
export function AnalysisView({ controller, state, ...props }: AnalysisPanelProps & { controller: AnalysisController; state: AnalysisState }) {
  const { document, enterprise, permissions, executeAllowed, readRunAllowed, api } = props;
  if (!permissions.view) return <p className={styles.notice} role="alert">当前没有此企业贸易分析的查看权限。</p>;
  if (!document) return <section className={styles.card}><h2>贸易分析建议</h2><p>请先选择已保存的贸易文档。</p></section>;
  const busy = !!state.pending, detail = state.detail, row = detail?.analysis, editor = state.editor;
  const issue = analysisInputIssue(document.draft), review = state.selectedReview ?? detail?.review;
  const riskView = props.view === "risk";
  const invalidOutput = !!row?.parseErrorCode;
  const hasResult = row?.status === "succeeded" && !!detail?.suggestion && !invalidOutput;
  const resultContent = detail?.review ?? detail?.suggestion;
  const stoppedDetail = invalidOutput ? riskView ? "本次分析的原文引用未通过核对，处理已结束。请回“经营分析”重新分析此文档；原记录和消耗保留。"
    : "AI 已返回结果，但原文引用未通过核对，本次分析已停止。请点击“重新分析此文档”重试；可能产生费用，原记录和消耗保留。"
    : row?.status === "unknown" ? "本次执行结果尚未确认，处理已暂停，费用可能已发生。请先核对原请求。"
      : "本次分析执行失败，处理已结束。请查看原因并选择恢复原请求或明确重新分析。";
  const visible = (kind: string) => !props.view || (riskView ? kind !== "business-background" && kind !== "business-value" : row?.promptVersion === "itrade-trade-analysis/v1" ? kind !== "logistics-check" : kind === "business-background" || kind === "business-value");
  const editable = !!detail?.suggestion && row?.status === "succeeded" && !row.parseErrorCode && permissions.operate && !busy;
  const setItem = (index: number, key: "title" | "detail", value: string) => {
    if (editor) controller.edit({ ...editor, items: editor.items.map((item, position) => position === index ? { ...item, [key]: value } : item) });
  };
  return <section className={`${styles.card} ${local.panel}`} aria-label="贸易分析建议与人工确认" aria-busy={busy}>
    {(busy || row && !hasResult) && <AiProgress completedStages={modelCompletedStages(row?.status, !!detail?.suggestion)}
      detail={invalidOutput || row?.status === "unknown" || row?.status === "failed" ? stoppedDetail : undefined}
      phase={row?.status === "succeeded" && detail?.suggestion ? "complete" : row?.status === "unknown" || row?.status === "failed" || invalidOutput ? "error" : row?.status === "running" ? "generating" : row?.status === "queued" ? "queued" : "preparing"} />}
    <h2>{riskView ? "合规与物流风险提示" : "AI 经营分析"}</h2>
    {riskView && <p className={styles.help}>经营分析与风险识别使用同一次结果，无需再次分析。没有条目不表示没有风险。</p>}
    <p className={styles.help}>{enterprise.name} · {document.synthetic ? "合成资料" : "企业资料"}。仅分析已保存版本；待人工核实，不构成合规结论。</p>
    <p className={styles.help}>文档版本 {detail?.source.revision ?? document.revision} · {hasResult ? "结果已就绪，下一步可核对风险并保存报告。" : "分析完成后可查看风险、保存报告并下载 Word。"}</p>
    {issue && <p role="alert">{issue}</p>}
    {!executeAllowed && <p role="alert">当前账号缺少模型执行权限。</p>}
    {!readRunAllowed && <p role="alert">当前账号缺少模型运行读取权限。</p>}
    {!permissions.operate && <p role="status">当前为只读，可读取分析和已保存人工版本。</p>}
    <div className={styles.modeSwitch} hidden={riskView || hasResult}>
      <button type="button" hidden={riskView} className={`${styles.button} ${!state.dirty ? styles.primary : ""}`} disabled={busy || !permissions.operate || !executeAllowed || !readRunAllowed || !!issue || state.dirty || state.conflict}
        aria-label={invalidOutput ? "重新分析此文档（可能产生费用）" : state.uncertain || row ? "继续原分析请求" : "新建一次贸易分析（可能计费）"}
        onClick={() => void (invalidOutput ? controller.newRequest() : controller.submit())}>{invalidOutput ? "重新分析此文档（可能产生费用）" : state.uncertain || row ? "继续原分析请求" : "开始经营分析与风险识别"}</button>
      {(state.uncertain || state.conflict || row?.status === "failed" || row?.status === "unknown") && <button type="button" hidden={riskView} className={styles.button}
        disabled={busy || !permissions.operate || !executeAllowed || !readRunAllowed || !!issue || state.dirty}
        onClick={() => void controller.newRequest()}>明确另建一次分析（可能重复计费）</button>}
    </div>
    {!hasResult && row && <p className={styles.help}>继续读取使用同一请求，不会另建付费分析。</p>}
    {riskView && !row && !busy && <p className={styles.empty}>请先到经营分析完成分析，再查看同一结果中的风险提示。</p>}
    <div aria-live="polite">{busy && <p role="status">{state.pending === "review" || state.pending === "report" ? "正在等待保存完成…" : "正在读取分析结果…"}</p>}
      {state.error && <p className={styles.notice} role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}</div>
    <details className={styles.trace}><summary>分析历史与保存版本</summary>
    <div className={styles.modeSwitch}><button type="button" className={styles.button} aria-label="读取贸易分析历史" disabled={busy} onClick={() => void controller.list(1)}>读取分析历史</button>
      <button type="button" className={styles.button} disabled={busy || invalidOutput || !row?.requestedByCurrentMember || !permissions.operate || !executeAllowed || !readRunAllowed}
        aria-label="同步当前分析的原 Run 结果" onClick={() => void controller.refresh()}>{invalidOutput ? "原结果已核对" : "继续读取当前分析"}</button>
      {hasResult && !riskView && <button type="button" className={styles.button} disabled={busy || !permissions.operate || !executeAllowed || !readRunAllowed || !!issue || state.dirty}
        onClick={() => void controller.newRequest()}>重新分析此文档（可能产生费用）</button>}</div>
    {state.page.items.length ? <ul className={styles.documents}>{state.page.items.map(item => <li key={item.id}>
      <button type="button" disabled={busy || (state.dirty && row?.id !== item.id)} aria-label={`查看分析 ${item.id}，源版本 ${item.sourceRevision}`} aria-pressed={row?.id === item.id} onClick={() => void controller.open(item.id)}>
        <strong>源版本 {item.sourceRevision} · {item.parseErrorCode ? "引用核对未通过" : item.status ? statusLabel[item.status] : "待恢复分析"}</strong>
        <small>{item.createdAt} · 人工版本 {item.reviewRevision} · {item.sourceIsCurrent ? "当前源" : "历史源"}</small>
      </button></li>)}</ul> : !busy && <p>{state.error ? "分析历史尚未读取成功。" : "当前文档尚无已保存分析。"}</p>}
    <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.page.page <= 1} onClick={() => void controller.list(state.page.page - 1)}>分析上一页</button>
      <span>第 {state.page.page} 页 · 共 {state.page.total} 次</span><button type="button" className={styles.button}
        disabled={busy || state.page.page * state.page.pageSize >= state.page.total} onClick={() => void controller.list(state.page.page + 1)}>分析下一页</button></div></details>
    {detail && row && <>
      <details className={styles.trace}><summary>查看分析原文 · 版本 {detail.source.revision}</summary>
      {(!row.sourceIsCurrent || row.sourceRevision !== document.revision) && <p role="status">此分析绑定历史源版本；不会覆盖当前文档或其他人工版本。</p>}
      <pre className={styles.original}>{detail.source.draft.text}</pre>
      <dl className={styles.facts}>{detail.source.draft.fields.map(field => <div key={field.id}><dt>{field.label} · 已保存字段</dt><dd>{field.value}</dd></div>)}</dl></details>
      <details className={styles.trace}><summary>分析技术追溯</summary><p>分析记录 {row.id} · 原 Run {row.runId ?? "待绑定"} · Trace {detail.traceId ?? "尚未取得"} · {row.promptVersion}</p>
        <p>固定条目 {detail.suggestion?.items.map(item => item.id).join("、") || "尚无可用建议"}</p></details>
      <p>{invalidOutput ? "本次分析需要重新生成" : row.status ? statusLabel[row.status] : "分析请求已保存，正在等待读取结果"}</p>
      {invalidOutput && <p role="alert">原文引用核对未通过，本次结果未采用。请使用明确的重新分析入口；原记录仍保留在历史中。</p>}
      {row.status === "failed" && <p role="alert">本次分析未完成。请核对原文与运行配置后再明确重试；系统不会自动另建付费请求。</p>}
      {row.status === "unknown" && <p role="alert">本次结果不能确认，可能已产生费用。请继续读取当前请求或联系管理员核查。</p>}
      {row.status === "succeeded" && !detail.suggestion && !row.parseErrorCode && <p>分析已返回，但内容尚未核对完成。请继续读取原分析请求。</p>}
      {detail.suggestion && resultContent && <section aria-label="不可变模型分析建议"><h3>{riskView ? "风险识别结果" : "经营分析结果"} · 待人工核实</h3><p className={styles.excerpt}>{resultContent.summary}</p>
        {riskView && !detail.suggestion.items.some(item => visible(item.kind)) && <p className={styles.empty}>此分析没有物流核对条目。请结合原文人工核查；这不表示没有风险。</p>}
        {detail.suggestion.items.filter(item => visible(item.kind)).map(item => <div className={local.item} key={item.id}>
          <h4>{analysisKindLabel[item.kind]} · 待核实 · {resultContent.items.find(saved => saved.id === item.id)?.title}</h4>
          <p className={styles.excerpt}>{resultContent.items.find(saved => saved.id === item.id)?.detail}</p>
          <details className={styles.trace}><summary>原文依据</summary><blockquote>{item.quote}</blockquote><small>原文位置 [{item.start}, {item.end}) · 第 {item.occurrence} 处</small></details>
        </div>)}</section>}
      <details className={styles.trace}><summary>编辑分析内容与保存版本</summary>{editor && <details className={styles.trace}><summary>编辑分析草稿</summary><fieldset disabled={!editable}><legend>保存草稿内容 · 下次版本 {row.reviewRevision + 1}</legend>
        <label>人工摘要<textarea aria-label="人工分析摘要" maxLength={1200} value={editor.summary} onChange={event => controller.edit({ ...editor, summary: event.target.value })} /></label>
        {editor.items.map((item, index) => <div className={local.item} key={item.id} hidden={!visible(item.kind)}>
          <p>{analysisKindLabel[item.kind]} · 待核实</p>
          <label>条目标题<input aria-label={`人工分析条目标题 ${item.id}`} maxLength={120} value={item.title} onChange={event => setItem(index, "title", event.target.value)} /></label>
          <label>人工核对说明<textarea aria-label={`人工分析核对说明 ${item.id}`} maxLength={500} value={item.detail} onChange={event => setItem(index, "detail", event.target.value)} /></label>
        </div>)}
      </fieldset></details>}
      {editor && <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!editable || !api.createReport || state.conflict}
        onClick={() => void controller.saveReport()}>保存分析草稿并生成报告</button>}
      <div className={styles.modeSwitch}><button type="button" className={`${styles.button} ${riskView || state.dirty ? styles.primary : ""}`} aria-label="确认并追加人工分析版本" disabled={!editable || state.conflict} onClick={() => void controller.save()}>确认并追加人工版本</button>
        <button type="button" className={styles.button} disabled={busy || !state.dirty} onClick={controller.discard}>放弃本页未保存人工输入</button>
        <button type="button" className={styles.button} aria-label="读取最新分析并保留未保存输入" disabled={busy} onClick={() => void controller.open(row.id)}>读取最新分析（保留输入）</button>
        <button type="button" className={styles.button} disabled={busy || !row.reviewRevision} onClick={() => void controller.reviews()}>读取人工保存版本历史</button></div>
      {state.dirty && <p role="status">本页人工输入尚未保存。读取历史版本不会替换此输入。</p>}
      {state.reviewPage.items.length > 0 && <section aria-label="人工分析版本历史"><ul className={styles.documents}>{state.reviewPage.items.map(item => <li key={item.revision}>
        <button type="button" disabled={busy} aria-label={`查看已保存人工分析版本 ${item.revision}`} aria-pressed={review?.revision === item.revision} onClick={() => void controller.reviewVersion(item.revision)}>
          人工版本 {item.revision} · {item.confirmedBy} · {item.confirmedAt}</button></li>)}</ul>
        <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.reviewPage.page <= 1} onClick={() => void controller.reviews(state.reviewPage.page - 1)}>人工版本上一页</button>
          <span>共 {state.reviewPage.total} 个人工版本</span><button type="button" className={styles.button} disabled={busy || state.reviewPage.page * state.reviewPage.pageSize >= state.reviewPage.total}
            onClick={() => void controller.reviews(state.reviewPage.page + 1)}>人工版本下一页</button></div>
      </section>}
      {review && <><SavedReview review={review} view={props.view} /><button type="button" className={styles.button}
        aria-label={`保存人工分析版本 ${review.revision} 的贸易分析建议报告`} disabled={busy || !permissions.operate || !api.createReport || state.dirty} onClick={() => void controller.report()}>保存人工版本 {review.revision} 的贸易分析建议报告</button>
        {!api.createReport && <p>原报告服务尚未接入，当前不能保存分析报告。</p>}
      </>}</details>
    </>}
    {state.report && <TradeReportDetails report={state.report} />}
  </section>;
}

function ScopedAnalysisPanel(props: AnalysisPanelProps & { document: NonNullable<AnalysisPanelProps["document"]> }) {
  const { api, document, enterprise, permissions, executeAllowed, readRunAllowed, onReportCreated, onActivityChange } = props;
  const [controller] = useState(() => createAnalysisController({ api, document, enterpriseId: enterprise.id, onReportCreated,
    access: { view: permissions.view, operate: permissions.operate, execute: executeAllowed, readRun: readRunAllowed } }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const selectionEnterprise = state.detail?.analysis.enterpriseId, selectionRecord = state.detail?.analysis.recordId;
  const selectionSource = state.detail?.analysis.sourceRevision, selectionId = state.detail?.analysis.id;
  const onSelectionChange = props.onSelectionChange;
  useLayoutEffect(() => {
    if (selectionEnterprise && selectionRecord && selectionSource && selectionId) onSelectionChange?.({ enterpriseId: selectionEnterprise,
      recordId: selectionRecord, sourceRevision: selectionSource, analysisId: selectionId });
  }, [onSelectionChange, selectionEnterprise, selectionRecord, selectionSource, selectionId]);
  useLayoutEffect(() => { onActivityChange?.({ dirty: state.dirty, busy: !!state.pending, uncertain: state.uncertain }); },
    [onActivityChange, state.dirty, state.pending, state.uncertain]);
  useLayoutEffect(() => () => { onActivityChange?.({ dirty: false, busy: false }); }, [onActivityChange]);
  useEffect(() => controller.update(document, { view: permissions.view, operate: permissions.operate, execute: executeAllowed, readRun: readRunAllowed }, api),
    [controller, api, document, permissions.view, permissions.operate, executeAllowed, readRunAllowed]);
  useEffect(() => { void controller.start(); return controller.dispose; }, [controller]);
  return <AnalysisView {...props} controller={controller} state={state} />;
}
export function AnalysisPanel(props: AnalysisPanelProps) {
  if (!props.permissions.view) return <p className={styles.notice} role="alert">当前没有此企业贸易分析的查看权限。</p>;
  if (!props.document) return <section className={styles.card}><h2>贸易分析建议</h2><p>请先选择已保存的贸易文档。</p></section>;
  return <ScopedAnalysisPanel key={`${props.sessionKey}:${props.enterprise.id}:${props.document.id}`} {...props} document={props.document} />;
}
