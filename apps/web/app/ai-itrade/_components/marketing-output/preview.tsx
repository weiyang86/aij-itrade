"use client";

import Image from "next/image";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import type { MarketingGeneration, MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import { marketingLandingTemplate, marketingOutputMode, renderMarketingHtml, renderMarketingPoster, safeMarketingPublicUrl,
  type MarketingOutputIntegration, type MarketingOutputRepresentation, type MarketingOutputRequest } from "./render";
import styles from "./preview.module.css";
import { MarketingFlowHeading } from "../marketing-experience/flow-heading";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

export type MarketingOutputPreviewProps = {
  task: SavedMarketingTask; generation: MarketingGeneration; version: MarketingResultVersion;
  blocked: boolean; dirty: boolean; downloadAvailable: boolean; output?: MarketingOutputIntegration;
  onDownload: (representation: MarketingOutputRepresentation) => void;
};
export function MarketingOutputPreview(props: MarketingOutputPreviewProps) {
  const t = useBusinessText(messages);
  const { task, generation, version } = props;
  if (generation.enterpriseId !== task.enterpriseId || generation.recordId !== task.id
    || version.runId !== generation.runId || generation.status !== "succeeded" || version.revision > generation.resultRevision)
    return <p className={styles.notice}>{t("这份文案与当前任务版本不一致。可在下方查看和授权导出原文；载入对应任务版本后再制作成果。")}</p>;
  const historical = generation.sourceRevision !== task.revision || !generation.sourceIsCurrent;
  // Historical views have no source draft here: show saved text/poster only, never apply the new brief or mode to it.
  const mode = historical ? "content" : marketingOutputMode(task.draft);
  let template;
  try { template = marketingLandingTemplate(version, generation.language); }
  catch { return <p className={styles.notice} role="status">{t("此版本暂时无法制作成果。请展开编辑文案，补充可显示的内容并保存后重试。")}</p>; }
  const request: MarketingOutputRequest = { enterpriseId: task.enterpriseId, taskId: task.id, sourceRevision: generation.sourceRevision,
    generationId: generation.id, resultRevision: version.revision, language: generation.language, outputMode: mode, template };
  const publications = [...(props.output?.publication ? [props.output.publication] : []), ...(props.output?.publications ?? [])];
  const publication = publications.find(value => value.enterpriseId === task.enterpriseId && value.taskId === task.id
    && value.sourceRevision === generation.sourceRevision && value.generationId === generation.id && value.resultRevision === version.revision);
  const matches = publication?.enterpriseId === task.enterpriseId && publication.taskId === task.id && publication.sourceRevision === generation.sourceRevision
    && publication.generationId === generation.id && publication.resultRevision === version.revision;
  const publicUrl = matches && publication.status === "published" ? safeMarketingPublicUrl(publication.publicUrl) : null;
  const publishAllowed = props.output?.canPublish && !!props.output.onPublish && !props.output.publishing && !props.blocked && !props.dirty
    && !historical && generation.sourceIsCurrent && version.revision === generation.resultRevision;
  return <section className={styles.output} aria-label={t("营销成果预览")}>
    {historical && <p className={styles.notice} role="status">{t("历史成果 · 来源任务版本 {sourceRevision}，当前任务版本 {taskRevision}。以下保留完整保存原文，并仅用原文排版海报；未套用当前简报或成果形式，不能作为当前版本发布。要制作当前成果，请回到第二步为当前任务版本保存方案，再确认生成。", { sourceRevision: generation.sourceRevision, taskRevision: task.revision })}</p>}
    <MarketingFlowHeading number="3.1" title={historical ? t("核对历史文案与排版海报") : mode === "landing-page" ? t("核对 HTML 落地页") : t("核对文案与营销海报")}
      status={t("已保存版本 {revision}{dirty}", { revision: version.revision, dirty: props.dirty ? t(" · 另有未保存修改") : "" })} />
    <div className={mode === "landing-page" ? styles.landingLayout : styles.contentLayout}>
      <div className={styles.canvas}>
        <div className={styles.canvasBar}><i aria-hidden /><i aria-hidden /><i aria-hidden /><span>{mode === "landing-page" ? publicUrl ? t("页面预览 · 已发布版本") : t("页面预览 · 尚未公开") : t("SVG 营销海报 · 1080 × 1350")}</span></div>
        {mode === "landing-page" ? <iframe className={styles.landingFrame} title={t("HTML 落地页实际预览")} sandbox="" referrerPolicy="no-referrer"
          srcDoc={renderMarketingHtml(template, generation.language)} />
          : <Image className={styles.poster} width={1080} height={1350} unoptimized src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderMarketingPoster(template, generation.language))}`}
            alt={t("营销海报：{heading}", { heading: template.heading })} />}
      </div>
      <div className={styles.copy}><h4>{mode === "landing-page" ? t("页面已准备好") : t("搭配海报的文案")}</h4>
        {mode === "content" ? <div className={styles.savedCopy}>{version.text}</div> : <p>{t("使用这份已保存文案生成的完整 HTML 页面。可以下载交给网站维护人员，也可以通过活动发布功能获得客户可访问的链接。")}</p>}
      </div>
    </div>
    <section className={styles.delivery} aria-label={t("下载与发布成果")}>
        <MarketingFlowHeading number="3.2" title={t("下载或发布成果")} />
        <div className={styles.actions}><button type="button" className={styles.primary} disabled={props.blocked || props.dirty || !props.downloadAvailable}
          onClick={() => props.onDownload(mode === "landing-page" ? "html" : "poster")}>{mode === "landing-page" ? t("下载 HTML 页面") : t("下载 SVG 营销海报")}</button>
          <button type="button" className={styles.secondary} disabled={props.blocked || props.dirty || !props.downloadAvailable}
            onClick={() => props.onDownload({ kind: "channel", channel: "wechat", representation: "text", action: "download" })}>{t("下载完整文案")}</button>
          {props.output?.onPublish && <button type="button" className={styles.secondary} disabled={!publishAllowed}
            onClick={() => { if (publishAllowed) void props.output?.onPublish?.(request); }}>{props.output.publishing ? t("正在发布…") : publicUrl ? t("发布当前版本") : t("发布落地页")}</button>}
        </div>
        <p className={styles.helper}>{mode === "content" ? t("海报由已保存文案排版生成，画面文字为节选，并非 AI 绘画。文案下载保留全文。")
          : t("预览与下载不会公开页面。静态 HTML 不含留资表单；公开页面与留资由活动发布功能提供。")}</p>
        {!props.downloadAvailable && <p className={styles.notice}>{t("当前无法下载，请确认导出权限与下载功能是否已开通。")}</p>}
        {props.dirty && <p className={styles.notice}>{t("预览使用已保存版本。请先保存文案修改，再下载或发布。")}</p>}
        <details className={styles.publicLink} open={!!publicUrl}><summary>{historical ? t("历史来源访问链接") : t("客户访问链接")}{publicUrl ? t(" · 已发布") : t(" · 尚未公开")}</summary>{publicUrl ? <a href={publicUrl} target="_blank" rel="noopener noreferrer">{historical ? t("打开历史来源已发布页面 ↗") : t("打开已发布页面 ↗")}</a>
          : <p>{matches && publication.status === "withdrawn" ? t("页面已撤回，原链接不可访问。") : t("尚未公开。明确发布成功后，真实客户链接会显示在这里。")}</p>}
          {!props.output?.onPublish && <p className={styles.helper}>{t("请从活动入口发布本任务的已保存成果。")}</p>}</details>
    </section>
  </section>;
}
