"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { formatOverviewTime } from "../business-overview/model";
import { metricLabelsV2 } from "../business-overview-extension/types";
import { mainActions, recentCategories, ruleGuidance } from "./model";
import { createOperatingWorkspaceController, type OperatingWorkspaceController, type OperatingWorkspaceState } from "./state";
import type { OperatingWorkspaceProps } from "./types";
import styles from "./operating-workspace.module.css";

export function OperatingWorkspaceView({ props, state: s, controller: c }: {
  props: OperatingWorkspaceProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController;
}) {
  const overview = s.overview, details = s.details, selected = overview?.metrics.find(item => item.id === s.selectedMetric);
  const actions = mainActions(props.navigationItems);
  const busy = !!s.pending;
  return <section className={styles.workspace} aria-label="经营工作台" aria-busy={busy}>
    <header className={styles.heading}>
      <div><p className={styles.greeting}>你好，{props.displayName.trim() || "当前用户"}</p><h1>经营工作台</h1>
        <p className={styles.muted}>从业务记录出发，查看营销、贸易和线索处理进展。</p></div>
      <button type="button" disabled={busy || s.denied} onClick={() => void c.refresh()}>刷新概览</button>
    </header>
    <div className={styles.enterprise}><span>当前企业</span><strong>{props.enterprise?.name ?? "未选择企业"}</strong>
      {(props.enterprise?.synthetic || overview?.synthetic) && <span className={styles.synthetic}>合成测试数据</span>}</div>
    {actions.length > 0 && <nav className={styles.actions} aria-label="业务快捷入口">{actions.map((action, index) => <a key={action.id} href={action.href}
      className={index === 0 ? styles.primaryAction : undefined} onClick={event => {
        if (props.onNavigate && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); props.onNavigate(action.href);
        }
      }}><strong>{action.actionLabel}<span aria-hidden="true">↗</span></strong><small>{action.description}</small></a>)}</nav>}
    <div className={styles.sectionHeading}><div><h2>业务处理概览</h2><p className={styles.muted}>八项已保存业务指标 · 数量不代表收入、ROI 或成交额</p></div>
      <div className={styles.windows} role="group" aria-label="统计时间范围">{([7, 30, 90] as const).map(days => <button type="button" key={days}
        aria-pressed={s.days === days} disabled={s.denied} onClick={() => void c.refresh(days)}>近 {days} 天</button>)}</div></div>
    {s.error && <div className={styles.error} role="alert"><strong>{s.error}</strong>
      {s.correlationId && <p>关联 ID：<code>{s.correlationId}</code></p>}
      {!s.denied && <button type="button" disabled={busy} onClick={() => void (s.selectedMetric ? c.page() : c.refresh())}>重试加载</button>}</div>}
    {s.pending === "overview" && <p role="status" className={styles.loading}>正在加载当前企业的业务处理数据…</p>}
    {!overview && !s.pending && !s.error && <p role="status" className={styles.loading}>请选择已授权企业并核验登录状态，或刷新概览。</p>}
    {overview && <>
      <div className={styles.scope}>
        <p>统计范围：<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>（含）至 <time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>（不含）</p>
        <p>截止时间：<time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time> · Asia/Shanghai · {overview.recordVisibility === "enterprise" ? "当前授权企业记录" : "本人及明确分派的记录"}</p>
        {overview.synthetic && <p className={styles.synthetic}>合成测试数据，不代表真实业务统计。</p>}
      </div>
      <div className={styles.metrics}>{overview.metrics.map(metric => <article className={styles.metric} key={metric.id}>
        <button type="button" disabled={metric.status !== "ready" || s.denied} aria-pressed={selected?.id === metric.id}
          onClick={() => void c.selectMetric(metric.id)} aria-label={`${metricLabelsV2[metric.id]}：${metric.value === null ? "暂不可用" : `${metric.value}，查看记录明细`}`}>
          <span>{metricLabelsV2[metric.id]}</span><strong className={metric.value === null ? styles.unavailable : undefined}>{metric.value === null ? "暂不可用" : metric.value.toLocaleString("zh-CN")}</strong>
          <small>{metric.status === "ready" ? "条处理记录 · 查看明细 →" : metric.reason ?? "该项统计暂不可用"}</small>
        </button>
        <details className={styles.definition}><summary>统计口径</summary><p>{metric.definition}</p><dl><dt>时间字段</dt><dd>{metric.timeField}</dd><dt>去重字段</dt><dd>{metric.dedupKey}</dd></dl></details>
      </article>)}</div>
      <div className={styles.guidanceGrid}>
        <section className={styles.panel} aria-label="规则指引"><div className={styles.panelHeading}><h2>下一步核对</h2><span className={styles.badge}>规则指引</span></div>
          <p className={styles.muted}>依据本次返回数量给出操作方向，逐项核对原始记录。</p>
          <ul className={styles.guidance}>{ruleGuidance(overview).map(rule => <li key={rule.id}>{rule.text}</li>)}</ul></section>
        <section className={styles.panel} aria-label="贸易风险汇总"><div className={styles.panelHeading}><h2>贸易风险汇总</h2><span className={styles.badge}>未接入</span></div>
          <p className={styles.muted}>当前统计未提供风险项和待办状态，无法汇总风险或待办数量。</p>
          <p>可打开贸易文档，逐份查看已有分析与依据。</p>
          <p className={styles.muted}>发布记录含已撤回记录；线索记录含全部跟进状态，不代表当前有效链接、唯一客户或成交数。</p></section>
      </div>
      <section className={styles.panel} aria-label="业务记录明细">
        <div className={styles.panelHeading}><div><h2>{selected ? `${metricLabelsV2[selected.id]} · 记录明细` : "最近业务记录"}</h2>
          <p className={styles.muted}>与概览使用相同截止时间。翻页与打开记录时重新核验当前权限。</p></div>
          {selected && <button type="button" disabled={busy || s.denied} onClick={() => void c.page()}>刷新明细</button>}</div>
        <div className={styles.categories} role="group" aria-label="最近记录分类">{recentCategories.map(category => <button type="button" key={category.id}
          aria-pressed={s.selectedMetric === category.id} disabled={s.denied || overview.metrics.find(metric => metric.id === category.id)?.status !== "ready"}
          onClick={() => void c.selectMetric(category.id)}>{category.label}</button>)}</div>
        {!selected && <p className={styles.empty}>选择记录分类或任一指标，查看该时间范围内的记录。</p>}
        {s.pending === "details" && <p role="status" className={styles.loading}>正在加载第 {s.requestedPage} 页记录…</p>}
        {details && <>
          <p className={styles.muted}>本次服务端可见明细共 {details.total.toLocaleString("zh-CN")} 条 · 每页 {details.pageSize} 条</p>
          {details.items.length === 0 ? <p className={styles.empty} role="status">此范围内暂无可见记录，可调整时间范围核对历史。</p>
            : <ul className={styles.records}>{details.items.map(row => <li key={row.id}><div><strong>{row.title}</strong>
              <small><time dateTime={row.createdAt}>{formatOverviewTime(row.createdAt)}</time>{"status" in row && <> · 状态：{row.status}</>}</small>
              <small>记录 ID：{row.id}</small></div>
              <button type="button" disabled={busy || s.denied || !props.onOpenRecord} title={props.onOpenRecord ? "打开当前授权记录" : "记录打开入口尚未接入"}
                onClick={() => c.open(row.id)} aria-label={`打开记录：${row.title}`}>打开记录 <span aria-hidden="true">→</span></button></li>)}</ul>}
          <nav className={styles.pagination} aria-label="业务记录分页"><button type="button" disabled={busy || details.page <= 1} onClick={() => void c.page(details.page - 1)}>上一页</button>
            <span aria-live="polite">第 {details.page} / {Math.max(1, Math.ceil(details.total / details.pageSize))} 页</span>
            <button type="button" disabled={busy || details.page * details.pageSize >= details.total} onClick={() => void c.page(details.page + 1)}>下一页</button></nav>
        </>}
      </section>
    </>}
  </section>;
}

function OperatingWorkspaceSession(props: OperatingWorkspaceProps & { enterprise: NonNullable<OperatingWorkspaceProps["enterprise"]> }) {
  const [controller] = useState(() => createOperatingWorkspaceController({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return <OperatingWorkspaceView props={props} state={state} controller={controller} />;
}

/** Login, enterprise and synthetic mode changes synchronously replace all private UI state. */
export function OperatingWorkspace(props: OperatingWorkspaceProps) {
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workspace}><h1>经营工作台</h1><p role="status">请选择已授权企业并核验登录状态。</p></section>;
  return <OperatingWorkspaceSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
