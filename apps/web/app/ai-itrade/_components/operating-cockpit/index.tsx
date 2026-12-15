"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { guidanceText } from "../operating-workspace/guidance-text";
import { metricDefinition, metricReason } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createOperatingWorkspaceController, type OperatingWorkspaceController, type OperatingWorkspaceState } from "../operating-workspace/state";
import { mainActions, ruleGuidance } from "../operating-workspace/model";
import type { OperatingWorkspaceProps } from "../operating-workspace/types";
import { metricLabelsV2, type BusinessOverviewSnapshotV2 } from "../business-overview-extension/types";
import { formatOverviewTime } from "../business-overview/model";
import { AnalysisRecordDetails } from "../analysis-cockpit/cockpit";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import s from "./workspace.module.css";
import { RegionalCalendar } from "../regional-workspace/calendar";
import { MarketClocks, WorkspaceShortcuts } from "../regional-workspace/shortcuts";
import { OperatingSummaryPanels } from "./summary-panels";
import { createOperatingSummaryController, emptySummary, type OperatingSummaryController, type OperatingSummaryState } from "./summary-state";
import type { OperatingSummaryApi } from "./summary-types";
export { createOperatingSummaryApi } from "./summary-api";
export type { OperatingSummaryApi, OperatingSummary } from "./summary-types";

export type OperatingCockpitProps = OperatingWorkspaceProps & { summaryApi?: OperatingSummaryApi; operateAllowed: boolean; recentRecords: (snapshot: BusinessOverviewSnapshotV2) => ReactNode };
const icons: ShellIconName[] = ["marketing", "chat", "trade", "search", "analysis", "globe", "bell", "knowledge"];
function RecordDialog({ props, state, controller, close }: { props: OperatingCockpitProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController; close: () => void }) {
  const t = useBusinessText(messages);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const e = ref.current, trigger = document.activeElement as HTMLElement | null; e?.showModal(); return () => { if (e?.open) e.close(); if (trigger?.isConnected) trigger.focus(); }; }, []);
  const metric = state.overview?.metrics.find(m => m.id === state.selectedMetric);
  return <dialog ref={ref} className={s.dialog} aria-label={t("工作台指标明细")} onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2>{t("{value0} · 记录明细", { value0: metric ? t(metricLabelsV2[metric.id]) : t("指标") })}</h2><button type="button" onClick={close}>{t("关闭")}</button></header>
    <div><AnalysisRecordDetails props={{ ...props, questions: null }} state={state} controller={controller} /></div>
  </dialog>;
}
export function OperatingCockpitView({ props, state, controller: c, summaryState = emptySummary(), summaryController }: { props: OperatingCockpitProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController; summaryState?: OperatingSummaryState; summaryController?: OperatingSummaryController }) {
  const t = useBusinessText(messages);
  const [modal, setModal] = useState(false);
  const [focus, setFocus] = useState<"todo" | "risk" | "advice">("todo");
  const overview = state.overview, busy = !!state.pending;
  if (summaryState.denied) return <section className={s.workspace}><h1>{t("经营工作台")}</h1><p role="alert" className={s.error}>{t(summaryState.error ?? "当前企业授权已失效，请重新核验企业权限。")}</p></section>;
  const actions = mainActions(props.navigationItems);
  const find = (href: string) => props.navigationItems.find(n => n.href.split("?")[0] === href);
  const link = (href: string, title: string) => {
    const item = find(href); if (!item) return null;
    return <a className={s.action} href={item.href} onClick={e => { if (props.onNavigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); props.onNavigate(item.href); } }}>{title}<span aria-hidden="true"> →</span></a>;
  };
  return <section className={s.workspace} aria-label={t("经营工作台")} aria-busy={busy}>
    <header className={s.hero}>
      <div className={s.greeting}>
        <p className={s.eyebrow}>{t("经营工作台")}</p>
        <h1>{t("你好，{value0}", { value0: props.displayName.trim() || t("当前用户") })}</h1>
        <div className={s.enterprise}><span>{t("当前企业")}</span><strong>{props.enterprise?.name ?? t("未选择企业")}</strong>
          {!props.operateAllowed && <span className={s.badge}>{t("只读")}</span>}
        </div>
      </div>
      <div className={s.heroActions}>
        <MarketClocks />
        <nav className={s.quick} aria-label={t("工作台快捷操作")}>{actions.map((a, i) => {
          const kind = a.href.startsWith("/ai-itrade/marketing") ? "marketing" : a.href.startsWith("/ai-itrade/trade") ? "trade" : "analysis";
          const href = kind === "trade" && props.operateAllowed ? find("/ai-itrade/trade-pdf")?.href ?? a.href : a.href;
          const label = kind === "marketing" ? props.operateAllowed ? t("发起营销") : t("查看营销") : kind === "trade" ? props.operateAllowed ? t("上传贸易文档") : t("查看贸易文档") : props.operateAllowed ? t("开始AI分析") : t("查看经营分析");
          return <a key={a.id} className={i === 0 ? s.primary : s.action} href={href} onClick={e => {
            if (props.onNavigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); props.onNavigate(href); }
          }}><ShellIcon name={kind} />{label}</a>;
        })}</nav>
      </div>
    </header>
    <div className={s.dashboardGrid}>
      <div className={s.column}>
        <section className={s.overview} aria-label={t("经营概览")}>
          <header className={s.sectionHeading}><h2>{t("经营概览")}</h2>
            <div className={s.rangeControls}>
              <label><span className={s.srOnly}>{t("统计范围 ")}</span><select value={state.days} disabled={state.denied}
                onChange={e => { setModal(false); void c.refresh(Number(e.target.value) as 7 | 30 | 90); }}>
                {[7, 30, 90].map(d => <option key={d} value={d}>{t("近 {value0} 天", { value0: d })}</option>)}
              </select></label>
              <button type="button" disabled={busy || state.denied} onClick={() => { setModal(false); void c.refresh(); }}>{t("刷新")}</button>
            </div>
          </header>
          {localizeMessage(t, state.error) && <div role="alert" className={s.error}>{localizeMessage(t, state.error)}{state.correlationId && <small>{t("关联 ID：{value0}", { value0: state.correlationId })}</small>}{!state.denied && <button type="button" disabled={busy} onClick={() => void c.refresh()}>{t("重试概览")}</button>}</div>}
          {state.pending === "overview" && <p role="status" className={s.loading}>{t("正在加载当前企业业务记录…")}</p>}
          {!overview && !busy && !localizeMessage(t, state.error) && <p role="status">{t("请选择已授权企业并核验登录状态。")}</p>}
          {overview && <>
            <div className={s.metrics}>{overview.metrics.map((metric, index) => (
              <button className={s.metric} type="button" key={metric.id} disabled={metric.status !== "ready" || state.denied}
                aria-label={t("{value0}：{value1}，查看记录明细", { value0: t(metricLabelsV2[metric.id]), value1: metric.value ?? t("未接入") })}
                onClick={() => { setModal(true); void c.selectMetric(metric.id); }}>
                <span className={s.metricLabel}><span className={s.metricIcon} data-tone={index % 4}><ShellIcon name={icons[index]} /></span>{t(metricLabelsV2[metric.id])}</span>
                <span className={s.metricNumber}><strong>{metric.value?.toLocaleString("zh-CN") ?? "—"}</strong>
                  {metric.status === "ready" ? <span aria-hidden="true">↗</span> : <small>{metricReason(t, metric.reason)}</small>}
                </span>
              </button>
            ))}</div>
            <details className={s.scope}>
              <summary>{t("统计口径")}</summary>
              <p>{t("统计范围：{value0}（含）至 {value1}（不含） · Asia/Shanghai", { value0: formatOverviewTime(overview.from), value1: formatOverviewTime(overview.to) })}</p>
              <p>{t("截至 {value0} · {value1} · 近{value2}天的保存记录，不代表今日新增、收入或成交。", { value0: formatOverviewTime(overview.asOf), value1: overview.recordVisibility === "enterprise" ? t("当前授权企业记录") : t("本人及明确分派记录"), value2: overview.days })}</p>
              <dl>{overview.metrics.map(metric => <div key={metric.id}>
                <dt>{t(metricLabelsV2[metric.id])}</dt>
                <dd>{metricDefinition(t, metric)} <small>{t("时间：{value0} · 去重：{value1}", { value0: metric.timeField, value1: metric.dedupKey })}</small></dd>
              </div>)}</dl>
            </details>
          </>}
        </section>
        <section className={s.focusBox} aria-label={t("经营关注")}>
          <header className={s.sectionHeading}><h2>{t("经营关注")}</h2>
            <div className={s.focusTabs} role="group" aria-label={t("经营关注")}>
              <button type="button" aria-pressed={focus === "todo"} onClick={() => setFocus("todo")}>{t("业务待办")}</button>
              <button type="button" aria-pressed={focus === "risk"} onClick={() => setFocus("risk")}>{t("贸易风险提醒")}</button>
              <button type="button" aria-pressed={focus === "advice"} onClick={() => setFocus("advice")}>{t("AI 经营建议")}</button>
            </div>
          </header>
          <OperatingSummaryPanels state={summaryState} controller={summaryController} openAllowed={!!props.onOpenRecord} selected={focus} />
          <section className={`${s.panel} ${s.advice}`} aria-label={t("AI经营建议")} hidden={focus !== "advice"}>
            <p className={s.muted}>{t("按已保存记录数量提供核对方向，未新增模型分析。")}</p>
            {overview ? <ol>{ruleGuidance(overview).map(r => <li key={r.id}>{guidanceText(t, overview, r)}</li>)}</ol> : <p className={s.empty}>{t("载入当前企业概览后显示核对方向。")}</p>}
            <div className={s.end}>{link("/ai-itrade/analysis", t("查看详细分析"))}</div>
          </section>
        </section>
        <nav className={s.related} aria-label={t("资料与检索")}>
          {link("/ai-itrade/rag", t("RAG 知识检索"))}{link("/ai-itrade/lakehouse", t("数据湖仓"))}
        </nav>
      </div>
      <div className={s.column}>
        {props.enterprise && <RegionalCalendar enterpriseId={props.enterprise.id} readCalendar={props.summaryApi?.readCalendar} />}
        <WorkspaceShortcuts />
      </div>
    </div>
    {overview && <details className={s.recent}><summary>{t("最近业务记录")}</summary>{props.recentRecords(overview)}</details>}
    {overview && modal && <RecordDialog props={props} state={state} controller={c} close={() => setModal(false)} />}
  </section>;
}
function SummarySession({ props, state, controller }: { props: OperatingCockpitProps; state: OperatingWorkspaceState & { overview: BusinessOverviewSnapshotV2 }; controller: OperatingWorkspaceController }) {
  const [summaryController] = useState(() => createOperatingSummaryController({ api: props.summaryApi, scope: state.overview, onOpenRecord: props.onOpenRecord }));
  const summaryState = useSyncExternalStore(summaryController.subscribe, summaryController.getSnapshot, summaryController.getSnapshot);
  useEffect(() => { void summaryController.start(); return () => summaryController.dispose(); }, [summaryController]);
  useEffect(() => { summaryController.setApi(props.summaryApi); summaryController.setOnOpenRecord(props.onOpenRecord); }, [summaryController, props.summaryApi, props.onOpenRecord]);
  return <OperatingCockpitView props={props} state={state} controller={controller} summaryState={summaryState} summaryController={summaryController} />;
}
function Session(props: OperatingCockpitProps & { enterprise: NonNullable<OperatingCockpitProps["enterprise"]> }) {
  const [controller] = useState(() => createOperatingWorkspaceController({ api: props.api, enterpriseId: props.enterprise.id, synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.api, props.onOpenRecord]);
  return state.overview ? <SummarySession key={JSON.stringify([state.overview.asOf, state.overview.days, state.overview.recordVisibility])} props={props} state={{ ...state, overview: state.overview }} controller={controller} />
    : <OperatingCockpitView props={props} state={state} controller={controller} />;
}
export function OperatingCockpit(props: OperatingCockpitProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section><h1>{t("经营工作台")}</h1><p role="status">{t("请选择已授权企业并核验登录状态。")}</p></section>;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.operateAllowed])} {...props} enterprise={props.enterprise} />;
}
