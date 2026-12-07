"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { guidanceText } from "../operating-workspace/guidance-text";
import { metricDefinition, metricReason } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useState, useSyncExternalStore } from "react";
import { formatOverviewTime } from "../business-overview/model";
import { metricLabelsV2 } from "../business-overview-extension/types";
import { mainActions, recentCategories, ruleGuidance } from "./model";
import { createOperatingWorkspaceController, type OperatingWorkspaceController, type OperatingWorkspaceState } from "./state";
import type { OperatingWorkspaceProps } from "./types";
import styles from "./operating-workspace.module.css";
import { OperatingSummaryPanels } from "../operating-cockpit/summary-panels";
import { createOperatingSummaryController, emptySummary, type OperatingSummaryController, type OperatingSummaryState } from "../operating-cockpit/summary-state";
import type { BusinessOverviewSnapshotV2 } from "../business-overview-extension/types";

export function OperatingWorkspaceView({ props, state: s, controller: c, summaryState = emptySummary(), summaryController }: {
  props: OperatingWorkspaceProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController;
  summaryState?: OperatingSummaryState; summaryController?: OperatingSummaryController;
}) {
  const t = useBusinessText(messages);
  if (summaryState.denied) return <section className={styles.workspace}><h1>{t("经营工作台")}</h1><p role="alert" className={styles.error}>{t(summaryState.error ?? "当前企业授权已失效，请重新核验企业权限。")}</p></section>;
  const overview = s.overview, details = s.details, selected = overview?.metrics.find(item => item.id === s.selectedMetric);
  const actions = mainActions(props.navigationItems);
  const busy = !!s.pending;
  return <section className={styles.workspace} aria-label={t("经营工作台")} aria-busy={busy}>
    <header className={styles.heading}>
      <div><p className={styles.greeting}>{t("你好，{value0}", { value0: props.displayName.trim() || t("当前用户") })}</p><h1>{t("经营工作台")}</h1>
        <p className={styles.muted}>{t("从业务记录出发，查看营销、贸易和线索处理进展。")}</p></div>
      <button type="button" disabled={busy || s.denied} onClick={() => void c.refresh()}>{t("刷新概览")}</button>
    </header>
    <div className={styles.enterprise}><span>{t("当前企业")}</span><strong>{props.enterprise?.name ?? t("未选择企业")}</strong>
      {(props.enterprise?.synthetic || overview?.synthetic) && <span className={styles.synthetic}>{t("合成测试数据")}</span>}</div>
    {actions.length > 0 && <nav className={styles.actions} aria-label={t("业务快捷入口")}>{actions.map((action, index) => <a key={action.id} href={action.href}
      className={index === 0 ? styles.primaryAction : undefined} onClick={event => {
        if (props.onNavigate && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); props.onNavigate(action.href);
        }
      }}><strong>{t(action.actionLabel)}<span aria-hidden="true">↗</span></strong><small>{t(action.description)}</small></a>)}</nav>}
    <div className={styles.sectionHeading}><div><h2>{t("业务处理概览")}</h2><p className={styles.muted}>{t("八项已保存业务指标 · 数量不代表收入、ROI 或成交额")}</p></div>
      <div className={styles.windows} role="group" aria-label={t("统计时间范围")}>{([7, 30, 90] as const).map(days => <button type="button" key={days}
        aria-pressed={s.days === days} disabled={s.denied} onClick={() => void c.refresh(days)}>{t("近 {value0} 天", { value0: days })}</button>)}</div></div>
    {localizeMessage(t, s.error) && <div className={styles.error} role="alert"><strong>{localizeMessage(t, s.error)}</strong>
      {s.correlationId && <p>{t("关联 ID：")}<code>{s.correlationId}</code></p>}
      {!s.denied && <button type="button" disabled={busy} onClick={() => void (s.selectedMetric ? c.page() : c.refresh())}>{t("重试加载")}</button>}</div>}
    {s.pending === "overview" && <p role="status" className={styles.loading}>{t("正在加载当前企业的业务处理数据…")}</p>}
    {!overview && !s.pending && !localizeMessage(t, s.error) && <p role="status" className={styles.loading}>{t("请选择已授权企业并核验登录状态，或刷新概览。")}</p>}
    {overview && <>
      <div className={styles.scope}>
        <p>{t("统计范围：")}<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>{t("（含）至 ")}<time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>{t("（不含）")}</p>
        <p>{t("截止时间：")}<time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time> · Asia/Shanghai · {overview.recordVisibility === "enterprise" ? t("当前授权企业记录") : t("本人及明确分派的记录")}</p>
        {overview.synthetic && <p className={styles.synthetic}>{t("合成测试数据，不代表真实业务统计。")}</p>}
      </div>
      <div className={styles.metrics}>{overview.metrics.map(metric => <article className={styles.metric} key={metric.id}>
        <button type="button" disabled={metric.status !== "ready" || s.denied} aria-pressed={selected?.id === metric.id}
          onClick={() => void c.selectMetric(metric.id)} aria-label={t("{value0}：{value1}", { value0: t(metricLabelsV2[metric.id]), value1: metric.value === null ? t("暂不可用") : t("{value0}，查看记录明细", { value0: metric.value }) })}>
          <span>{t(metricLabelsV2[metric.id])}</span><strong className={metric.value === null ? styles.unavailable : undefined}>{metric.value === null ? t("暂不可用") : metric.value.toLocaleString("zh-CN")}</strong>
          <small>{metric.status === "ready" ? t("条处理记录 · 查看明细 →") : metricReason(t, metric.reason) ?? t("该项统计暂不可用")}</small>
        </button>
        <details className={styles.definition}><summary>{t("统计口径")}</summary><p>{metricDefinition(t, metric)}</p><dl><dt>{t("时间字段")}</dt><dd>{metric.timeField}</dd><dt>{t("去重字段")}</dt><dd>{metric.dedupKey}</dd></dl></details>
      </article>)}</div>
      <div className={styles.guidanceGrid}>
        <section className={styles.panel} aria-label={t("规则指引")}><div className={styles.panelHeading}><h2>{t("下一步核对")}</h2><span className={styles.badge}>{t("规则指引")}</span></div>
          <p className={styles.muted}>{t("依据本次返回数量给出操作方向，逐项核对原始记录。")}</p>
          <ul className={styles.guidance}>{ruleGuidance(overview).map(rule => <li key={rule.id}>{guidanceText(t, overview, rule)}</li>)}</ul></section>
        <OperatingSummaryPanels state={summaryState} controller={summaryController} openAllowed={!!props.onOpenRecord} />
      </div>
      <section className={styles.panel} aria-label={t("业务记录明细")}>
        <div className={styles.panelHeading}><div><h2>{selected ? t("{value0} · 记录明细", { value0: t(metricLabelsV2[selected.id]) }) : t("最近业务记录")}</h2>
          <p className={styles.muted}>{t("与概览使用相同截止时间。翻页与打开记录时重新核验当前权限。")}</p></div>
          {selected && <button type="button" disabled={busy || s.denied} onClick={() => void c.page()}>{t("刷新明细")}</button>}</div>
        <div className={styles.categories} role="group" aria-label={t("最近记录分类")}>{recentCategories.map(category => <button type="button" key={category.id}
          aria-pressed={s.selectedMetric === category.id} disabled={s.denied || overview.metrics.find(metric => metric.id === category.id)?.status !== "ready"}
          onClick={() => void c.selectMetric(category.id)}>{t(category.label)}</button>)}</div>
        {!selected && <p className={styles.empty}>{t("选择记录分类或任一指标，查看该时间范围内的记录。")}</p>}
        {s.pending === "details" && <p role="status" className={styles.loading}>{t("正在加载第 {value0} 页记录…", { value0: s.requestedPage })}</p>}
        {details && <>
          <p className={styles.muted}>{t("本次服务端可见明细共 {value0} 条 · 每页 {value1} 条", { value0: details.total.toLocaleString("zh-CN"), value1: details.pageSize })}</p>
          {details.items.length === 0 ? <p className={styles.empty} role="status">{t("此范围内暂无可见记录，可调整时间范围核对历史。")}</p>
            : <ul className={styles.records}>{details.items.map(row => <li key={row.id}><div><strong>{row.title}</strong>
              <small><time dateTime={row.createdAt}>{formatOverviewTime(row.createdAt)}</time>{"status" in row && <>{t(" · 状态：{value0}", { value0: row.status })}</>}</small>
              <small>{t("记录 ID：{value0}", { value0: row.id })}</small></div>
              <button type="button" disabled={busy || s.denied || !props.onOpenRecord} title={props.onOpenRecord ? t("打开当前授权记录") : t("记录打开入口尚未接入")}
                onClick={() => c.open(row.id)} aria-label={t("打开记录：{value0}", { value0: row.title })}>{t("打开记录 ")}<span aria-hidden="true">→</span></button></li>)}</ul>}
          <nav className={styles.pagination} aria-label={t("业务记录分页")}><button type="button" disabled={busy || details.page <= 1} onClick={() => void c.page(details.page - 1)}>{t("上一页")}</button>
            <span aria-live="polite">{t("第 {value0} / {value1} 页", { value0: details.page, value1: Math.max(1, Math.ceil(details.total / details.pageSize)) })}</span>
            <button type="button" disabled={busy || details.page * details.pageSize >= details.total} onClick={() => void c.page(details.page + 1)}>{t("下一页")}</button></nav>
        </>}
      </section>
    </>}
  </section>;
}

function OperatingWorkspaceSummarySession({ props, state, controller }: { props: OperatingWorkspaceProps; state: OperatingWorkspaceState & { overview: BusinessOverviewSnapshotV2 }; controller: OperatingWorkspaceController }) {
  const [summaryController] = useState(() => createOperatingSummaryController({ api: props.summaryApi, scope: state.overview, onOpenRecord: props.onOpenRecord }));
  const summaryState = useSyncExternalStore(summaryController.subscribe, summaryController.getSnapshot, summaryController.getSnapshot);
  useEffect(() => { void summaryController.start(); return () => summaryController.dispose(); }, [summaryController]);
  useEffect(() => { summaryController.setApi(props.summaryApi); summaryController.setOnOpenRecord(props.onOpenRecord); }, [summaryController, props.summaryApi, props.onOpenRecord]);
  return <OperatingWorkspaceView props={props} state={state} controller={controller} summaryState={summaryState} summaryController={summaryController} />;
}

function OperatingWorkspaceSession(props: OperatingWorkspaceProps & { enterprise: NonNullable<OperatingWorkspaceProps["enterprise"]> }) {
  const [controller] = useState(() => createOperatingWorkspaceController({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return state.overview ? <OperatingWorkspaceSummarySession key={JSON.stringify([state.overview.asOf, state.overview.days, state.overview.recordVisibility])} props={props} state={{ ...state, overview: state.overview }} controller={controller} />
    : <OperatingWorkspaceView props={props} state={state} controller={controller} />;
}

/** Login, enterprise and synthetic mode changes synchronously replace all private UI state. */
export function OperatingWorkspace(props: OperatingWorkspaceProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workspace}><h1>{t("经营工作台")}</h1><p role="status">{t("请选择已授权企业并核验登录状态。")}</p></section>;
  return <OperatingWorkspaceSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
