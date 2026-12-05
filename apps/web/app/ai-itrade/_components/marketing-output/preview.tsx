"use client";

import Image from "next/image";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import type { MarketingGeneration, MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import { marketingLandingTemplate, marketingOutputMode, renderMarketingHtml, renderMarketingPoster, safeMarketingPublicUrl,
  type MarketingOutputIntegration, type MarketingOutputRepresentation, type MarketingOutputRequest } from "./render";
import styles from "./preview.module.css";

export type MarketingOutputPreviewProps = {
  task: SavedMarketingTask; generation: MarketingGeneration; version: MarketingResultVersion;
  blocked: boolean; dirty: boolean; downloadAvailable: boolean; output?: MarketingOutputIntegration;
  onDownload: (representation: MarketingOutputRepresentation) => void;
};
export function MarketingOutputPreview(props: MarketingOutputPreviewProps) {
  const { task, generation, version } = props;
  if (generation.sourceRevision !== task.revision) return <p className={styles.notice}>这是历史任务版本的文案。可在下方查看和导出原文；载入对应任务版本后再制作成果。</p>;
  const mode = marketingOutputMode(task.draft);
  let template;
  try { template = marketingLandingTemplate(version, generation.language); }
  catch { return <p className={styles.notice} role="status">此版本暂时无法制作成果。请展开编辑文案，补充可显示的内容并保存后重试。</p>; }
  const request: MarketingOutputRequest = { enterpriseId: task.enterpriseId, taskId: task.id, sourceRevision: generation.sourceRevision,
    generationId: generation.id, resultRevision: version.revision, language: generation.language, outputMode: mode, template };
  const publications = [...(props.output?.publication ? [props.output.publication] : []), ...(props.output?.publications ?? [])];
  const publication = publications.find(value => value.enterpriseId === task.enterpriseId && value.taskId === task.id
    && value.sourceRevision === generation.sourceRevision && value.generationId === generation.id && value.resultRevision === version.revision);
  const matches = publication?.enterpriseId === task.enterpriseId && publication.taskId === task.id && publication.sourceRevision === generation.sourceRevision
    && publication.generationId === generation.id && publication.resultRevision === version.revision;
  const publicUrl = matches && publication.status === "published" ? safeMarketingPublicUrl(publication.publicUrl) : null;
  const publishAllowed = props.output?.canPublish && !!props.output.onPublish && !props.output.publishing && !props.blocked && !props.dirty
    && generation.sourceIsCurrent && version.revision === generation.resultRevision;
  return <section className={styles.output} aria-label="营销成果预览">
    <header className={styles.heading}><div><span>{mode === "landing-page" ? "一页，呈现产品价值" : "让文案，有一张好看的配图"}</span>
      <h3>{mode === "landing-page" ? "你的 HTML 落地页" : "文案与营销海报"}</h3></div><span className={styles.version}>已保存版本 {version.revision}</span></header>
    <div className={mode === "landing-page" ? styles.landingLayout : styles.contentLayout}>
      <div className={styles.canvas}>
        <div className={styles.canvasBar}><i aria-hidden /><i aria-hidden /><i aria-hidden /><span>{mode === "landing-page" ? publicUrl ? "页面预览 · 已发布版本" : "页面预览 · 尚未公开" : "SVG 营销海报 · 1080 × 1350"}</span></div>
        {mode === "landing-page" ? <iframe className={styles.landingFrame} title="HTML 落地页实际预览" sandbox="" referrerPolicy="no-referrer"
          srcDoc={renderMarketingHtml(template, generation.language)} />
          : <Image className={styles.poster} width={1080} height={1350} unoptimized src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderMarketingPoster(template, generation.language))}`}
            alt={`营销海报：${template.heading}`} />}
      </div>
      <div className={styles.copy}><h4>{mode === "landing-page" ? "页面已准备好" : "搭配海报的文案"}</h4>
        {mode === "content" ? <div className={styles.savedCopy}>{version.text}</div> : <p>使用这份已保存文案生成的完整 HTML 页面。可以下载交给网站维护人员，也可以通过活动发布功能获得客户可访问的链接。</p>}
        <div className={styles.actions}><button type="button" className={styles.primary} disabled={props.blocked || props.dirty || !props.downloadAvailable}
          onClick={() => props.onDownload(mode === "landing-page" ? "html" : "poster")}>{mode === "landing-page" ? "下载 HTML 页面" : "下载 SVG 营销海报"}</button>
          {props.output?.onPublish && <button type="button" className={styles.secondary} disabled={!publishAllowed}
            onClick={() => void props.output?.onPublish?.(request)}>{props.output.publishing ? "正在发布…" : publicUrl ? "发布当前版本" : "发布落地页"}</button>}
        </div>
        <p className={styles.helper}>{mode === "content" ? "海报由已保存文案排版生成，画面文字为节选；这是营销海报，并非 AI 绘画。完整文案可在下方导出。"
          : "预览与下载不会公开页面。静态 HTML 不含留资表单；公开页面与留资由活动发布功能提供。"}</p>
        {!props.downloadAvailable && <p className={styles.notice}>当前无法下载，请确认导出权限与下载功能是否已开通。</p>}
        {props.dirty && <p className={styles.notice}>预览使用已保存版本。请先保存文案修改，再下载或发布。</p>}
        <div className={styles.publicLink}><strong>客户访问链接</strong>{publicUrl ? <a href={publicUrl} target="_blank" rel="noopener noreferrer">打开已发布页面 ↗</a>
          : <p>{matches && publication.status === "withdrawn" ? "页面已撤回，原链接不可访问。" : "尚未公开。明确发布成功后，真实客户链接会显示在这里。"}</p>}
          {!props.output?.onPublish && <p className={styles.helper}>请从活动入口发布本任务的已保存成果。</p>}</div>
      </div>
    </div>
  </section>;
}
