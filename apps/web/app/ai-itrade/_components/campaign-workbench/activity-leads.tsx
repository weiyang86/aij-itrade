"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { LeadManagementPanel, type LeadManagementPanelProps } from "../leads/lead-management-panel";
import type { CampaignApi } from "./campaign-api";
import { createActivityController } from "./activity-state";
import styles from "./campaign-workbench.module.css";

export function ActivityLeads(props: { api: CampaignApi; enterpriseId: string; sessionKey: string; leads: LeadManagementPanelProps;
  onPublish: (campaignId: string) => void; onEdit: (campaignId: string) => void; initialCampaignId?: string }) {
  const t = useBusinessText(messages);
  const canView = props.leads.permissions.view;
  const controller = useMemo(() => createActivityController({ api: props.api,enterpriseId: props.enterpriseId,canView }), [props.api,props.enterpriseId,canView]);
  const state = useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  useEffect(() => { let mounted = true;
    void controller.start().then(() => { if (mounted && props.initialCampaignId) void controller.open(props.initialCampaignId); });
    return () => { mounted = false; controller.dispose(); }; }, [controller,props.initialCampaignId]);
  const selected = state.selected?.campaign;
  return <section className={styles.workbench} aria-label={t("营销活动")} aria-busy={state.pending}>
    {state.error && <p role="alert" className={styles.error}>{t(state.error)}</p>}
    {!canView || state.denied ? <p role="status">{t("请选择有权查看的企业。")}</p> : selected ? <>
      <header className={styles.header}><div><button type="button" onClick={() => controller.back()}>{t("← 返回活动列表")}</button><h2>{selected.heading}</h2>
        <p>{t("活动版本 {value1} · 创建于 {value2}", { value1: selected.revision, value2: selected.createdAt.slice(0,10) })}</p></div><div className={styles.actions}>
        <button type="button" onClick={() => props.onEdit(selected.id)}>{t("编辑活动")}</button>
        <button type="button" className={styles.primary} onClick={() => props.onPublish(selected.id)}>{t("发布与渠道指引")}</button></div></header>
      <LeadManagementPanel {...props.leads} sessionKey={props.sessionKey} campaign={{ id: selected.id,heading: selected.heading }} />
    </> : <>
      <header className={styles.header}><div><h2>{t("营销活动")}</h2><p>{t("成功生成的文案会进入活动列表。打开活动，集中录入与跟进它的线索。")}</p></div>
        <button type="button" disabled={state.pending} onClick={() => void controller.list()}>{t("刷新活动")}</button></header>
      {!state.loaded && <p role="status">{state.pending ? t("正在读取营销活动…") : t("活动列表尚未加载，请刷新活动。")}</p>}
      {state.loaded && !state.page.items.length && <p role="status">{t("还没有营销活动。先完成一次营销文案生成，成功保存后再刷新。")}</p>}
      <ul className={styles.list}>{state.page.items.map(activity => <li key={activity.id}><button type="button" disabled={state.pending} onClick={() => void controller.open(activity.id)}>
        <strong>{activity.heading}</strong><small>{t("{value1} · 活动版本 {value2}{value3}", { value1: activity.createdAt.slice(0,10), value2: activity.revision, value3: activity.synthetic ? t(" · 合成数据") : "" })}</small><span>{t("管理线索 →")}</span>
      </button></li>)}</ul>
      <nav className={styles.row} aria-label={t("活动分页")}><button type="button" disabled={state.pending || state.page.page <= 1} onClick={() => void controller.list(state.page.page-1)}>{t("上一页")}</button>
        <span>{t("第 {value1} 页 · {value2} 个活动", { value1: state.page.page, value2: state.page.total })}</span><button type="button" disabled={state.pending || state.page.page*20 >= state.page.total} onClick={() => void controller.list(state.page.page+1)}>{t("下一页")}</button></nav>
    </>}
  </section>;
}
