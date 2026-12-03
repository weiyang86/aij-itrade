"use client";

import { AiProgress } from "../ai-progress/ai-progress";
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
  return <span>{source.kind === "private" ? "本人资料" : "已发布共享资料"} · 原文版本 {source.sourceRevision}</span>;
}
function SourceRecords({ source, rows = [] }: { source: SourceSelector; rows?: readonly (readonly [string, string])[] }) {
  return <details className={styles.records} data-knowledge-records><summary>来源与运行记录</summary><dl>
    {[["来源 ID", source.documentId], ...(source.publicationId ? [["发布 ID", source.publicationId]] : []), ...rows].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl></details>;
}
function IndexLabel({ index }: { index: IndexDetail }) {
  return <><Tag color={index.state === "ready" ? "green" : index.state === "failed" ? "red" : "blue"}>{labels[index.state]}</Tag>
    <span>索引版本 {index.indexVersion} · {index.chunkCount} 个分块{index.active ? " · 当前可检索" : " · 非当前检索索引"}</span>
    {index.failureCode && <small>失败代码：{index.failureCode}</small>}</>;
}
function Pager<T>({ page, label, blocked, onPage }: { page: Page<T>; label: string; blocked: boolean; onPage: (page: number) => void }) {
  return <nav className={styles.pagination} aria-label={label}><Button size="small" disabled={blocked || page.page <= 1} onClick={() => onPage(page.page - 1)}>上一页</Button>
    <span>第 {page.page} / {Math.max(1, Math.ceil(page.total / page.pageSize))} 页 · 共 {page.total} 条</span>
    <Button size="small" disabled={blocked || page.page * page.pageSize >= page.total} onClick={() => onPage(page.page + 1)}>下一页</Button></nav>;
}
function Highlight({ content, terms, offset }: { content: string; terms: readonly string[]; offset: number }) {
  const ranges = highlightRanges(content, terms);
  const pieces = ranges.map((range, index) => { const before = content.slice(index ? ranges[index - 1].end : 0, range.start);
    return <span key={range.start}>{before}<mark data-utf16-start={offset + range.start} data-utf16-end={offset + range.end}>{content.slice(range.start, range.end)}</mark></span>; });
  return <>{pieces}{content.slice(ranges[ranges.length - 1]?.end ?? 0)}</>;
}
function Position({ chunk }: { chunk: ChunkView }) {
  return <><small>分块 {chunk.ordinal} · UTF-16 [{chunk.start}, {chunk.end}) · 段落 {chunk.paragraphs.join("、") || "无"}
    {chunk.pages.length > 0 && <> · PDF 页 {chunk.pages.map(p => p.page).join("、")}</>}</small></>;
}
export function KnowledgeIndexView({ props, state: s, controller: c }: { props: KnowledgeIndexProps; state: KnowledgeIndexState; controller: KnowledgeIndexController }) {
  const opener = useRef<HTMLElement | null>(null);
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended;
  const canBuild = props.permissions.view && props.permissions.query && props.permissions.operate && props.permissions.manage;
  const serverAllowsBuild = !s.selected || !s.indexes?.items.some(index => sameSource(index.source, s.selected!.source) && !index.capabilities.rebuild);
  const open = (chunk: ChunkView, terms: readonly string[], trigger: HTMLElement) => {
    opener.current = trigger;
    void c.openSource(chunk, terms);
  };
  const range = s.sourcePage === null ? null : s.source?.pages.find(p => p.page === s.sourcePage);
  const sourceStart = range?.start ?? s.source?.start ?? 0, sourceEnd = range?.end ?? s.source?.end ?? 0;
  return <section className={`${base.workbench} ${styles.workbench}`} aria-label="知识索引与来源定位" aria-busy={busy} data-knowledge-view="index">
    {(busy) && <AiProgress phase={s.pending === "build" ? "saving" : "retrieving"} />}
    <PageHeading className={base.heading} eyebrow="AI-iTrade / 知识索引" title="知识索引与来源定位"
      description={`${props.enterprise?.name ?? ""} · 已保存来源的分块与词法检索`} />
    <p className={base.hint}>检索已保存的资料分块，查看实际命中词与原文位置。使用词法匹配，不表示向量检索或全文覆盖。</p>
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {s.notice && <p role="status">{s.notice}</p>}
    {busy && <div className={styles.actions}><div role="status" aria-live="polite"><Spin size="small" /> 正在{s.pending}…</div><Button onClick={c.cancelPending}>取消等待</Button></div>}
    {s.suspended && <Alert type="info" title="页面离开后已清除来源内容" action={<Button onClick={() => void c.resume()}>重新加载当前企业</Button>} />}
    {!s.denied && !s.suspended && <>
      <div className={styles.toolbar}><span className={base.hint}>来源版本、索引和原文均按当前权限读取。</span>
        <Button disabled={blocked || !!s.binding} onClick={() => void c.load()}>刷新来源与索引</Button></div>
      <section className={base.panel} aria-label="词法检索">
        <h2 className={styles.heading}>检索资料内容</h2>
        <p className={base.hint}>检索当前有权访问的有效索引。来源版本选择仅用于构建，不改变本次检索范围。</p>
        <form className={styles.search} onSubmit={event => { event.preventDefault(); void c.search(); }}>
          <label htmlFor="knowledge-index-query">检索内容<Input id="knowledge-index-query" value={s.draft} maxLength={500} disabled={blocked}
            placeholder="例如：退款期限" onChange={event => c.edit(event.target.value)} /></label>
          <Button type="primary" htmlType="submit" disabled={blocked || !s.draft.trim()}>检索分块</Button>
        </form>
        {!s.hits && !busy && <p className={base.hint}>输入资料中的关键词，命中后可重新核验并定位原文。</p>}
        {s.hits && <><p className={base.hint}>“{s.query}” · 共 {s.hits.total} 个命中分块 · 命中词覆盖仅描述词法匹配。</p>
          {s.hits.items.length ? <ul className={base.records}>{s.hits.items.map(hit => <li key={`${hit.indexId}/${hit.id}`}>
            <div><strong>{hit.title}</strong><SourceLabel source={hit.source} /><Position chunk={hit} />
              <p className={styles.excerpt}>{hit.excerpt}</p><small>实际命中词：{hit.matchingTerms.join("、")}</small>
              <SourceRecords source={hit.source} rows={[["索引 ID", hit.indexId], ["索引版本", String(hit.indexVersion)], ["分块 ID", hit.id]]} /></div>
            <Button disabled={blocked} onClick={event => open(hit, hit.matchingTerms, event.currentTarget)}>定位原文</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有词法匹配分块，可调整检索内容" />}
          <Pager page={s.hits} label="检索分页" blocked={blocked} onPage={page => void c.search(page)} /></>}
      </section>
      <div className={styles.columns}>
        <section className={base.panel} aria-label="来源版本选择">
          <h2 className={styles.heading}>选择来源版本</h2>
          {!canBuild && <p className={base.hint}>当前为只读检索。构建需要企业操作及知识管理权限。</p>}
          {s.sources && <>{s.sources.items.length ? <fieldset className={styles.sources} disabled={blocked || !!s.binding}>
            <legend className={styles.srOnly}>可访问的精确来源版本</legend>
            {s.sources.items.map(item => <div key={sourceKey(item.source)} className={styles.sourceRow}><label className={styles.sourceChoice}>
              <input type="radio" name="knowledge-index-source" checked={!!s.selected && sourceKey(s.selected.source) === sourceKey(item.source)} onChange={() => c.select(item)} />
              <span><strong>{item.title}</strong><SourceLabel source={item.source} />
                <small>最新索引尝试版本：{item.latestIndexVersion ?? "无"}</small>
                {item.pages.length > 0 && <small>文字 PDF · {item.pages.length} 个原页码记录</small>}</span>
            </label><SourceRecords source={item.source} rows={[["来源正文 SHA-256", item.contentDigest], ["解析版本", item.parserVersion ?? "无"]]} /></div>)}
          </fieldset> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前没有可访问的来源版本" />}
            <Pager page={s.sources} label="来源分页" blocked={blocked || !!s.binding} onPage={page => void c.sourceListPage(page)} /></>}
          {s.selected && <p className={base.hint}>已选：{s.selected.title} · 原文版本 {s.selected.source.sourceRevision}</p>}
          {s.binding && <div className={styles.binding}><p>请求尚未确认时，重试保留相同来源、版本和请求标识。</p>
            <SourceRecords source={s.binding.source} rows={[["构建请求", s.binding.requestKey], ["预期最新尝试版本", String(s.binding.expectedIndexVersion ?? "无历史尝试")]]} /></div>}
          {!serverAllowsBuild && <p className={base.hint}>此来源的服务端能力当前仅允许查询。</p>}
          <div className={styles.actions}><Button type="primary" disabled={blocked || !canBuild || !serverAllowsBuild || !s.selected || s.conflict} onClick={() => void c.build()}>
            {s.binding ? "重试同一构建请求" : "构建 / 重建所选版本"}</Button>
            {(s.binding || s.conflict) && <Button disabled={blocked} onClick={() => void c.recheck()}>重新核对来源与版本</Button>}</div>
          {s.buildResult && <div className={styles.binding}><IndexLabel index={s.buildResult} />
            <p>本次服务端结果{ s.buildResult.idempotentReplay ? " · 同一请求回放" : ""}</p>
            <Button disabled={blocked} onClick={() => void c.openIndex(s.buildResult!)}>核验本次索引</Button></div>}
        </section>
        <section className={base.panel} aria-label="已保存索引">
          <h2 className={styles.heading}>已保存索引</h2>
          {s.indexes && <>{s.indexes.items.length ? <ul className={base.records}>{s.indexes.items.map(index => <li key={index.id}>
            <div><strong>{index.title}</strong><small><IndexLabel index={index} /></small><SourceLabel source={index.source} />
              <small>更新于 {new Date(index.updatedAt).toLocaleString("zh-CN")}</small>
              <SourceRecords source={index.source} rows={[["索引 ID", index.id], ["来源正文 SHA-256", index.contentDigest], ["分块规则", index.chunkerVersion]]} /></div>
            <Button disabled={blocked} onClick={() => void c.openIndex(index)}>查看分块</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前没有可访问的索引" />}
            <Pager page={s.indexes} label="索引分页" blocked={blocked} onPage={page => void c.indexListPage(page)} /></>}
        </section>
      </div>
      {s.detail && <section className={base.panel} aria-label="索引实际分块">
        <h2 className={styles.heading}>{s.detail.title} · 实际分块</h2><IndexLabel index={s.detail} />
        <p><SourceLabel source={s.detail.source} /></p><SourceRecords source={s.detail.source} rows={[["索引 ID", s.detail.id], ["来源正文 SHA-256", s.detail.contentDigest], ["分块规则", s.detail.chunkerVersion]]} />
        {s.detail.state !== "ready" && <Alert type={s.detail.state === "failed" ? "error" : "info"} title={s.detail.state === "failed" ? `此尝试失败：${s.detail.failureCode}` : "仍在构建中，尚无已就绪分块"} />}
        {s.chunks && <><ul className={base.records}>{s.chunks.items.map(chunk => <li key={chunk.id}>
          <div><Position chunk={chunk} /><p className={styles.excerpt}>{chunk.excerpt}</p>
            <SourceRecords source={chunk.source} rows={[["索引 ID", chunk.indexId], ["索引版本", String(chunk.indexVersion)], ["分块 ID", chunk.id]]} /></div>
          <Button disabled={blocked} onClick={event => open(chunk, [], event.currentTarget)}>核验原文</Button></li>)}</ul>
          <Pager page={s.chunks} label="分块分页" blocked={blocked} onPage={page => void c.chunkListPage(page)} /></>}
      </section>}
    </>}
    <Modal title="已核验的精确来源分块" open={!!s.source} width={800} destroyOnHidden focusable={{ focusTriggerAfterClose: false }} onCancel={c.closeSource}
      afterClose={() => { if (opener.current?.isConnected) opener.current.focus(); }} footer={<Button onClick={c.closeSource}>关闭原文</Button>}>
      {s.source && <div className={styles.sourceBody}><h3>{s.source.title}</h3><SourceLabel source={s.source.source} /><Position chunk={s.source} />
        {!s.source.fileId && s.source.parserVersion && <p>解析版本 {s.source.parserVersion} · 此处仅定位已授权资料文字与保存页码</p>}
        {!!s.source.pages.length && <label>原 PDF 页码（本分块覆盖范围）<select value={s.sourcePage ?? "all"} onChange={event => c.page(event.target.value === "all" ? null : Number(event.target.value))}>
          <option value="all">整个分块</option>{s.source.pages.map(page => <option key={page.page} value={page.page}>第 {page.page} 页 · UTF-16 [{page.start}, {page.end})</option>)}
        </select></label>}
        <p>精确原文 UTF-16 [{sourceStart}, {sourceEnd})；以下为已保存来源的原始切片。</p>
        {!!s.sourceTerms.length && <p>高亮显示当前切片内实际出现的命中词；未出现的归一化匹配词不添加高亮。</p>}
        <pre className={styles.text}><Highlight content={s.source.content.slice(sourceStart - s.source.start, sourceEnd - s.source.start)} terms={s.sourceTerms} offset={sourceStart} /></pre>
        <SourceRecords source={s.source.source} rows={[["索引 ID", s.source.indexId], ["索引版本", String(s.source.indexVersion)], ["分块 ID", s.source.id], ["分块规则", "itrade-utf16/v1"], ["来源正文 SHA-256", s.source.contentDigest],
          ["原文件 ID", s.source.fileId ?? "未提供"], ["原文件 SHA-256", s.source.fileChecksum ?? "未提供"], ["解析版本", s.source.parserVersion ?? "无"]]} />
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
  if (!props.enterprise) return <Empty description="请先选择已授权企业" />;
  if (!props.sessionKey || !props.permissions.view || !props.permissions.query) return <Alert type="warning" showIcon title="当前没有知识查询权限" />;
  if (!props.api) return <Alert type="info" showIcon title="知识索引接口尚未接线，当前不可用" />;
  return <Connected key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query])} props={props} />;
}
