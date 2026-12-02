"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { formatOverviewTime } from "../business-overview/model";
import type { OverviewDays } from "../business-overview/types";
import { createBusinessOverviewControllerV2, type BusinessOverviewControllerV2 } from "../business-overview-extension/state";
import { metricLabelsV2, type BusinessOverviewSnapshotV2, type MetricIdV2 } from "../business-overview-extension/types";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import { chartColors, countText, deriveCountCharts } from "./charts";
import type { AnalysisCockpitProps } from "./types";
import s from "./cockpit.module.css";

const icons: readonly ShellIconName[] = ["marketing", "chat", "trade", "search", "analysis", "globe", "bell", "knowledge"];
type State = ReturnType<BusinessOverviewControllerV2["getSnapshot"]>;
type DialogKind = "definitions" | "details" | null;
const visibilitySubscribe = (notify: () => void) => {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
};
const isVisible = () => document.visibilityState === "visible";
const serverVisible = () => false;

function Modal({ title, onDismiss, children }: { title: string; onDismiss: () => void; children: ReactNode }) {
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
    <header className={s.dialogHeading}><h2 id={titleId}>{title}</h2><button type="button" onClick={onDismiss}>关闭</button></header>
    <div className={s.dialogBody}>{children}</div>
  </dialog>;
}

function Range({ overview }: { overview: BusinessOverviewSnapshotV2 }) {
  return <div className={s.range}>
    <p>统计范围：<time dateTime={overview.from}>{formatOverviewTime(overview.from)}</time>（含）至 <time dateTime={overview.to}>{formatOverviewTime(overview.to)}</time>（不含）<span> · [from,to)</span></p>
    <p>显示时区：{overview.timeZone} · 记录范围：{overview.recordVisibility === "enterprise" ? "当前授权企业记录" : "本人及明确分派的记录"}</p>
    {overview.synthetic && <p className={s.synthetic} role="note">合成测试数据，不代表真实业务统计。</p>}
  </div>;
}

function CountCharts({ overview, selectedMetric, onSelect }: {
  overview: BusinessOverviewSnapshotV2; selectedMetric: MetricIdV2 | null; onSelect: (id: MetricIdV2) => void;
}) {
  const charts = deriveCountCharts(overview);
  const [inspected, setInspected] = useState<MetricIdV2 | null>(null);
  const active = charts.bars.find(row => row.id === inspected) ?? charts.bars[0];
  const barsId = useId(), donutId = useId();
  return <div className={s.charts}>
    <section className={s.card} aria-labelledby={barsId}>
      <header className={s.cardHeading}><div><h2 id={barsId}>各类业务处理记录</h2><p>近 {overview.days} 天 · 汇总条数</p></div><span className={s.chartHint}>选择条目查看明细</span></header>
      <ul className={s.bars} aria-label="八类业务处理记录条数">{charts.bars.map((row, index) => <li key={row.id}>
        <button type="button" disabled={!row.available} aria-pressed={selectedMetric === row.id}
          title={`${row.label}：${countText(row.value)}${row.available ? " 条，查看明细" : `，${row.reason ?? "暂不可用"}`}`}
          aria-label={`${row.label}：${countText(row.value)}，${row.available ? "查看明细" : "暂不可用"}`}
          onMouseEnter={() => setInspected(row.id)} onFocus={() => setInspected(row.id)} onClick={() => onSelect(row.id)}>
          <span className={s.barLabel}>{row.label}</span>
          <svg className={s.barTrack} viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <rect width="300" height="12" rx="3" fill="#1b3550" />
            {row.available && row.value! > 0 && <rect width={row.value! / charts.max * 300} height="12" rx="3" fill={index % 2 ? chartColors[1] : chartColors[0]} />}
          </svg><strong>{countText(row.value)}</strong>
        </button>
      </li>)}</ul>
      <output className={s.readout} aria-live="polite">{active.label}<strong>{countText(active.value)}{active.available && <small> 条</small>}</strong></output>
      <p className={s.footnote}>各项沿用独立统计口径，可能包含父子记录；八项不作合计，不表示逐日趋势。</p>
    </section>
    <section className={s.card} aria-labelledby={donutId}>
      <header className={s.cardHeading}><div><h2 id={donutId}>业务记录构成</h2><p>四类不同实体 · 单位为条</p></div></header>
      <div className={s.composition}>
        <div className={s.donut}>
          <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
            <circle cx="60" cy="60" r="47" fill="none" stroke="#203a55" strokeWidth="12" />
            {charts.complete && !charts.empty && charts.slices.map(row => row.fraction! > 0 && <circle key={row.id} cx="60" cy="60" r="47" fill="none" stroke={row.color} strokeWidth="12"
              pathLength="1" strokeDasharray={`${row.fraction} ${1 - row.fraction!}`} strokeDashoffset={-row.offset} transform="rotate(-90 60 60)" />)}
          </svg>
          <div className={s.donutCenter}><strong>{charts.total === null ? "—" : charts.total.toLocaleString("zh-CN")}</strong><span>记录条目合计</span></div>
        </div>
        <ul className={s.legend}>{charts.slices.map(row => <li key={row.id}>
          <button type="button" disabled={!row.available} aria-label={`${row.label}：${countText(row.value)}，${row.available ? "查看明细" : "暂不可用"}`}
            onClick={() => onSelect(row.id)}>
            <span className={s.legendLabel}><i style={{ background: row.color }} aria-hidden="true" />{row.label}</span>
            <strong>{countText(row.value)}{row.available && <small> 条</small>}</strong>
            {row.fraction !== null && <span className={s.percentage}>{row.fraction > 0 && row.fraction < .001 ? "<0.1" : (row.fraction * 100).toFixed(1)}%</span>}
          </button>
        </li>)}</ul>
      </div>
      {!charts.complete && <p className={s.chartState} role="status">部分统计未接入，暂不计算合计与占比。</p>}
      {charts.empty && <p className={s.chartState} role="status">此范围内四类记录均为 0，暂无可展示的构成。</p>}
      <p className={s.footnote}>合计仅包含营销任务、贸易文档、活动草稿及线索记录，按各自去重口径计数。它不是唯一客户数、转化数或成交数。</p>
    </section>
  </div>;
}

export function AnalysisRecordDetails({ props, state, controller }: { props: AnalysisCockpitProps; state: State; controller: BusinessOverviewControllerV2 }) {
  const selected = state.overview?.metrics.find(metric => metric.id === state.selectedMetric), details = state.details;
  return <>
    {selected && <><p className={s.definitionText}>{selected.definition}</p><p className={s.footnote}>时间字段：{selected.timeField} · 去重字段：{selected.dedupKey}</p></>}
    {state.overview && <Range overview={state.overview} />}
    {state.pending === "details" && <p role="status">正在加载第 {state.requestedPage} 页记录…</p>}
    {state.error && <p className={s.error} role="alert">{state.error}</p>}
    {selected && !state.pending && !details && <button type="button" disabled={state.denied} onClick={() => void controller.page()}>重读明细</button>}
    {details && <>
      <p className={s.detailCount}>共 {details.total.toLocaleString("zh-CN")} 条 · 每页 {details.pageSize} 条。每次请求重新核验权限与记录状态。</p>
      {details.items.length === 0 ? <p className={s.chartState} role="status">此范围内暂无可见记录</p> : <div className={s.tableScroll} role="region" aria-label="指标记录明细表" tabIndex={0}>
        <table><thead><tr><th scope="col">记录</th><th scope="col">创建时间 / 记录 ID</th><th scope="col">操作</th></tr></thead>
          <tbody>{details.items.map(row => <tr key={row.id}><td>{row.title}{"status" in row && <small>{row.status}</small>}</td>
            <td><time dateTime={row.createdAt}>{formatOverviewTime(row.createdAt)}</time><code>{row.id}</code></td>
            <td><button type="button" disabled={!props.onOpenRecord || !!state.pending}
              title={props.onOpenRecord ? "打开当前授权记录" : "记录打开入口尚未接入"}
              aria-label={`打开记录：${row.title}`} onClick={() => controller.open(row.id)}>打开记录</button></td></tr>)}</tbody>
        </table>
      </div>}
      <nav className={s.pagination} aria-label="指标明细分页">
        <button type="button" disabled={!!state.pending || details.page <= 1} onClick={() => void controller.page(details.page - 1)}>上一页</button>
        <span aria-live="polite">第 {details.page} 页 / {Math.max(1, Math.ceil(details.total / details.pageSize))} 页</span>
        <button type="button" disabled={!!state.pending || details.page * details.pageSize >= details.total} onClick={() => void controller.page(details.page + 1)}>下一页</button>
      </nav>
    </>}
  </>;
}

/** Also exported for SSR checks against the original controller's validated state. */
export function AnalysisCockpitView({ props, state, controller }: {
  props: AnalysisCockpitProps; state: State; controller: BusinessOverviewControllerV2;
}) {
  const [dialog, setDialog] = useState<DialogKind>(null);
  const visible = useSyncExternalStore(visibilitySubscribe, isVisible, serverVisible);
  const overview = state.overview, selected = overview?.metrics.find(metric => metric.id === state.selectedMetric);
  const overviewId = useId();
  const selectMetric = (id: MetricIdV2) => { setDialog("details"); void controller.selectMetric(id); };
  const refresh = (days?: OverviewDays) => { setDialog(null); void controller.refresh(days); };
  return <section className={s.cockpit} aria-label="AI 分析决策" aria-busy={!!state.pending} data-motion={visible ? "running" : "paused"}>
    <header className={s.hero}>
      <div className={s.orbit} aria-hidden="true"><i /><i /><i /></div>
      <div className={s.heroCopy}>
        <div className={s.source}><i aria-hidden="true" />本地业务记录<span>·</span>{overview ? <>截至 <time dateTime={overview.asOf}>{formatOverviewTime(overview.asOf)}</time></> : "等待当前授权快照"}</div>
        <h1>AI 分析决策</h1>
        <p>聚合营销、贸易和线索数据，查看业务处理记录与经营依据。</p>
        <div className={s.enterprise} title={props.enterprise?.id}>{props.enterprise?.name ?? "未选择企业"}{props.enterprise && <code>{props.enterprise.id}</code>}</div>
      </div>
      <label className={s.dateControl}><span>统计范围</span><select value={state.days} disabled={state.denied} onChange={event => refresh(Number(event.target.value) as OverviewDays)}>
        {([7, 30, 90] as const).map(days => <option key={days} value={days}>最近 {days} 天</option>)}
      </select></label>
    </header>
    <section className={s.overview} aria-labelledby={overviewId}>
      <header className={s.sectionHeading}><h2 id={overviewId}><ShellIcon name="analysis" />经营概览</h2><div className={s.actions}>
        <button type="button" disabled={!overview} onClick={() => setDialog("definitions")}>指标口径</button>
        <button type="button" disabled={!!state.pending || state.denied} onClick={() => refresh()}>刷新概览</button>
      </div></header>
      {state.error && <p className={s.error} role="alert">{state.error}</p>}
      {state.pending === "overview" && <div className={s.loading} role="status"><span />正在加载当前企业的业务处理数据…</div>}
      {!overview && !state.pending && !state.error && <p className={s.chartState} role="status">统计尚未加载，请刷新概览。</p>}
      {overview && <>
        <div className={s.metrics}>{overview.metrics.map((metric, index) => <article className={s.metric} key={metric.id}>
          <button type="button" disabled={metric.status !== "ready"} aria-pressed={state.selectedMetric === metric.id}
            aria-label={`${metricLabelsV2[metric.id]}：${countText(metric.value)}，${metric.status === "ready" ? "查看明细" : "暂不可用"}`}
            onClick={() => selectMetric(metric.id)}>
            <span className={s.metricIcon}><ShellIcon name={icons[index]} /></span>
            <span className={s.metricContent}><span className={s.metricLabel}>{metricLabelsV2[metric.id]}</span><strong>{countText(metric.value)}</strong>
              <small>{metric.status === "ready" ? "查看记录明细 →" : metric.reason ?? "该项统计尚未接入"}</small></span>
          </button>
        </article>)}</div>
        <Range overview={overview} />
      </>}
    </section>
    {overview && <CountCharts key={overview.asOf} overview={overview} selectedMetric={state.selectedMetric} onSelect={selectMetric} />}
    <div className={s.questions}>{props.questions}</div>
    {(props.onOpenRag || props.onOpenLakehouse) && <nav className={s.related} aria-label="分析相关资料">
      {props.onOpenRag && <button type="button" onClick={props.onOpenRag}><ShellIcon name="knowledge" />查经营资料</button>}
      {props.onOpenLakehouse && <button type="button" onClick={props.onOpenLakehouse}><ShellIcon name="database" />查看指标血缘</button>}
    </nav>}
    {overview && dialog === "definitions" && <Modal title="指标口径" onDismiss={() => setDialog(null)}>
      <Range overview={overview} /><p className={s.definitionText}>仅展示当前企业及当前账号可见的已保存业务与处理记录，不代表完整经营指标。发布记录包含已撤回记录，不代表当前有效链接；线索记录包含全部跟进状态，不代表唯一客户数或成交数。</p>
      <dl className={s.definitions}>{overview.metrics.map(metric => <div key={metric.id}><dt>{metricLabelsV2[metric.id]}<strong>{countText(metric.value)}</strong></dt>
        <dd><p>{metric.definition}</p><p>时间字段：<code>{metric.timeField}</code></p><p>去重字段：<code>{metric.dedupKey}</code></p>
          {metric.reason && <p>{metric.reason}</p>}</dd></div>)}</dl>
    </Modal>}
    {overview && dialog === "details" && <Modal title={`${selected ? metricLabelsV2[selected.id] : "指标"} · 记录明细`} onDismiss={() => setDialog(null)}>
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
  if (!props.enterprise || !props.sessionKey) return <section className={s.cockpit} aria-label="AI 分析决策"><h1>AI 分析决策</h1><p role="status">请选择已授权企业并核验登录状态。</p><div className={s.questions}>{props.questions}</div></section>;
  return <AnalysisSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
