"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { metricDefinition, metricReason } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

import { PageHeading } from "@aij/ui";
import { Alert, Empty } from "antd";
import { formatOverviewTime } from "./model";
import type { BusinessOverviewProps, OverviewDays, OverviewRange, OverviewMetric } from "./types";
import type { OverviewRow } from "./controller";
import styles from "./business-overview.module.css";

type OverviewPresentationState<M extends string> = {
  days: OverviewDays; selectedMetric: M | null; requestedPage: number; pending: "overview" | "details" | null; error: string | null; denied: boolean;
  overview: (OverviewRange & { metrics: readonly (Omit<OverviewMetric, "id"> & { id: M })[] }) | null;
  details: { items: readonly OverviewRow[]; total: number; page: number; pageSize: number } | null;
};
type OverviewPresentationController<M extends string> = {
  refresh(days?: OverviewDays): Promise<void>; selectMetric(metricId: M): Promise<void>;
  page(page?: number, metricId?: M | null): Promise<void>; open(id: string): void;
};

export function OverviewPresentation<M extends string>({ props, state: s, controller: c, labels, note }: {
  props: Pick<BusinessOverviewProps, "enterprise"> & { onOpenRecord?: unknown };
  state: OverviewPresentationState<M>; controller: OverviewPresentationController<M>; labels: Record<M, string>; note?: string;
}) {
  const t = useBusinessText(messages);
  const overview = s.overview, selected = overview?.metrics.find(m => m.id === s.selectedMetric), details = s.details;
  return <section className={styles.workbench} aria-label={t("当前企业业务处理工作台")} aria-busy={!!s.pending}>
    <PageHeading className={styles.heading} eyebrow={t("AI-iTrade / 业务处理")} title={t("当前企业业务处理工作台")}
      description={t("{value0} · 查看已保存业务与处理记录", { value0: props.enterprise?.name ?? t("未选择企业") })}
      actions={<button type="button" disabled={!!s.pending || s.denied} onClick={() => void c.refresh()}>{t("刷新概览")}</button>} />
    <p className={styles.hint}>{t("仅展示当前企业及当前账号可见的业务处理记录。数值不代表完整经营指标。")}</p>
    {note && <p className={styles.hint} role="note">{note}</p>}
    <div className={styles.toolbar}><div className={styles.windows} role="group" aria-label={t("统计时间范围")}>
      {([7, 30, 90] as const).map(days => <button type="button" key={days} aria-pressed={s.days === days} disabled={s.denied}
        onClick={() => void c.refresh(days)}>{t("近 {value0} 天", { value0: days })}</button>)}
    </div><span className={styles.hint}>{t("显示时区：Asia/Shanghai")}</span></div>
    {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" title={localizeMessage(t, s.error)} showIcon /></div>}
    {s.pending === "overview" && <p role="status">{t("正在加载当前企业的业务处理数据…")}</p>}
    {!overview && !s.pending && !localizeMessage(t, s.error) && <p role="status">{t("统计尚未加载，请刷新概览。")}</p>}
    {overview && <>
      <div className={styles.range}>
        <p>{t("统计范围：")}<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>{t("（含）至 ")}<time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>{t("（不含）")}</p>
        <p>{t("记录范围：{value0} · 截止时间：", { value0: overview.recordVisibility === "own-or-assigned" ? t("本人及明确分派的记录") : t("当前授权企业记录") })}<time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time></p>
        {overview.synthetic && <p className={styles.synthetic} role="note">{t("合成测试数据，不代表真实业务统计。")}</p>}
      </div>
      <div className={styles.metrics}>{overview.metrics.map(metric => <article className={styles.metric} key={metric.id}>
        <button type="button" disabled={metric.status !== "ready"} aria-pressed={s.selectedMetric === metric.id}
          aria-label={t("{value0}：{value1}，{value2}", { value0: t(labels[metric.id]), value1: metric.value === null ? t("未接入") : metric.value, value2: metric.status === "ready" ? t("查看明细") : t("暂不可用") })}
          onClick={() => void c.selectMetric(metric.id)}>
          <span>{t(labels[metric.id])}</span><strong className={metric.value === null ? styles.unavailable : undefined}>{metric.value === null ? t("未接入") : metric.value.toLocaleString("zh-CN")}</strong>
          <small>{metric.status === "ready" ? t("查看明细 →") : metricReason(t, metric.reason) ?? t("该项统计尚未接入")}</small>
        </button>
        <details className={styles.definition}><summary>{t("统计口径")}</summary><p>{metricDefinition(t, metric)}</p><dl><dt>{t("时间字段")}</dt><dd>{metric.timeField}</dd><dt>{t("去重字段")}</dt><dd>{metric.dedupKey}</dd></dl></details>
      </article>)}</div>
      <section className={styles.panel} aria-label={t("指标记录明细")}>
        <div className={styles.detailHeading}><h2>{selected ? t("{value0} · 记录明细", { value0: t(labels[selected.id]) }) : t("指标记录明细")}</h2>
          {selected && <button type="button" disabled={!!s.pending} onClick={() => void c.page()}>{t("重读明细")}</button>}</div>
        {!selected && <p className={styles.hint}>{t("选择一项已接入的统计，查看同一时间范围内的记录。")}</p>}
        {s.pending === "details" && <p role="status">{t("正在加载第 {value0} 页记录…", { value0: s.requestedPage })}</p>}
        {selected && !s.pending && !details && !localizeMessage(t, s.error) && <p role="status">{t("明细尚未加载。")}</p>}
        {details && <>
          <p className={styles.hint}>{t("共 {value0} 条 · 每页 {value1} 条。权限与记录状态会在每次请求时重新核验。", { value0: details.total, value1: details.pageSize })}</p>
          {details.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("此范围内暂无可见记录")} />
            : <ul className={styles.records}>{details.items.map(row => <li key={row.id}>
              <div><strong>{row.title}</strong><small>{formatOverviewTime(row.createdAt)} · {row.id}</small></div>
              <button type="button" disabled={!props.onOpenRecord || !!s.pending} title={props.onOpenRecord ? t("打开当前授权记录") : t("记录打开入口尚未接入")}
                onClick={() => c.open(row.id)} aria-label={t("打开记录：{value0}", { value0: row.title })}>{t("打开记录")}</button>
            </li>)}</ul>}
          <nav className={styles.pagination} aria-label={t("指标明细分页")}>
            <button type="button" disabled={!!s.pending || details.page <= 1} onClick={() => void c.page(details.page - 1)}>{t("上一页")}</button>
            <span aria-live="polite">{t("第 {value0} 页 / {value1} 页", { value0: details.page, value1: Math.max(1, Math.ceil(details.total / details.pageSize)) })}</span>
            <button type="button" disabled={!!s.pending || details.page * details.pageSize >= details.total} onClick={() => void c.page(details.page + 1)}>{t("下一页")}</button>
          </nav>
        </>}
      </section>
    </>}
  </section>;
}
