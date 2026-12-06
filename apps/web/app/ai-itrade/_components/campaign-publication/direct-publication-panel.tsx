"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { CampaignApi } from "../campaign-workbench/campaign-api";
import { PublicCampaignTemplate, type CampaignPublicationPanelProps } from "./campaign-publication-panel";
import { createDirectPublicationController, type DirectPublicationState } from "./direct-state";
import styles from "./styles.module.css";

export type DirectPublicationPanelProps = CampaignPublicationPanelProps & { campaignsApi: CampaignApi; initialCampaignId?: string };
export function DirectPublicationPanel(props: DirectPublicationPanelProps) {
  const canPublish = props.permissions.publish === true;
  const controller = useMemo(() => createDirectPublicationController({ campaigns: props.campaignsApi,api: props.api,
    enterpriseId: props.enterprise?.id ?? "",canView: props.permissions.view,canOperate: props.permissions.operate,canPublish }),
  [props.campaignsApi,props.api,props.enterprise?.id,props.permissions.view,props.permissions.operate,canPublish]);
  const state = useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  const initialPublicationId = props.initialPublication?.id,initialPublicationCampaign = props.initialPublication?.campaignId;
  useEffect(() => { let mounted = true;
    void controller.start(props.initialCampaignId).then(() => {
      if (mounted && initialPublicationId && initialPublicationCampaign) void controller.open({ id: initialPublicationId,campaignId: initialPublicationCampaign });
    });
    return () => { mounted = false; controller.dispose(); }; }, [controller,props.initialCampaignId,initialPublicationId,initialPublicationCampaign]);
  return <DirectPublicationView props={props} state={state} controller={controller} />;
}

export function DirectPublicationView({ props,state,controller }: { props: DirectPublicationPanelProps; state: DirectPublicationState; controller: ReturnType<typeof createDirectPublicationController> }) {
  const t = useBusinessText(messages);
  const canPublish = props.permissions.publish === true;
  const candidate = state.candidate,publication = state.published;
  return <section className={styles.panel} aria-label={t("发布与渠道指引")} aria-busy={state.pending}>
    <header className={styles.header}><div><h2>{t("发布与渠道指引")}</h2><p>{t("先核对保存内容，再确认发布。预览仅供查看。")}</p></div>
      <button type="button" disabled={state.pending || state.uncertain || state.denied} onClick={() => void controller.refresh()}>{t("刷新版本与发布状态")}</button></header>
    {state.error && <p role="alert" className={styles.error}>{t(state.error)}</p>}{state.notice && <p role="status" className={styles.notice}>{t(state.notice)}</p>}
    {!props.permissions.view || state.denied ? <p role="status">{t("请选择有权查看的企业。")}</p> : <div className={styles.grid}>
      <aside className={styles.card}><h3>{t("选择营销活动")}</h3><ul className={styles.list}>{state.campaigns.items.map(activity => <li key={activity.id}>
        <button type="button" disabled={state.pending || state.uncertain} aria-pressed={candidate?.campaign.id === activity.id} onClick={() => void controller.choose(activity.id)}>
          <strong>{activity.heading}</strong><span>{t("保存版本 {value1}", { value1: activity.revision })}</span></button></li>)}</ul>
        {state.loaded && !state.campaigns.items.length && <p role="status">{t("暂无营销活动。成功保存文案后，回到活动列表查看。")}</p>}
        {state.pending && <p role="status">{t("正在读取或保存活动，请稍候。")}</p>}
        <nav className={styles.actions} aria-label={t("待发布活动分页")}><button type="button" disabled={state.pending || state.uncertain || state.campaigns.page <= 1} onClick={() => void controller.refresh(state.campaigns.page-1)}>{t("上一页")}</button>
          <span>{t("第 {value1} 页", { value1: state.campaigns.page })}</span><button type="button" disabled={state.pending || state.uncertain || state.campaigns.page*20 >= state.campaigns.total} onClick={() => void controller.refresh(state.campaigns.page+1)}>{t("下一页")}</button></nav>
        <h3>{t("发布记录")}</h3><ul className={styles.list}>{state.publications.items.map(item => <li key={item.id}><button type="button" disabled={state.pending || state.uncertain} onClick={() => void controller.open(item)}>
          <strong>{item.template.heading}</strong><span>{t("{value1} · 活动版本 {value2}", { value1: item.status === "published" ? t("已发布") : t("已撤回"), value2: item.campaignRevision })}</span></button></li>)}</ul>
        <nav className={styles.actions} aria-label={t("发布历史分页")}><button type="button" disabled={state.pending || state.uncertain || state.publications.page <= 1} onClick={() => void controller.refresh(state.campaigns.page,state.publications.page-1)}>{t("上一页记录")}</button>
          <button type="button" disabled={state.pending || state.uncertain || state.publications.page*20 >= state.publications.total} onClick={() => void controller.refresh(state.campaigns.page,state.publications.page+1)}>{t("下一页记录")}</button></nav>
      </aside><div className={styles.main}>
        {candidate && !publication && <section className={styles.card}><h3>{t("{value1} · 保存版本 {value2}", { value1: candidate.template.heading, value2: candidate.campaign.revision })}</h3>
          <p>{t("确认后，页面与留资表单将对持有链接的访客开放。")}</p>
          <button type="button" className={styles.primary} disabled={state.pending || state.conflict || !props.permissions.operate || !canPublish} onClick={() => void controller.publish()}>
            {state.uncertain ? t("使用原请求重试发布") : t("确认发布活动")}</button>
          {(!canPublish || !props.permissions.operate) && <p role="status">{t("当前账号缺少发布或操作权限。")}</p>}</section>}
        {publication && <section className={styles.card}><h3>{publication.status === "published" ? t("活动已发布") : t("活动已撤回")}</h3>
          {publication.status === "published" && <><a href={`/ai-itrade/public/campaigns/${encodeURIComponent(publication.publicSlug)}`} target="_blank" rel="noopener noreferrer">{t("打开公开页面与留资表单 ↗")}</a>
            <p className={styles.body}>{t("可将页面地址分享至邮件、社交平台或客户沟通渠道。访客提交后，回到该活动管理线索。")}</p></>}
          <p>{t("修改活动或来源后，原链接会失效；需要确认新版本再发布。")}</p>
          <button type="button" disabled={state.pending || state.conflict || !props.permissions.operate || publication.status !== "published"} onClick={() => void controller.withdraw()}>
            {state.uncertain ? t("使用原请求重试撤回") : t("撤回公开活动")}</button></section>}
        {(publication || candidate) ? <PublicCampaignTemplate data={{ ...(publication?.template ?? candidate!.template),publicationId: publication?.id ?? "preview",
          synthetic: publication?.synthetic ?? candidate!.campaign.synthetic,publishedAt: publication?.publishedAt ?? "" }} /> : <p className={styles.card}>{t("选择一个活动查看内容，并确认发布。")}</p>}
      </div></div>}
  </section>;
}
