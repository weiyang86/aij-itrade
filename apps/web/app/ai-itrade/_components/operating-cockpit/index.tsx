"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createOperatingWorkspaceController, type OperatingWorkspaceController, type OperatingWorkspaceState } from "../operating-workspace/state";
import { mainActions, ruleGuidance } from "../operating-workspace/model";
import type { OperatingWorkspaceProps } from "../operating-workspace/types";
import { metricLabelsV2, type BusinessOverviewSnapshotV2 } from "../business-overview-extension/types";
import { formatOverviewTime } from "../business-overview/model";
import { AnalysisRecordDetails } from "../analysis-cockpit/cockpit";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import s from "./workspace.module.css";

export type OperatingCockpitProps = OperatingWorkspaceProps & { operateAllowed: boolean; recentRecords: (snapshot: BusinessOverviewSnapshotV2) => ReactNode };
const icons: ShellIconName[] = ["marketing", "chat", "trade", "search", "analysis", "globe", "bell", "knowledge"];
function RecordDialog({ props, state, controller, close }: { props: OperatingCockpitProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const e = ref.current, trigger = document.activeElement as HTMLElement | null; e?.showModal(); return () => { if (e?.open) e.close(); if (trigger?.isConnected) trigger.focus(); }; }, []);
  const metric = state.overview?.metrics.find(m => m.id === state.selectedMetric);
  return <dialog ref={ref} className={s.dialog} aria-label="工作台指标明细" onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2>{metric ? metricLabelsV2[metric.id] : "指标"} · 记录明细</h2><button type="button" onClick={close}>关闭</button></header>
    <div><AnalysisRecordDetails props={{ ...props, questions: null }} state={state} controller={controller} /></div>
  </dialog>;
}
export function OperatingCockpitView({ props, state, controller: c }: { props: OperatingCockpitProps; state: OperatingWorkspaceState; controller: OperatingWorkspaceController }) {
  const [modal, setModal] = useState(false), overview = state.overview, busy = !!state.pending;
  const actions = mainActions(props.navigationItems);
  const find = (href: string) => props.navigationItems.find(n => n.href.split("?")[0] === href);
  const link = (href: string, title: string, primary = false) => {
    const item = find(href); if (!item) return null;
    return <a className={primary ? s.primary : s.action} href={item.href} onClick={e => { if (props.onNavigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); props.onNavigate(item.href); } }}>{title}<span aria-hidden="true"> →</span></a>;
  };
  return <section className={s.workspace} aria-label="经营工作台" aria-busy={busy}>
    <header className={s.hero}><div><p className={s.eyebrow}>经营工作台</p><h1>你好，{props.displayName.trim() || "当前用户"}</h1><p>面向中小企业的数字贸易工作台</p></div>
      <nav className={s.quick} aria-label="工作台快捷操作">{actions.map((a, i) => {
        const kind = a.href.startsWith("/ai-itrade/marketing") ? "marketing" : a.href.startsWith("/ai-itrade/trade") ? "trade" : "analysis";
        const href = kind === "trade" && props.operateAllowed ? find("/ai-itrade/trade-pdf")?.href ?? a.href : a.href;
        const label = kind === "marketing" ? props.operateAllowed ? "发起营销" : "查看营销" : kind === "trade" ? props.operateAllowed ? "上传贸易文档" : "查看贸易文档" : props.operateAllowed ? "开始AI分析" : "查看经营分析";
        return <a key={a.id} className={i === 0 ? s.primary : s.action} href={href} onClick={e => {
          if (props.onNavigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); props.onNavigate(href); }
        }}><ShellIcon name={kind} />{label}</a>;
      })}</nav>
    </header>
    <div className={s.enterprise}><span>当前企业</span><strong>{props.enterprise?.name ?? "未选择企业"}</strong>{!props.operateAllowed && <span className={s.badge}>只读</span>}
      <div>{link("/ai-itrade/rag", "RAG 知识检索")}{link("/ai-itrade/lakehouse", "数据湖仓")}</div></div>
    <section aria-label="经营概览"><div className={s.sectionHeading}><h2>经营概览</h2><div className={s.rangeControls}><label>统计范围 <select value={state.days} disabled={state.denied} onChange={e => { setModal(false); void c.refresh(Number(e.target.value) as 7 | 30 | 90); }}>{[7, 30, 90].map(d => <option key={d} value={d}>近 {d} 天</option>)}</select></label>
      <button type="button" disabled={busy || state.denied} onClick={() => { setModal(false); void c.refresh(); }}>刷新工作台</button></div></div>
      {state.error && <div role="alert" className={s.error}>{state.error}{state.correlationId && <small>关联 ID：{state.correlationId}</small>}{!state.denied && <button type="button" disabled={busy} onClick={() => void c.refresh()}>重试概览</button>}</div>}
      {state.pending === "overview" && <p role="status" className={s.loading}>正在加载当前企业业务记录…</p>}
      {!overview && !busy && !state.error && <p role="status">请选择已授权企业并核验登录状态。</p>}
      {overview && <><div className={s.metrics}>{overview.metrics.map((m, i) => <article className={s.metric} key={m.id}>
        <button type="button" disabled={m.status !== "ready" || state.denied} aria-label={`${metricLabelsV2[m.id]}：${m.value ?? "未接入"}，查看记录明细`} onClick={() => { setModal(true); void c.selectMetric(m.id); }}>
          <span className={s.metricIcon} data-tone={i % 4}><ShellIcon name={icons[i]} /></span><span><span className={s.metricLabel}>{metricLabelsV2[m.id]}</span><strong>{m.value?.toLocaleString("zh-CN") ?? "未接入"}</strong><small>{m.status === "ready" ? "查看记录明细 →" : m.reason}</small></span>
        </button><details><summary>统计口径</summary><p>{m.definition}</p><small>时间：{m.timeField} · 去重：{m.dedupKey}</small></details>
      </article>)}</div><div className={s.scope}><p>统计范围：{formatOverviewTime(overview.from)}（含）至 {formatOverviewTime(overview.to)}（不含） · Asia/Shanghai</p>
        <p>截至 {formatOverviewTime(overview.asOf)} · {overview.recordVisibility === "enterprise" ? "当前授权企业记录" : "本人及明确分派记录"} · 近{overview.days}天的保存记录，不代表今日新增、收入或成交。</p>{overview.synthetic && <p>合成测试数据，不代表真实业务统计。</p>}</div></>}
    </section>
    <div className={s.middle}>
      <section className={`${s.panel} ${s.advice}`} aria-label="AI经营建议"><div className={s.panelHeading}><h2><ShellIcon name="analysis" />AI 经营建议</h2><span className={s.badge}>规则指引</span></div>
        <p className={s.muted}>按已保存记录数量提供核对方向，未新增模型分析。</p>{overview ? <ol>{ruleGuidance(overview).map(r => <li key={r.id}>{r.text}</li>)}</ol> : <p className={s.empty}>载入当前企业概览后显示核对方向。</p>}<div className={s.end}>{link("/ai-itrade/analysis", "查看详细分析")}</div></section>
      <section className={`${s.panel} ${s.risk}`} aria-label="贸易风险提醒"><div className={s.panelHeading}><h2><ShellIcon name="bell" />贸易风险提醒</h2><span className={s.badge}>汇总未接入</span></div>
        <p>当前接口未提供风险项汇总，不能据此判断“没有风险”。</p><p className={s.muted}>打开有权文档，查看已保存分析、人工复核与准确来源依据。</p><div className={s.end}>{link("/ai-itrade/trade-documents", "查看贸易文档与依据")}</div></section>
      <section className={`${s.panel} ${s.todo}`} aria-label="今日待办"><div className={s.panelHeading}><h2><ShellIcon name="home" />今日待办</h2><span className={s.badge}>汇总未接入</span></div>
        <p className={s.muted}>尚无可靠的全量待办状态，暂不显示数量。可进入已授权模块继续处理。</p><div className={s.todoLinks}>{link("/ai-itrade/reviews", "查看业务审核")}{link("/ai-itrade/communication", "查看线索与跟进")}{link("/ai-itrade/campaigns", "查看活动与留资")}</div></section>
    </div>
    {overview && props.recentRecords(overview)}
    {overview && modal && <RecordDialog props={props} state={state} controller={c} close={() => setModal(false)} />}
  </section>;
}
function Session(props: OperatingCockpitProps & { enterprise: NonNullable<OperatingCockpitProps["enterprise"]> }) {
  const [controller] = useState(() => createOperatingWorkspaceController({ api: props.api, enterpriseId: props.enterprise.id, synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.api, props.onOpenRecord]);
  return <OperatingCockpitView props={props} state={state} controller={controller} />;
}
export function OperatingCockpit(props: OperatingCockpitProps) {
  if (!props.enterprise || !props.sessionKey) return <section><h1>经营工作台</h1><p role="status">请选择已授权企业并核验登录状态。</p></section>;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.operateAllowed])} {...props} enterprise={props.enterprise} />;
}
