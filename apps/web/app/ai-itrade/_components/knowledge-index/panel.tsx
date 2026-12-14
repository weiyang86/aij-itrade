"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { AiProgress } from "../ai-progress/ai-progress";
import { RetainedTabs } from "../knowledge-portal/retained-tabs";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Spin, Tag } from "antd";
import { PageHeading } from "@aij/ui";
import base from "../business-overview/business-overview.module.css";
import { highlightRanges, sameSource, sourceKey } from "./model";
import { createKnowledgeIndexController, type KnowledgeIndexController, type KnowledgeIndexState } from "./state";
import type { ChunkView, IndexDetail, KnowledgeIndexProps, Page, SourceSelector } from "./types";
import styles from "./styles.module.css";

const labels = { building: "构建中", ready: "已就绪", failed: "构建失败" };
function SourceLabel({ source }: { source: SourceSelector }) {
  const t = useBusinessText(messages);
  return <span>{t("{value0} · 原文版本 {value1}", { value0: source.kind === "private" ? t("本人资料") : t("已发布共享资料"), value1: source.sourceRevision })}</span>;
}
function SourceRecords({ source, rows = [] }: { source: SourceSelector; rows?: readonly (readonly [string, string])[] }) {
  const t = useBusinessText(messages);
  return <details className={styles.records} data-knowledge-records><summary>{t("来源与运行记录")}</summary><dl>
    {[[t("来源 ID"), source.documentId], ...(source.publicationId ? [[t("发布 ID"), source.publicationId]] : []), ...rows].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl></details>;
}
function IndexLabel({ index }: { index: IndexDetail }) {
  const t = useBusinessText(messages);
  return <><Tag color={index.state === "ready" ? "green" : index.state === "failed" ? "red" : "blue"}>{t(labels[index.state])}</Tag>
    <span>{t("索引版本 {value0} · {value1} 个分块{value2}", { value0: index.indexVersion, value1: index.chunkCount, value2: index.active ? t(" · 当前可检索") : t(" · 非当前检索索引") })}</span>
    {index.failureCode && <small>{t("失败代码：{value0}", { value0: index.failureCode })}</small>}</>;
}
function Pager<T>({ page, label, blocked, onPage }: { page: Page<T>; label: string; blocked: boolean; onPage: (page: number) => void }) {
  const t = useBusinessText(messages);
  return <nav className={styles.pagination} aria-label={label}><Button size="small" disabled={blocked || page.page <= 1} onClick={() => onPage(page.page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} / {value1} 页 · 共 {value2} 条", { value0: page.page, value1: Math.max(1, Math.ceil(page.total / page.pageSize)), value2: page.total })}</span>
    <Button size="small" disabled={blocked || page.page * page.pageSize >= page.total} onClick={() => onPage(page.page + 1)}>{t("下一页")}</Button></nav>;
}
function Highlight({ content, terms, offset }: { content: string; terms: readonly string[]; offset: number }) {
  const ranges = highlightRanges(content, terms);
  const pieces = ranges.map((range, index) => { const before = content.slice(index ? ranges[index - 1].end : 0, range.start);
    return <span key={range.start}>{before}<mark data-utf16-start={offset + range.start} data-utf16-end={offset + range.end}>{content.slice(range.start, range.end)}</mark></span>; });
  return <>{pieces}{content.slice(ranges[ranges.length - 1]?.end ?? 0)}</>;
}
function Position({ chunk }: { chunk: ChunkView }) {
  const t = useBusinessText(messages);
  return <><small>{t("分块 {value0} · UTF-16 [{value1}, {value2}) · 段落 {value3}", { value0: chunk.ordinal, value1: chunk.start, value2: chunk.end, value3: chunk.paragraphs.join("、") || t("无") })}{chunk.pages.length > 0 && <>{t(" · PDF 页 {value0}", { value0: chunk.pages.map(p => p.page).join("、") })}</>}</small></>;
}
export function KnowledgeIndexView({ props, state: s, controller: c }: { props: KnowledgeIndexProps; state: KnowledgeIndexState; controller: KnowledgeIndexController }) {
  const t = useBusinessText(messages);
  const opener = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState("search");
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended;
  const canBuild = props.permissions.view && props.permissions.query && props.permissions.operate && props.permissions.manage;
  const serverAllowsBuild = !s.selected || !s.indexes?.items.some(index => sameSource(index.source, s.selected!.source) && !index.capabilities.rebuild);
  const open = (chunk: ChunkView, terms: readonly string[], trigger: HTMLElement) => {
    opener.current = trigger;
    void c.openSource(chunk, terms);
  };
  const range = s.sourcePage === null ? null : s.source?.pages.find(p => p.page === s.sourcePage);
  const sourceStart = range?.start ?? s.source?.start ?? 0, sourceEnd = range?.end ?? s.source?.end ?? 0;
  return <section className={`${base.workbench} ${styles.workbench}`} aria-label={t("知识索引与来源定位")} aria-busy={busy} data-knowledge-view="index">
    {(busy) && <AiProgress phase={s.pending === "build" ? "saving" : "retrieving"} />}
    <PageHeading className={base.heading} eyebrow={t("AI-iTrade / 知识索引")} title={t("知识索引与来源定位")}
      description={t("{value0} · 已保存来源的分块与词法检索", { value0: props.enterprise?.name ?? "" })} />
    <p className={base.hint}>{t("检索已保存的资料分块，查看实际命中词与原文位置。使用词法匹配，不表示向量检索或全文覆盖。")}</p>
    {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" showIcon title={localizeMessage(t, s.error)} /></div>}
    {localizeMessage(t, s.notice) && <p role="status">{localizeMessage(t, s.notice)}</p>}
    {busy && <div className={styles.actions}><div role="status" aria-live="polite"><Spin size="small" />{t(" 正在{value0}…", { value0: t(s.pending ?? "") })}</div><Button onClick={c.cancelPending}>{t("取消等待")}</Button></div>}
    {s.suspended && <Alert type="info" title={t("页面离开后已清除来源内容")} action={<Button onClick={() => void c.resume()}>{t("重新加载当前企业")}</Button>} />}
    {!s.denied && !s.suspended && <>
      <div className={styles.toolbar}><span className={base.hint}>{t("来源版本、索引和原文均按当前权限读取。")}</span>
        <Button disabled={blocked || !!s.binding} onClick={() => void c.load()}>{t("刷新来源与索引")}</Button></div>
      <RetainedTabs label={t("分块索引视图")} active={active} onChange={setActive} tabs={[
        { id: "search", label: t("检索分块"), view: <section className={base.panel} aria-label={t("词法检索")}>
        <h2 className={styles.heading}>{t("检索资料内容")}</h2>
        <p className={base.hint}>{t("检索当前有权访问的有效索引。来源版本选择仅用于构建，不改变本次检索范围。")}</p>
        <form className={styles.search} onSubmit={event => { event.preventDefault(); void c.search(); }}>
          <label htmlFor="knowledge-index-query">{t("检索内容")}<Input id="knowledge-index-query" value={s.draft} maxLength={500} disabled={blocked}
            placeholder={t("例如：退款期限")} onChange={event => c.edit(event.target.value)} /></label>
          <Button type="primary" htmlType="submit" disabled={blocked || !s.draft.trim()}>{t("检索分块")}</Button>
        </form>
        {!s.hits && !busy && <p className={base.hint}>{t("输入资料中的关键词，命中后可重新核验并定位原文。")}</p>}
        {s.hits && <><p className={base.hint}>{t("“{value0}” · 共 {value1} 个命中分块 · 命中词覆盖仅描述词法匹配。", { value0: s.query ?? "", value1: s.hits.total })}</p>
          {s.hits.items.length ? <ul className={`${base.records} ${styles.scrollList}`}>{s.hits.items.map(hit => <li key={`${hit.indexId}/${hit.id}`}>
            <div><strong>{hit.title}</strong><SourceLabel source={hit.source} /><Position chunk={hit} />
              <p className={styles.excerpt}>{hit.excerpt}</p><small>{t("实际命中词：{value0}", { value0: hit.matchingTerms.join("、") })}</small>
              <SourceRecords source={hit.source} rows={[[t("索引 ID"), hit.indexId], [t("索引版本"), String(hit.indexVersion)], [t("分块 ID"), hit.id]]} /></div>
            <Button disabled={blocked} onClick={event => open(hit, hit.matchingTerms, event.currentTarget)}>{t("定位原文")}</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("没有词法匹配分块，可调整检索内容")} />}
          <Pager page={s.hits} label={t("检索分页")} blocked={blocked} onPage={page => void c.search(page)} /></>}
      </section> },
      { id: "manage", label: t("构建与管理"), preRender: true, view: <div className={styles.columns}>
        <section className={base.panel} aria-label={t("来源版本选择")}>
          <h2 className={styles.heading}>{t("选择来源版本")}</h2>
          {!canBuild && <p className={base.hint}>{t("当前为只读检索。构建需要企业操作及知识管理权限。")}</p>}
          {s.sources && <>{s.sources.items.length ? <fieldset className={`${styles.sources} ${styles.scrollList}`} disabled={blocked || !!s.binding}>
            <legend className={styles.srOnly}>{t("可访问的精确来源版本")}</legend>
            {s.sources.items.map(item => <div key={sourceKey(item.source)} className={styles.sourceRow}><label className={styles.sourceChoice}>
              <input type="radio" name="knowledge-index-source" checked={!!s.selected && sourceKey(s.selected.source) === sourceKey(item.source)} onChange={() => c.select(item)} />
              <span><strong>{item.title}</strong><SourceLabel source={item.source} />
                <small>{t("最新索引尝试版本：{value0}", { value0: item.latestIndexVersion ?? t("无") })}</small>
                {item.pages.length > 0 && <small>{t("文字 PDF · {value0} 个原页码记录", { value0: item.pages.length })}</small>}</span>
            </label><SourceRecords source={item.source} rows={[[t("来源正文 SHA-256"), item.contentDigest], [t("解析版本"), item.parserVersion ?? t("无")]]} /></div>)}
          </fieldset> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("当前没有可访问的来源版本")} />}
            <Pager page={s.sources} label={t("来源分页")} blocked={blocked || !!s.binding} onPage={page => void c.sourceListPage(page)} /></>}
          {s.selected && <p className={base.hint}>{t("已选：{value0} · 原文版本 {value1}", { value0: s.selected.title, value1: s.selected.source.sourceRevision })}</p>}
          {s.binding && <div className={styles.binding}><p>{t("请求尚未确认时，重试保留相同来源、版本和请求标识。")}</p>
            <SourceRecords source={s.binding.source} rows={[[t("构建请求"), s.binding.requestKey], [t("预期最新尝试版本"), String(s.binding.expectedIndexVersion ?? t("无历史尝试"))]]} /></div>}
          {!serverAllowsBuild && <p className={base.hint}>{t("此来源的服务端能力当前仅允许查询。")}</p>}
          <div className={styles.actions}><Button type="primary" disabled={blocked || !canBuild || !serverAllowsBuild || !s.selected || s.conflict} onClick={() => void c.build()}>
            {s.binding ? t("重试同一构建请求") : t("构建 / 重建所选版本")}</Button>
            {(s.binding || s.conflict) && <Button disabled={blocked} onClick={() => void c.recheck()}>{t("重新核对来源与版本")}</Button>}</div>
          {s.buildResult && <div className={styles.binding}><IndexLabel index={s.buildResult} />
            <p>{t("本次服务端结果{value0}", { value0: s.buildResult.idempotentReplay ? t(" · 同一请求回放") : "" })}</p>
            <Button disabled={blocked} onClick={() => { void c.openIndex(s.buildResult!); setActive("chunks"); }}>{t("核验本次索引")}</Button></div>}
        </section>
        <section className={base.panel} aria-label={t("已保存索引")}>
          <h2 className={styles.heading}>{t("已保存索引")}</h2>
          {s.indexes && <>{s.indexes.items.length ? <ul className={`${base.records} ${styles.scrollList}`}>{s.indexes.items.map(index => <li key={index.id}>
            <div><strong>{index.title}</strong><small><IndexLabel index={index} /></small><SourceLabel source={index.source} />
              <small>{t("更新于 {value0}", { value0: new Date(index.updatedAt).toLocaleString("zh-CN") })}</small>
              <SourceRecords source={index.source} rows={[[t("索引 ID"), index.id], [t("来源正文 SHA-256"), index.contentDigest], [t("分块规则"), index.chunkerVersion]]} /></div>
            <Button disabled={blocked} onClick={() => { void c.openIndex(index); setActive("chunks"); }}>{t("查看分块")}</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("当前没有可访问的索引")} />}
            <Pager page={s.indexes} label={t("索引分页")} blocked={blocked} onPage={page => void c.indexListPage(page)} /></>}
        </section>
      </div> },
      { id: "chunks", label: t("分块详情"), preRender: true, view: s.detail ? <section className={base.panel} aria-label={t("索引实际分块")}>
        <h2 className={styles.heading}>{t("{value0} · 实际分块", { value0: s.detail.title })}</h2><IndexLabel index={s.detail} />
        <p><SourceLabel source={s.detail.source} /></p><SourceRecords source={s.detail.source} rows={[[t("索引 ID"), s.detail.id], [t("来源正文 SHA-256"), s.detail.contentDigest], [t("分块规则"), s.detail.chunkerVersion]]} />
        {s.detail.state !== "ready" && <Alert type={s.detail.state === "failed" ? "error" : "info"} title={s.detail.state === "failed" ? t("此尝试失败：{value0}", { value0: s.detail.failureCode ?? "" }) : t("仍在构建中，尚无已就绪分块")} />}
        {s.chunks && <><ul className={`${base.records} ${styles.scrollList}`}>{s.chunks.items.map(chunk => <li key={chunk.id}>
          <div><Position chunk={chunk} /><p className={styles.excerpt}>{chunk.excerpt}</p>
            <SourceRecords source={chunk.source} rows={[[t("索引 ID"), chunk.indexId], [t("索引版本"), String(chunk.indexVersion)], [t("分块 ID"), chunk.id]]} /></div>
          <Button disabled={blocked} onClick={event => open(chunk, [], event.currentTarget)}>{t("核验原文")}</Button></li>)}</ul>
          <Pager page={s.chunks} label={t("分块分页")} blocked={blocked} onPage={page => void c.chunkListPage(page)} /></>}
      </section> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("在构建与管理中选择索引，查看分块详情。")} /> },
      ...(props.questionView ? [{ id: "questions", label: t("分块问答"), view: props.questionView }] : []),
      ]} />
    </>}
    <Modal title={t("已核验的精确来源分块")} open={!!s.source} width={800} destroyOnHidden focusable={{ focusTriggerAfterClose: false }} onCancel={c.closeSource}
      afterClose={() => { if (opener.current?.isConnected) opener.current.focus(); }} footer={<Button onClick={c.closeSource}>{t("关闭原文")}</Button>}>
      {s.source && <div className={styles.sourceBody}><h3>{s.source.title}</h3><SourceLabel source={s.source.source} /><Position chunk={s.source} />
        {!s.source.fileId && s.source.parserVersion && <p>{t("解析版本 {value0} · 此处仅定位已授权资料文字与保存页码", { value0: s.source.parserVersion })}</p>}
        {!!s.source.pages.length && <label>{t("原 PDF 页码（本分块覆盖范围）")}<select value={s.sourcePage ?? "all"} onChange={event => c.page(event.target.value === "all" ? null : Number(event.target.value))}>
          <option value="all">{t("整个分块")}</option>{s.source.pages.map(page => <option key={page.page} value={page.page}>{t("第 {value0} 页 · UTF-16 [{value1}, {value2})", { value0: page.page, value1: page.start, value2: page.end })}</option>)}
        </select></label>}
        <p>{t("精确原文 UTF-16 [{value0}, {value1})；以下为已保存来源的原始切片。", { value0: sourceStart, value1: sourceEnd })}</p>
        {!!s.sourceTerms.length && <p>{t("高亮显示当前切片内实际出现的命中词；未出现的归一化匹配词不添加高亮。")}</p>}
        <pre className={styles.text}><Highlight content={s.source.content.slice(sourceStart - s.source.start, sourceEnd - s.source.start)} terms={s.sourceTerms} offset={sourceStart} /></pre>
        <SourceRecords source={s.source.source} rows={[[t("索引 ID"), s.source.indexId], [t("索引版本"), String(s.source.indexVersion)], [t("分块 ID"), s.source.id], [t("分块规则"), "itrade-utf16/v1"], [t("来源正文 SHA-256"), s.source.contentDigest],
          [t("原文件 ID"), s.source.fileId ?? t("未提供")], [t("原文件 SHA-256"), s.source.fileChecksum ?? t("未提供")], [t("解析版本"), s.source.parserVersion ?? t("无")]]} />
      </div>}
    </Modal>
  </section>;
}
function Connected({ props }: { props: KnowledgeIndexProps }) {
  const [controller] = useState(() => createKnowledgeIndexController({ api: props.api!, enterpriseId: props.enterprise!.id, permissions: props.permissions }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.setApi(props.api!); void controller.start(); }, [controller, props.api]);
  useLayoutEffect(() => () => controller.dispose(), [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate();
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <KnowledgeIndexView props={props} state={state} controller={controller} />;
}
export function KnowledgeIndexPanel(props: KnowledgeIndexProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.sessionKey || !props.permissions.view || !props.permissions.query) return <Alert type="warning" showIcon title={t("当前没有知识查询权限")} />;
  if (!props.api) return <Alert type="info" showIcon title={t("知识索引接口尚未接线，当前不可用")} />;
  return <Connected key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query])} props={props} />;
}
