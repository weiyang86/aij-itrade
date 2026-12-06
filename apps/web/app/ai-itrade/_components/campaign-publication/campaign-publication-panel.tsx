"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { CampaignPublicationApi, PublicCampaignData } from "./api";
import { createPublicationController, type PublicationController, type PublicationState } from "./state";
import styles from "./styles.module.css";

export type CampaignPublicationPanelProps = {
  enterprise: { id: string; name: string; synthetic: boolean } | null; sessionKey: string;
  permissions: { view: boolean; operate: boolean; publish?: boolean }; api: CampaignPublicationApi;
  initialPublication?: { id: string; campaignId: string };
};
/** Single fixed plain-text layout; C mounts its actual lead form via children. */
export function PublicCampaignTemplate({ data, children }: { data: PublicCampaignData; children?: ReactNode }) {
  const t = useBusinessText(messages);
  return <article className={styles.template} aria-label={t("标准活动")}>
    <p className={styles.eyebrow}>{data.synthetic ? t("合成数据演示活动") : t("企业活动")}</p>
    <h1>{data.heading}</h1><p className={styles.body}>{data.body}</p>
    <h2 className={styles.cta}>{data.ctaText}</h2>{children}
    {data.publishedAt && <p className={styles.date}>{t("发布于")} <time dateTime={data.publishedAt}>{data.publishedAt.slice(0, 10)}</time></p>}
  </article>;
}
export function CampaignPublicationPanelView({ props, state: s, controller: c }: {
  props: CampaignPublicationPanelProps; state: PublicationState; controller: PublicationController;
}) {
  const t = useBusinessText(messages);
  const busy = !!s.pending, canOperate = props.permissions.view && props.permissions.operate && !busy && !s.conflict;
  const candidate = s.reviews.items.find(a => a.id === s.selectedReviewId && a.status === "approved" && a.current);
  const published = s.selected;
  const publishReason = !props.permissions.operate ? "当前账号没有发布操作权限。" : busy ? "正在处理，请等待当前操作完成。"
    : s.conflict ? "版本已变化，请重读并重新核对批准版本。" : published?.status === "published" ? "当前活动已发布，可打开公开页面或撤回，无需重复发布。"
      : !candidate && !s.uncertain ? "请先在“提交与审核”完成独立审核，再从上方选择有效的批准版本。" : "";
  return <section className={styles.panel} aria-label={t("活动发布与撤回")} aria-busy={busy}>
    <header className={styles.header}><div><p className={styles.eyebrow}>{t("AI 数字营销 / 发布")}</p><h2>{t("活动发布与撤回")}</h2>
      <p>{props.enterprise?.name ?? t("未选择企业")}{props.enterprise?.synthetic ? t(" · 合成数据") : ""}</p></div>
      <button type="button" disabled={busy || s.uncertain || !props.enterprise || !props.permissions.view} onClick={() => void c.refresh()}>{t("刷新发布状态")}</button></header>
    {!props.enterprise || !props.permissions.view ? <p role="status">{t("请选择有权查看的企业。")}</p> : <>
      {s.error && <p className={styles.error} role="alert">{t(s.error)}</p>}
      {s.notice && <p className={styles.notice} role="status">{t(s.notice)}</p>}
      {busy && <p role="status">{t("正在读取或保存最新保存版本…")}</p>}
      {!props.permissions.operate && <p className={styles.notice}>{t("当前为只读，可查看发布记录。")}</p>}
      <div className={styles.grid}><div className={styles.card}>
        <h3>{t("选择已批准版本")}</h3>
        <p>{t("仅当前活动与来源版本均有效的批准记录可以发布。")}</p>
        <form onSubmit={e => { e.preventDefault(); if (canOperate) void c.publish(); }}>
          <label className={styles.field}>{t("已批准活动")}<select value={s.selectedReviewId} disabled={!canOperate || s.uncertain}
            onChange={e => c.selectReview(e.target.value)}><option value="">{t("请选择批准版本")}</option>
            {s.reviews.items.filter(a => a.status === "approved" && a.current).map(a => <option key={a.id} value={a.id}>{a.template.heading} · v{a.campaignRevision}</option>)}
            {!!s.selectedReviewId && !candidate && <option value={s.selectedReviewId}>{t("原选择已失效，请重新选择")}</option>}
          </select></label>
          {s.loaded && !s.reviews.items.some(a => a.status === "approved" && a.current) && <p role="status">{t("本页没有可发布的批准版本。")}</p>}
          <button type="submit" className={styles.primary} disabled={!canOperate || (!candidate && !s.uncertain) || (!!published && published.status === "published")}>{s.uncertain && !published ? t("重试原发布请求") : t("发布批准版本")}</button>
          {publishReason && <p role="status" className={styles.notice}>{t(publishReason)}</p>}
        </form>
        <nav className={styles.actions} aria-label={t("审核版本分页")}><button disabled={busy || s.uncertain || s.reviews.page<=1} onClick={() => void c.refresh(s.publications.page,s.reviews.page-1)}>{t("上一页审核")}</button>
          <span>{t("第 {value1} 页", { value1: s.reviews.page })}</span><button disabled={busy || s.uncertain || s.reviews.page*20>=s.reviews.total} onClick={() => void c.refresh(s.publications.page,s.reviews.page+1)}>{t("下一页审核")}</button></nav>
        <details><summary>{t("发布历史 · {value1} 条", { value1: s.publications.total })}</summary>{s.loaded && !s.publications.items.length && <p role="status">{t("暂无发布记录。")}</p>}
        <ul className={styles.list}>{s.publications.items.map(p => <li key={p.id}><button type="button" disabled={busy || s.uncertain} aria-pressed={p.id===published?.id} onClick={() => void c.open(p)}>
          <strong>{p.template.heading}</strong><span>{t("活动 v{value1} · {value2}", { value1: p.campaignRevision, value2: p.status === "published" ? t("已发布") : t("已撤回") })}</span></button></li>)}</ul>
        <nav className={styles.actions} aria-label={t("发布记录分页")}><button disabled={busy || s.uncertain || s.publications.page<=1} onClick={() => void c.refresh(s.publications.page-1)}>{t("上一页发布")}</button>
          <span>{t("第 {value1} 页", { value1: s.publications.page })}</span><button disabled={busy || s.uncertain || s.publications.page*20>=s.publications.total} onClick={() => void c.refresh(s.publications.page+1)}>{t("下一页发布")}</button></nav></details>
      </div><div className={styles.main}>
        {published ? <div className={styles.card}><h3>{t("{value1} · 活动 v{value2}", { value1: published.status === "withdrawn" ? t("已撤回") : t("已发布"), value2: published.campaignRevision })}</h3>
          {published.status === "published" && <p><a href={`/ai-itrade/public/campaigns/${encodeURIComponent(published.publicSlug)}`} target="_blank" rel="noopener noreferrer">{t("打开公开活动与留资表单 ↗")}</a></p>}
          <p>{t("修改活动或来源会使公开链接失效。重新发布需要新版本及独立审核。")}</p>
          <button type="button" disabled={!canOperate || published.status!=="published"} onClick={() => void c.withdraw()}>{s.uncertain ? t("重试原撤回请求") : t("撤回公开活动")}</button>
        </div> : <p className={styles.card}>{t("选择批准版本预览，或打开发布记录。")}</p>}
        {(published || candidate) && <PublicCampaignTemplate data={{ publicationId: published?.id ?? "preview", ...(published?.template ?? candidate!.template),
          synthetic: published?.synthetic ?? candidate!.synthetic, publishedAt: published?.publishedAt ?? "" }} />}
      </div></div>
    </>}
  </section>;
}
function ActivePanel(props: CampaignPublicationPanelProps & { enterprise: NonNullable<CampaignPublicationPanelProps["enterprise"]> }) {
  const [controller] = useState(() => createPublicationController({ api: props.api, enterpriseId: props.enterprise.id,
    canView: props.permissions.view, canOperate: props.permissions.operate }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const initialId = props.initialPublication?.id, initialCampaignId = props.initialPublication?.campaignId;
  useEffect(() => {
    void controller.start(initialId && initialCampaignId ? { id: initialId, campaignId: initialCampaignId } : undefined);
    return () => controller.dispose();
  }, [controller, initialId, initialCampaignId]);
  useEffect(() => controller.setPermissions(props.permissions.view, props.permissions.operate), [controller, props.permissions.view, props.permissions.operate]);
  useEffect(() => controller.setApi(props.api), [controller, props.api]);
  return <CampaignPublicationPanelView props={props} state={state} controller={controller} />;
}
export function CampaignPublicationPanel(props: CampaignPublicationPanelProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.permissions.view) return <section className={styles.panel} aria-label={t("活动发布与撤回")}><h2>{t("活动发布与撤回")}</h2><p role="status">{t("请选择有权查看的企业。")}</p></section>;
  return <ActivePanel key={JSON.stringify([props.sessionKey,props.enterprise.id,props.initialPublication?.id,props.initialPublication?.campaignId])} {...props} enterprise={props.enterprise} />;
}
