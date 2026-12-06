"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { fixedDecisionHistoryTitle, fixedDecisionTitle } from "./title-text";
import { metricDefinition } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

import { useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { formatOverviewTime } from "../business-overview/model";
import type { OverviewDays } from "../business-overview/types";
import { metricLabelsV2 } from "../business-overview-extension/types";
import { ShellIcon } from "../shell/Icon";
import { statusLabels } from "./model";
import { createDecisionController, type DecisionController, type DecisionState } from "./state";
import type { DecisionApi, DecisionDetail, DecisionPermissions, DecisionWord } from "./types";
import s from "./reports.module.css";

export type AnalysisReportsProps = Readonly<{
  enterprise: { id: string; name: string; synthetic?: boolean }; sessionKey: string; days: OverviewDays;
  api?: DecisionApi; permissions?: DecisionPermissions; onDownload?: (file: DecisionWord) => void;
  onDenied?: () => void;
}>;
const noPermissions: DecisionPermissions = { operate: false, export: false, execute: false, readRun: false };
const valueText = (n: number | null) => n === null ? "未接入" : n.toLocaleString("zh-CN");
function Scope({ detail }: { detail: DecisionDetail }) {
  const t = useBusinessText(messages);
  const snapshot = detail.snapshot;
  return <div className={s.scope}>
    <p>{t("保存周期：最近 {value0} 天 · 截止 ", { value0: snapshot.days })}<time dateTime={snapshot.asOf}>{formatOverviewTime(snapshot.asOf)}</time></p>
    <p><time dateTime={snapshot.from}>{formatOverviewTime(snapshot.from)}</time>{t("（含）至 ")}<time dateTime={snapshot.to}>{formatOverviewTime(snapshot.to)}</time>{t("（不含）· {value0}", { value0: snapshot.timeZone })}</p>
    <p>{t("{value0} · 企业 ", { value0: snapshot.recordVisibility === "enterprise" ? t("当前授权企业记录") : t("本人及明确分派的记录") })}<code>{snapshot.enterpriseId}</code></p>
    {snapshot.synthetic && <p className={s.testNote}>{t("合成测试报告，不代表真实业务或真实 AI 验收结果。")}</p>}
  </div>;
}

/** All facts, findings, actions and preview below come from this ONE saved detail. */
export function SavedDecision({ detail, enterpriseName }: { detail: DecisionDetail; enterpriseName: string }) {
  const t = useBusinessText(messages);
  const { question, snapshot, answer } = detail;
  const summaryId = useId(), findingsId = useId(), actionsId = useId();
  return <article className={s.paper} aria-label={t("已保存分析报告预览")}>
    <header className={s.paperHeader}>
      <div><span className={s.eyebrow}>{t("已保存报告 · 预览")}</span><h2>{fixedDecisionTitle(t, question)}</h2><p className={s.company}>{enterpriseName}</p></div>
      <span className={s.status} data-status={question.status}>{t(statusLabels[question.status])}</span>
    </header>
    <Scope detail={detail} />
    {question.status === "succeeded" && answer && <>
      <section className={s.summary} aria-labelledby={summaryId}><h3 id={summaryId}>{t("报告摘要")}</h3><p>{answer.summary}</p><a className={s.jumpLink} href={`#${actionsId}`}>{t("跳至 AI 行动建议 ↓")}</a></section>
      <section className={s.findings} aria-labelledby={findingsId}><h3 id={findingsId}>{t("重点发现")}</h3>
        <ul>{answer.observations.map(observation => <li key={observation.metricId}>
          <div className={s.evidence}><span>{t(metricLabelsV2[observation.metricId])}</span><strong>{t(valueText(observation.value))}<small>{t(" 条")}</small></strong></div>
          <p>{observation.text}</p>
        </li>)}</ul>
      </section>
      <section className={s.recommendations} aria-labelledby={actionsId}><h3 id={actionsId}>{t("AI 行动建议")}</h3><p className={s.caption}>{t("依据本次保存的事实，交由业务负责人核实和安排。")}</p>
        {answer.nextChecks.length ? <ol>{answer.nextChecks.map((check, index) => {
          const metric = snapshot.metrics.find(m => m.id === check.metricId)!;
          return <li key={`${check.metricId}-${index}`}><p>{check.text}</p><span className={s.actionEvidence}>{t("事实依据：{value0} · {value1} 条", { value0: t(metricLabelsV2[metric.id]), value1: t(valueText(metric.value)) })}</span></li>;
        })}</ol> : <p className={s.caption}>{t("本次报告未给出行动建议，可先核对下方统计口径与来源。")}</p>}
      </section>
    </>}
    {question.status === "empty" && <section className={s.empty} role="status"><h3>{t("此周期暂无授权业务记录")}</h3><p>{t("已保存八项零值统计，未调用 AI。可下载空数据报告留存，或切换周期后明确生成。")}</p></section>}
    {(question.status === "queued" || question.status === "running") && <section className={s.empty} role="status"><h3>{question.status === "queued" ? t("报告正在排队") : t("正在分析已保存的业务事实")}</h3><p>{t("本页不会自动重发生成。稍后点击“同步原报告”读取原 Run 的处理结果，也可从历史继续查看。")}</p></section>}
    {question.status === "failed" && <section className={s.empty} role="status"><h3>{t("这份报告尚未生成成功")}</h3><p>{t("已保留原报告和统计快照。点击“同步原报告”恢复原 Run；新建报告需要另行明确操作。")}</p>{question.errorCode && <p className={s.caption}>{t("错误代码：")}<code>{question.errorCode}</code></p>}</section>}
    <details className={s.preview}>
      <summary>{t("完整报告依据 · 八项统计、口径与来源")}</summary>
      <p className={s.caption}>{t("以下为这份已保存报告的统计，不随当前概览刷新。各项独立计数，不加总父子实体，不推算转化、营收或增长。")}</p>
      <dl className={s.metricDefinitions}>{snapshot.metrics.map(metric => <div key={metric.id}>
        <dt>{t(metricLabelsV2[metric.id])}<strong>{t("{value0} 条", { value0: t(valueText(metric.value)) })}</strong></dt><dd>{metricDefinition(t, metric)}<small>{t("时间字段：{value0} · 去重字段：{value1}", { value0: metric.timeField, value1: metric.dedupKey })}</small></dd>
      </div>)}</dl>
      <h3>{t("保存的来源摘要")}</h3>
      {snapshot.sources.length ? <ul className={s.sources}>{snapshot.sources.map(row => <li key={`${row.metricId}:${row.id}`}><span>{t(metricLabelsV2[row.metricId])} · {row.title}</span><code>{row.recordId}</code></li>)}</ul>
        : <p className={s.caption}>{t("此快照没有来源摘要。")}</p>}
      <p className={s.caption}>{t("仅列出保存的来源摘要；下载前由服务端重新核验全部保存来源的当前授权。")}</p>
    </details>
    <footer className={s.paperFooter}>{t("报告 ID：")}<code>{question.id}</code>{t(" · 保存于 ")}<time dateTime={question.createdAt}>{formatOverviewTime(question.createdAt)}</time><p>{t("数量仅反映授权范围内的处理记录。AI 叙述与建议需人工核实，不构成成交、因果或合规结论。")}</p></footer>
  </article>;
}

export function AnalysisReportsView({ props, state, controller }: { props: AnalysisReportsProps; state: DecisionState; controller: DecisionController }) {
  const t = useBusinessText(messages);
  const permissions = props.permissions ?? noPermissions, busy = !!state.pending, d = state.detail;
  const generateReason = !permissions.operate ? t("缺少报告操作权限") : !permissions.execute ? t("缺少 AI 执行权限") : !permissions.readRun ? t("缺少 AI Run 读取权限") : null;
  const downloadReason = !permissions.export ? t("缺少报告导出权限") : !props.onDownload ? t("授权文件下载入口尚未接入") : !d || !["succeeded", "empty"].includes(d.question.status) ? t("报告完成或保存为空数据后可下载") : null;
  const titleId = useId();
  return <section className={s.reports} aria-labelledby={titleId} aria-busy={busy}>
    <header className={s.toolbar}>
      <div><h2 id={titleId}>{t("把业务事实，变成下一步行动")}</h2><p>{t("最近 {value0} 天 · 仅分析当前企业、当前账号可见的记录", { value0: state.days })}</p></div>
      <div className={s.buttons}>
        {state.binding?.recordId ? <button type="button" disabled={busy || state.denied || !!generateReason} title={generateReason ?? t("释放当前请求绑定，下一次生成将另建报告")} onClick={() => controller.prepareNew()}>{t("另建一份报告")}</button>
          : <button type="button" className={s.primary} disabled={busy || state.denied || !!generateReason} title={generateReason ?? t("明确发起一次分析；重复点击不会另建请求")} onClick={() => void controller.submit()}><ShellIcon name="analysis" />{state.binding ? t("恢复原请求") : t("生成分析报告")}</button>}
        {state.binding && !state.binding.recordId && !busy && <button type="button" disabled={state.denied || !!generateReason} onClick={() => controller.prepareNew()}>{t("放弃绑定，准备另建")}</button>}
        {d && <button type="button" className={s.primary} disabled={busy || state.denied || !!downloadReason} title={downloadReason ?? t("重核原报告全部来源授权后下载，不调用 AI")} onClick={() => void controller.download()}>{state.pending === "word" ? t("正在核验下载…") : t("下载 Word 报告")}</button>}
      </div>
    </header>
    <p className={s.explicit}>{t("只有点击“生成分析报告”才会新建分析请求；浏览历史、切换周期和下载不会调用 AI。")}</p>
    {generateReason && <p className={s.permission} role="note">{t("{value0}，可阅读已有授权报告。请联系管理员核验所需权限。", { value0: generateReason })}</p>}
    {localizeMessage(t, state.error) && <p className={s.error} role="alert">{localizeMessage(t, state.error)}</p>}
    {localizeMessage(t, state.notice) && <p className={s.notice} role="status">{localizeMessage(t, state.notice)}</p>}
    {busy && <p className={s.notice} role="status">{({ create: t("正在提交这一次分析请求，请勿重复发起…"), history: t("正在读取报告历史…"), detail: t("正在读取选定报告…"), refresh: t("正在同步原报告…"), word: t("正在重新核验原报告来源与下载权限…") })[state.pending!]}</p>}
    {!state.denied && <div className={s.layout}>
      <div className={s.reading}>
        {d && d.question.days !== state.days && <p className={s.mismatch} role="note">{t("正在查看已保存的 {value0} 天报告；当前生成周期与下方当前统计为 {value1} 天。预览和下载均使用这份 {value2} 天报告的原快照。", { value0: d.question.days, value1: state.days, value2: d.question.days })}</p>}
        {d ? <>
          <div className={s.savedActions}><span>{t("已保存结果，刷新概览不会改写")}</span><button type="button" disabled={busy || !!generateReason} title={generateReason ?? t("只同步这份报告的原 Run")} onClick={() => void controller.refresh()}>{t("同步原报告")}</button></div>
          <SavedDecision detail={d} enterpriseName={props.enterprise.name} />
          {downloadReason && <p className={s.caption}>{downloadReason}。</p>}
        </> : <div className={s.placeholder} role="status"><ShellIcon name="analysis" /><h3>{state.binding ? t("原请求已保留，等待恢复") : t("从一份有依据的报告开始")}</h3><p>{state.binding ? t("可恢复同一请求，也可选择历史报告。切换回原周期仍会保留请求键。") : t("选择周期并生成报告，或从历史选择已保存结果。报告会保留摘要、重点发现、行动建议和当时的统计口径。")}</p><span>{t("未生成前不展示 AI 内容。")}</span></div>}
      </div>
      <aside className={s.history} aria-label={t("已保存报告历史")}>
        <header><div><h3>{t("报告历史")}</h3><p>{t("当前企业 · 全部周期")}</p></div><button type="button" disabled={busy} onClick={() => void controller.page(1)}>{t("刷新历史")}</button></header>
        {!state.history && !busy && <p className={s.caption}>{t("历史尚未载入，点击刷新重试。")}</p>}
        {state.history?.items.length === 0 && <p className={s.caption}>{t("还没有保存的分析报告。选择周期后点击生成。")}</p>}
        <ul>{state.history?.items.map(row => <li key={row.id}><button type="button" disabled={busy} aria-current={d?.question.id === row.id ? "true" : undefined} onClick={() => void controller.open(row.id)}>
          <span className={s.historyTitle}>{fixedDecisionHistoryTitle(t, row)}<span className={s.historyStatus} data-status={row.status}>{t(statusLabels[row.status])}</span></span>
          <time dateTime={row.createdAt}>{formatOverviewTime(row.createdAt)}</time><code>{row.id}</code>
        </button></li>)}</ul>
        {state.history && <nav className={s.pagination} aria-label={t("报告历史分页")}><button type="button" disabled={busy || state.history.page <= 1} onClick={() => void controller.page(state.history!.page - 1)}>{t("上一页")}</button><span>{state.history.page} / {Math.max(1, Math.ceil(state.history.total / state.history.pageSize))}</span><button type="button" disabled={busy || state.history.page * state.history.pageSize >= state.history.total} onClick={() => void controller.page(state.history!.page + 1)}>{t("下一页")}</button></nav>}
      </aside>
    </div>}
  </section>;
}

function ReportSession(props: AnalysisReportsProps & { api: DecisionApi }) {
  const onDenied = props.onDenied;
  const [controller] = useState(() => createDecisionController({ api: props.api, enterpriseId: props.enterprise.id, synthetic: props.enterprise.synthetic,
    days: props.days, permissions: props.permissions ?? noPermissions, onDownload: props.onDownload }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useLayoutEffect(() => { controller.selectDays(props.days); }, [controller, props.days]);
  useLayoutEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useLayoutEffect(() => { controller.setOnDownload(props.onDownload); }, [controller, props.onDownload]);
  useLayoutEffect(() => { if (state.denied) onDenied?.(); }, [state.denied, onDenied]);
  return <AnalysisReportsView props={props} state={state} controller={controller} />;
}

export function AnalysisReports(props: AnalysisReportsProps) {
  const t = useBusinessText(messages);
  if (!props.api) return <section className={s.reports} aria-label={t("分析报告服务尚未接入")}><div className={s.unavailable}><ShellIcon name="analysis" /><div><h2>{t("分析报告服务尚未接入")}</h2><p>{t("当前页面未连接生成与报告下载服务。下方仍可阅读已有授权统计和记录明细；接入服务后可明确生成分析报告。")}</p><button type="button" disabled>{t("生成分析报告")}</button></div></div></section>;
  const p = props.permissions ?? noPermissions;
  return <ReportSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, p.operate, p.export, p.execute, p.readRun, !!props.onDownload])} {...props} api={props.api} />;
}
