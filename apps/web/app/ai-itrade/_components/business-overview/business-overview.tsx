"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { PageHeading } from "@aij/ui";
import { Alert, Empty } from "antd";
import { formatOverviewTime } from "./model";
import { createBusinessOverviewController, type BusinessOverviewController, type BusinessOverviewState } from "./state";
import { metricLabels, type BusinessOverviewProps } from "./types";
import styles from "./business-overview.module.css";

export function BusinessOverviewView({ props, state: s, controller: c }: {
  props: BusinessOverviewProps; state: BusinessOverviewState; controller: BusinessOverviewController;
}) {
  const overview = s.overview, selected = overview?.metrics.find(m => m.id === s.selectedMetric), details = s.details;
  return <section className={styles.workbench} aria-label="当前企业业务处理工作台" aria-busy={!!s.pending}>
    <PageHeading className={styles.heading} eyebrow="AI-iTrade / 业务处理" title="当前企业业务处理工作台"
      description={`${props.enterprise?.name ?? "未选择企业"} · 查看已保存业务与处理记录`}
      actions={<button type="button" disabled={!!s.pending || s.denied} onClick={() => void c.refresh()}>刷新概览</button>} />
    <p className={styles.hint}>仅展示当前企业及当前账号可见的业务处理记录。数值不代表完整经营指标。</p>
    <div className={styles.toolbar}><div className={styles.windows} role="group" aria-label="统计时间范围">
      {([7, 30, 90] as const).map(days => <button type="button" key={days} aria-pressed={s.days === days} disabled={s.denied}
        onClick={() => void c.refresh(days)}>近 {days} 天</button>)}
    </div><span className={styles.hint}>显示时区：Asia/Shanghai</span></div>
    {s.error && <div role="alert"><Alert type="error" title={s.error} showIcon /></div>}
    {s.pending === "overview" && <p role="status">正在加载当前企业的业务处理数据…</p>}
    {!overview && !s.pending && !s.error && <p role="status">统计尚未加载，请刷新概览。</p>}
    {overview && <>
      <div className={styles.range}>
        <p>统计范围：<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>（含）至 <time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>（不含）</p>
        <p>记录范围：{overview.recordVisibility === "own-or-assigned" ? "本人及明确分派的记录" : "当前授权企业记录"} · 截止时间：<time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time></p>
        {overview.synthetic && <p className={styles.synthetic} role="note">合成测试数据，不代表真实业务统计。</p>}
      </div>
      <div className={styles.metrics}>{overview.metrics.map(metric => <article className={styles.metric} key={metric.id}>
        <button type="button" disabled={metric.status !== "ready"} aria-pressed={s.selectedMetric === metric.id}
          aria-label={`${metricLabels[metric.id]}：${metric.value === null ? "未接入" : metric.value}，${metric.status === "ready" ? "查看明细" : "暂不可用"}`}
          onClick={() => void c.selectMetric(metric.id)}>
          <span>{metricLabels[metric.id]}</span><strong className={metric.value === null ? styles.unavailable : undefined}>{metric.value === null ? "未接入" : metric.value.toLocaleString("zh-CN")}</strong>
          <small>{metric.status === "ready" ? "查看明细 →" : metric.reason ?? "该项统计尚未接入"}</small>
        </button>
        <details className={styles.definition}><summary>统计口径</summary><p>{metric.definition}</p><dl><dt>时间字段</dt><dd>{metric.timeField}</dd><dt>去重字段</dt><dd>{metric.dedupKey}</dd></dl></details>
      </article>)}</div>
      <section className={styles.panel} aria-label="指标记录明细">
        <div className={styles.detailHeading}><h2>{selected ? `${metricLabels[selected.id]} · 记录明细` : "指标记录明细"}</h2>
          {selected && <button type="button" disabled={!!s.pending} onClick={() => void c.page()}>重读明细</button>}</div>
        {!selected && <p className={styles.hint}>选择一项已接入的统计，查看同一时间范围内的记录。</p>}
        {s.pending === "details" && <p role="status">正在加载第 {s.requestedPage} 页记录…</p>}
        {selected && !s.pending && !details && !s.error && <p role="status">明细尚未加载。</p>}
        {details && <>
          <p className={styles.hint}>共 {details.total} 条 · 每页 {details.pageSize} 条。权限与记录状态会在每次请求时重新核验。</p>
          {details.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="此范围内暂无可见记录" />
            : <ul className={styles.records}>{details.items.map(row => <li key={row.id}>
              <div><strong>{row.title}</strong><small>{formatOverviewTime(row.createdAt)} · {row.id}</small></div>
              <button type="button" disabled={!props.onOpenRecord || !!s.pending} title={props.onOpenRecord ? "打开当前授权记录" : "记录打开入口尚未接入"}
                onClick={() => c.open(row.id)} aria-label={`打开记录：${row.title}`}>打开记录</button>
            </li>)}</ul>}
          <nav className={styles.pagination} aria-label="指标明细分页">
            <button type="button" disabled={!!s.pending || details.page <= 1} onClick={() => void c.page(details.page - 1)}>上一页</button>
            <span aria-live="polite">第 {details.page} 页 / {Math.max(1, Math.ceil(details.total / details.pageSize))} 页</span>
            <button type="button" disabled={!!s.pending || details.page * details.pageSize >= details.total} onClick={() => void c.page(details.page + 1)}>下一页</button>
          </nav>
        </>}
      </section>
    </>}
  </section>;
}

function BusinessOverviewSession(props: BusinessOverviewProps & { enterprise: NonNullable<BusinessOverviewProps["enterprise"]> }) {
  const [controller] = useState(() => createBusinessOverviewController({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return <BusinessOverviewView props={props} state={state} controller={controller} />;
}

/** Re-login, enterprise and data-mode changes immediately remount an empty private view. */
export function BusinessOverview(props: BusinessOverviewProps) {
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workbench}><h1>当前企业业务处理工作台</h1><p role="status">请选择已授权企业并核验登录状态。</p></section>;
  return <BusinessOverviewSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
