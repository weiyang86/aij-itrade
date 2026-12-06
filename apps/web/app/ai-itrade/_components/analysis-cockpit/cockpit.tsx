"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { metricDefinition, metricReason } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnalysisReports } from "../analysis-reports/reports";
import { formatOverviewTime } from "../business-overview/model";
import type { OverviewDays } from "../business-overview/types";
import { createBusinessOverviewControllerV2, type BusinessOverviewControllerV2 } from "../business-overview-extension/state";
import { metricLabelsV2, type BusinessOverviewSnapshotV2, type MetricIdV2 } from "../business-overview-extension/types";
import { ShellIcon } from "../shell/Icon";
import { countText } from "./charts";
import type { AnalysisCockpitProps } from "./types";
import s from "./cockpit.module.css";

type State = ReturnType<BusinessOverviewControllerV2["getSnapshot"]>;
type DialogKind = "definitions" | "details" | null;
const visibilitySubscribe = (notify: () => void) => {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
};
const isVisible = () => document.visibilityState === "visible";
const serverVisible = () => false;

function Modal({ title, onDismiss, children }: { title: string; onDismiss: () => void; children: ReactNode }) {
  const t = useBusinessText(messages);
  const ref = useRef<HTMLDialogElement>(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return <dialog className={s.dialog} ref={ref} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onDismiss(); }}>
    <header className={s.dialogHeading}><h2 id={titleId}>{title}</h2><button type="button" onClick={onDismiss}>{t("关闭")}</button></header>
    <div className={s.dialogBody}>{children}</div>
  </dialog>;
}

function Range({ overview }: { overview: BusinessOverviewSnapshotV2 }) {
  const t = useBusinessText(messages);
  return <div className={s.range}>
    <p>{t("统计范围：")}<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>{t("（含）至 ")}<time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>{t("（不含）")}<span> · [from,to)</span></p>
    <p>{t("显示时区：{value0} · 记录范围：{value1}", { value0: overview.timeZone, value1: overview.recordVisibility === "enterprise" ? t("当前授权企业记录") : t("本人及明确分派的记录") })}</p>
    {overview.synthetic && <p className={s.synthetic} role="note">{t("合成测试数据，不代表真实业务统计。")}</p>}
  </div>;
}

export function AnalysisRecordDetails({ props, state, controller }: { props: AnalysisCockpitProps; state: State; controller: BusinessOverviewControllerV2 }) {
  const t = useBusinessText(messages);
  const selected = state.overview?.metrics.find(metric => metric.id === state.selectedMetric), details = state.details;
  return <>
    {selected && <><p className={s.definitionText}>{metricDefinition(t, selected)}</p><p className={s.footnote}>{t("时间字段：{value0} · 去重字段：{value1}", { value0: selected.timeField, value1: selected.dedupKey })}</p></>}
    {state.overview && <Range overview={state.overview} />}
    {state.pending === "details" && <p role="status">{t("正在加载第 {value0} 页记录…", { value0: state.requestedPage })}</p>}
    {localizeMessage(t, state.error) && <p className={s.error} role="alert">{localizeMessage(t, state.error)}</p>}
    {selected && !state.pending && !details && <button type="button" disabled={state.denied} onClick={() => void controller.page()}>{t("重读明细")}</button>}
    {details && <>
      <p className={s.detailCount}>{t("共 {value0} 条 · 每页 {value1} 条。每次请求重新核验权限与记录状态。", { value0: details.total.toLocaleString("zh-CN"), value1: details.pageSize })}</p>
      {details.items.length === 0 ? <p className={s.chartState} role="status">{t("此范围内暂无可见记录")}</p> : <div className={s.tableScroll} role="region" aria-label={t("指标记录明细表")} tabIndex={0}>
        <table><thead><tr><th scope="col">{t("记录")}</th><th scope="col">{t("创建时间 / 记录 ID")}</th><th scope="col">{t("操作")}</th></tr></thead>
          <tbody>{details.items.map(row => <tr key={row.id}><td>{row.title}{"status" in row && <small>{row.status}</small>}</td>
            <td><time dateTime={row.createdAt}>{formatOverviewTime(row.createdAt)}</time><code>{row.id}</code></td>
            <td><button type="button" disabled={!props.onOpenRecord || !!state.pending}
              title={props.onOpenRecord ? t("打开当前授权记录") : t("记录打开入口尚未接入")}
              aria-label={t("打开记录：{value0}", { value0: row.title })} onClick={() => controller.open(row.id)}>{t("打开记录")}</button></td></tr>)}</tbody>
        </table>
      </div>}
      <nav className={s.pagination} aria-label={t("指标明细分页")}>
        <button type="button" disabled={!!state.pending || details.page <= 1} onClick={() => void controller.page(details.page - 1)}>{t("上一页")}</button>
        <span aria-live="polite">{t("第 {value0} 页 / {value1} 页", { value0: details.page, value1: Math.max(1, Math.ceil(details.total / details.pageSize)) })}</span>
        <button type="button" disabled={!!state.pending || details.page * details.pageSize >= details.total} onClick={() => void controller.page(details.page + 1)}>{t("下一页")}</button>
      </nav>
    </>}
  </>;
}

/** Also exported for SSR checks against the original controller's validated state. */
export function AnalysisCockpitView({ props, state, controller }: {
  props: AnalysisCockpitProps; state: State; controller: BusinessOverviewControllerV2;
}) {
  const t = useBusinessText(messages);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [decisionDenied, setDecisionDenied] = useState(false);
  const visible = useSyncExternalStore(visibilitySubscribe, isVisible, serverVisible);
  const denied = state.denied || decisionDenied, overview = denied ? null : state.overview;
  const selected = overview?.metrics.find(metric => metric.id === state.selectedMetric), overviewId = useId();
  const denyDecision = useCallback(() => { controller.dispose(); setDecisionDenied(true); setDialog(null); }, [controller]);
  const selectMetric = (id: MetricIdV2) => { setDialog("details"); void controller.selectMetric(id); };
  const refresh = (days?: OverviewDays) => { setDialog(null); void controller.refresh(days); };
  return <section className={s.cockpit} aria-label={t("AI 分析决策")} data-motion={visible ? "running" : "paused"}>
    <header className={s.hero}>
      <div className={s.heroCopy}>
        <div className={s.source}>{t("AI-iTrade · 业务综合分析")}</div>
        <h1>{t("AI 分析决策")}</h1>
        <p>{t("先读结论，再核实依据，为下一步业务行动提供参考。")}</p>
        <div className={s.enterprise} title={props.enterprise?.id}>{props.enterprise?.name ?? t("未选择企业")}</div>
      </div>
      <label className={s.dateControl}><span>{t("生成与当前统计周期")}</span><select aria-label={t("生成与当前统计周期")} value={state.days} disabled={denied} onChange={event => refresh(Number(event.target.value) as OverviewDays)}>
        {([7, 30, 90] as const).map(days => <option key={days} value={days}>{t("最近 {value0} 天", { value0: days })}</option>)}
      </select></label>
    </header>
    {denied ? <p className={s.error} role="alert">{localizeMessage(t, state.error) ?? t("企业、报告或来源授权已失效。已清空本页结果，请重新核验权限。")}</p>
      : props.enterprise && <AnalysisReports enterprise={props.enterprise} sessionKey={props.sessionKey} days={state.days} api={props.decisions}
        permissions={props.decisionPermissions} onDownload={props.onDecisionDownload} onDenied={denyDecision} />}
    <section className={s.overview} aria-labelledby={overviewId} aria-busy={!!state.pending}>
      <header className={s.sectionHeading}><div><h2 id={overviewId}><ShellIcon name="analysis" />{t("当前业务事实")}</h2>
        <p className={s.evidenceHint}>{t("独立八项统计，供核对当前记录；已保存报告使用生成时的原快照。")}</p></div><div className={s.actions}>
        <button type="button" disabled={!overview} onClick={() => setDialog("definitions")}>{t("指标口径")}</button>
        <button type="button" disabled={!!state.pending || denied} onClick={() => refresh()}>{t("刷新概览")}</button>
      </div></header>
      {!denied && localizeMessage(t, state.error) && <p className={s.error} role="alert">{localizeMessage(t, state.error)}</p>}
      {!denied && state.pending === "overview" && <div className={s.loading} role="status">{t("正在加载当前企业的业务处理数据…")}</div>}
      {!overview && !state.pending && !localizeMessage(t, state.error) && !denied && <p className={s.chartState} role="status">{t("统计尚未加载，请刷新概览。")}</p>}
      {overview && <>
        <p className={s.currentCutoff}>{t("当前统计 · 最近 {value0} 天 · 截止 ", { value0: overview.days })}<time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time></p>
        <div className={s.metrics}>{overview.metrics.map(metric => <article className={s.metric} key={metric.id}>
          <button type="button" disabled={metric.status !== "ready"} aria-pressed={state.selectedMetric === metric.id}
            aria-label={t("{value0}：{value1}，{value2}", { value0: t(metricLabelsV2[metric.id]), value1: t(countText(metric.value)), value2: metric.status === "ready" ? t("查看明细") : t("暂不可用") })}
            onClick={() => selectMetric(metric.id)}>
            <span className={s.metricLabel}>{t(metricLabelsV2[metric.id])}</span><strong>{t(countText(metric.value))}</strong>
            <small>{metric.status === "ready" ? t("查看明细 →") : metricReason(t, metric.reason) ?? t("该项统计尚未接入")}</small>
          </button>
        </article>)}</div>
        {overview.metrics.some(metric => metric.status === "unavailable") && <p className={s.footnote}>{t("部分统计未接入，不将缺失项视为零。")}</p>}
        {overview.metrics.every(metric => metric.status === "ready" && metric.value === 0) && <p className={s.footnote}>{t("当前范围内八项记录均为 0；选择其他周期或保存空数据报告。")}</p>}
        <details className={s.currentScope}><summary>{t("当前统计范围与说明")}</summary><Range overview={overview} />
          <p className={s.footnote}>{t("各项独立计数，可能含父子记录，不作加总或转化推算。发布记录包含已撤回，不代表当前有效链接；线索记录不代表唯一客户或成交。")}</p></details>
      </>}
    </section>
    {!denied && <details className={s.questions}><summary>{t("按固定问题继续核实 · AI 经营问数")}</summary><div>{props.questions}</div></details>}
    {!denied && (props.onOpenRag || props.onOpenLakehouse) && <nav className={s.related} aria-label={t("分析相关资料")}>
      {props.onOpenRag && <button type="button" onClick={props.onOpenRag}><ShellIcon name="knowledge" />{t("查经营资料")}</button>}
      {props.onOpenLakehouse && <button type="button" onClick={props.onOpenLakehouse}><ShellIcon name="database" />{t("查看指标血缘")}</button>}
    </nav>}
    {overview && dialog === "definitions" && <Modal title={t("指标口径")} onDismiss={() => setDialog(null)}>
      <Range overview={overview} /><p className={s.definitionText}>{t("仅展示当前企业及当前账号可见的已保存业务与处理记录，不代表完整经营指标。发布记录包含已撤回记录，不代表当前有效链接；线索记录包含全部跟进状态，不代表唯一客户数或成交数。")}</p>
      <dl className={s.definitions}>{overview.metrics.map(metric => <div key={metric.id}><dt>{t(metricLabelsV2[metric.id])}<strong>{t(countText(metric.value))}</strong></dt>
        <dd><p>{metricDefinition(t, metric)}</p><p>{t("时间字段：")}<code>{metric.timeField}</code></p><p>{t("去重字段：")}<code>{metric.dedupKey}</code></p>
          {metricReason(t, metric.reason) && <p>{metricReason(t, metric.reason)}</p>}</dd></div>)}</dl>
    </Modal>}
    {overview && dialog === "details" && <Modal title={t("{value0} · 记录明细", { value0: selected ? t(metricLabelsV2[selected.id]) : t("指标") })} onDismiss={() => setDialog(null)}>
      <AnalysisRecordDetails props={props} state={state} controller={controller} />
    </Modal>}
  </section>;
}

function AnalysisSession(props: AnalysisCockpitProps & { enterprise: NonNullable<AnalysisCockpitProps["enterprise"]> }) {
  const [controller] = useState(() => createBusinessOverviewControllerV2({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return <AnalysisCockpitView props={props} state={state} controller={controller} />;
}

export function AnalysisCockpit(props: AnalysisCockpitProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={s.cockpit} aria-label={t("AI 分析决策")}><h1>{t("AI 分析决策")}</h1><p role="status">{t("请选择已授权企业并核验登录状态。")}</p><div className={s.questions}>{props.questions}</div></section>;
  return <AnalysisSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.decisionPermissions?.operate, props.decisionPermissions?.export, props.decisionPermissions?.execute, props.decisionPermissions?.readRun])} {...props} enterprise={props.enterprise} />;
}
