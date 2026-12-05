"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { LeadManagementPanel, type LeadManagementPanelProps } from "../leads/lead-management-panel";
import type { CampaignApi } from "./campaign-api";
import { createActivityController } from "./activity-state";
import styles from "./campaign-workbench.module.css";

export function ActivityLeads(props: { api: CampaignApi; enterpriseId: string; sessionKey: string; leads: LeadManagementPanelProps;
  onPublish: (campaignId: string) => void; onEdit: (campaignId: string) => void; initialCampaignId?: string }) {
  const canView = props.leads.permissions.view;
  const controller = useMemo(() => createActivityController({ api: props.api,enterpriseId: props.enterpriseId,canView }), [props.api,props.enterpriseId,canView]);
  const state = useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  useEffect(() => { let mounted = true;
    void controller.start().then(() => { if (mounted && props.initialCampaignId) void controller.open(props.initialCampaignId); });
    return () => { mounted = false; controller.dispose(); }; }, [controller,props.initialCampaignId]);
  const selected = state.selected?.campaign;
  return <section className={styles.workbench} aria-label="营销活动" aria-busy={state.pending}>
    {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
    {!canView || state.denied ? <p role="status">请选择有权查看的企业。</p> : selected ? <>
      <header className={styles.header}><div><button type="button" onClick={() => controller.back()}>← 返回活动列表</button><h2>{selected.heading}</h2>
        <p>活动版本 {selected.revision} · 创建于 {selected.createdAt.slice(0,10)}</p></div><div className={styles.actions}>
        <button type="button" onClick={() => props.onEdit(selected.id)}>编辑活动</button>
        <button type="button" className={styles.primary} onClick={() => props.onPublish(selected.id)}>发布与渠道指引</button></div></header>
      <LeadManagementPanel {...props.leads} sessionKey={props.sessionKey} campaign={{ id: selected.id,heading: selected.heading }} />
    </> : <>
      <header className={styles.header}><div><h2>营销活动</h2><p>成功生成的文案会进入活动列表。打开活动，集中录入与跟进它的线索。</p></div>
        <button type="button" disabled={state.pending} onClick={() => void controller.list()}>刷新活动</button></header>
      {!state.loaded && <p role="status">{state.pending ? "正在读取营销活动…" : "活动列表尚未加载，请刷新活动。"}</p>}
      {state.loaded && !state.page.items.length && <p role="status">还没有营销活动。先完成一次营销文案生成，成功保存后再刷新。</p>}
      <ul className={styles.list}>{state.page.items.map(activity => <li key={activity.id}><button type="button" disabled={state.pending} onClick={() => void controller.open(activity.id)}>
        <strong>{activity.heading}</strong><small>{activity.createdAt.slice(0,10)} · 活动版本 {activity.revision}{activity.synthetic ? " · 合成数据" : ""}</small><span>管理线索 →</span>
      </button></li>)}</ul>
      <nav className={styles.row} aria-label="活动分页"><button type="button" disabled={state.pending || state.page.page <= 1} onClick={() => void controller.list(state.page.page-1)}>上一页</button>
        <span>第 {state.page.page} 页 · {state.page.total} 个活动</span><button type="button" disabled={state.pending || state.page.page*20 >= state.page.total} onClick={() => void controller.list(state.page.page+1)}>下一页</button></nav>
    </>}
  </section>;
}
