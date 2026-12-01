"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Spin, Tag } from "antd";
import { formatTime, questionStatus } from "../enterprise-knowledge/model";
import styles from "../shared-knowledge-questions/styles.module.css";
import { createIndexedKnowledgeQuestionsController, type IndexedKnowledgeQuestionsController, type IndexedKnowledgeQuestionsState } from "./state";
import { validQuestion } from "./model";
import type { IndexedKnowledgeQuestionsProps } from "./types";

function Pager({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (n: number) => void; label: string }) {
  return <nav className={styles.actions} aria-label={label}><Button disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>上一页</Button>
    <span>第 {page} 页 · 共 {total} 条</span><Button disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>下一页</Button></nav>;
}
export function IndexedKnowledgeQuestionsView({ props, state: s, controller: c }: {
  props: IndexedKnowledgeQuestionsProps; state: IndexedKnowledgeQuestionsState; controller: IndexedKnowledgeQuestionsController;
}) {
  const blocked = !!s.busy || s.denied || !props.api || !props.permissions.query;
  const canSubmit = props.permissions.operate && props.permissions.modelExecute, result = s.result, q = result?.question;
  const citationTrigger = useRef<HTMLElement | null>(null);
  return <section className={styles.root} aria-label="持久分块知识问答">
    <header><h2>持久分块知识问答</h2><p>{props.enterprise?.name} · 本人问答 · 七天保留</p></header>
    <Alert type="info" showIcon title="基于已保存的实际分块回答" description="检索模式 chunk-lexical/v1。只使用所选索引中的实际分块，引用保留原文 UTF-16 位置与 PDF 页码。重建索引后，有效来源的旧引用继续保留；来源撤回、替换、删除或权限失效后停止访问。" />
    {!props.api && <Alert type="warning" title="原问答服务尚未接通，操作暂不可用。" />}
    {!canSubmit && <Alert type="info" title="当前为只读模式，可查看已授权的本人历史与引用。提交需要业务操作及原模型执行权限。" />}
    {s.error && <Alert role="alert" type="error" showIcon title={s.error} />}
    {s.busy && <div role="status" aria-live="polite"><Spin size="small" /> {s.busy === "submit" ? "正在提交至原知识运行时，请勿重复操作…" : "正在重新核验来源与权限…"}</div>}
    <div className={styles.grid}><div className={styles.stack}>
      <section className={styles.card} aria-label="选择索引与提问"><h3>选择索引与提问</h3>
        <div className={styles.field}><label htmlFor="indexed-knowledge-index">当前可查询的持久索引</label>
          <select id="indexed-knowledge-index" className={styles.select} value={s.selected?.id ?? ""} disabled={blocked || !s.indexes?.items.length}
            onChange={e => c.selectIndex(e.target.value)}><option value="">请选择有效索引</option>{s.indexes?.items.map(i => <option key={i.id} value={i.id}>
              {i.title} · {i.source.kind === "shared" ? "共享发布" : "私有资料"} V{i.source.sourceRevision} · 索引 V{i.indexVersion}</option>)}</select>
        </div>
        {s.indexes && !s.indexes.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可查询的有效持久索引，请联系具有知识管理权限的成员构建索引。" />}
        {s.selected && <p className={styles.hint}>{s.selected.chunkCount} 个实际分块 · 来源 V{s.selected.source.sourceRevision} · 索引 V{s.selected.indexVersion}</p>}
        <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.loadIndexes(1)}>重新载入索引</Button></div>
        {s.indexes && <Pager label="索引分页" page={s.indexes.page} total={s.indexes.total} disabled={blocked} onPage={n => void c.loadIndexes(n)} />}
        <form className={styles.field} onSubmit={event => { event.preventDefault(); void c.submit(); }} onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void c.submit(); }
        }}><label htmlFor="indexed-knowledge-query">知识问题</label>
          <Input.TextArea id="indexed-knowledge-query" rows={3} maxLength={500} showCount value={s.query} disabled={blocked || !canSubmit}
            onChange={e => c.setQuery(e.target.value)} placeholder="针对所选资料提出问题" aria-describedby="indexed-knowledge-hint" />
          <p id="indexed-knowledge-hint" className={styles.hint}>最多使用四个真实分块。Ctrl/⌘ + Enter 提交；请求结果未确认时，同一问题重试保留原请求键。</p>
          <div className={styles.actions}><Button type="primary" htmlType="submit" disabled={blocked || !canSubmit || !s.selected || !validQuestion(s.query) || s.conflict}>提交分块问答</Button></div>
        </form>
      </section>
      <section className={styles.card} aria-label="分块问答结果" aria-live="polite"><h3>问答结果</h3>
        {!result || !q ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择有效索引并提问，或打开本人历史查看实际结果。" /> : <>
          <div className={styles.actions}><Tag>{questionStatus[q.status]}</Tag><Button disabled={blocked} onClick={() => void c.open(q.id)}>刷新同一问题</Button></div>
          <h4>{result.query}</h4><p className={styles.hint}>{result.mode} · {result.index.title} · 来源 V{result.index.source.sourceRevision} · 索引 V{result.index.indexVersion}{!result.index.active ? " · 已重建的历史索引" : ""}</p>
          {q.runtime && <p className={styles.hint}>Run {q.runtime.runId} · {q.runtime.status}{q.runtime.traceId ? ` · Trace ${q.runtime.traceId}` : ""}{q.runtime.errorCode ? ` · ${q.runtime.errorCode}` : ""}</p>}
          {q.status === "queued" && <p>问题已排队，尚无原服务已接受的答案。请刷新同一问题查看进展。</p>}
          {q.status === "running" && <p>原运行正在处理，等待重新授权并保存结果。</p>}
          {q.status === "refused" && <Alert type="warning" title="当前分块资料不足，无法形成有依据的答案。" />}
          {q.status === "failed" && <Alert type="error" title="原问答处理失败" description={q.failureCode || "可先刷新同一问题核实原运行状态。"} />}
          {q.status === "answered" && q.answer && <p className={styles.answer}>{q.answer}</p>}
          {q.citations.map((citation, n) => <article className={styles.citation} key={`${citation.documentId}-${n}`}><h4>回答引用 · {citation.title}</h4><p>{citation.excerpt}</p>
            <ol>{citation.locations.map(l => <li key={`${l.start}-${l.end}`}><span>UTF-16 {l.start}–{l.end}（末位不含）</span><blockquote>{l.text}</blockquote></li>)}</ol></article>)}
          <h4>检索命中与问答引用分块</h4><p className={styles.hint}>以下为持久检索命中的准确分块；原问答链从中核验引用并按既有长度限制向模型提供引用摘录，不表示完整分块或整篇资料均已送入模型。点击时重新检查来源和访问权限。</p>
          {result.inputChunks.map(chunk => <article className={styles.citation} key={chunk.id}><strong>分块 {chunk.ordinal}</strong>
            <p className={styles.hint}>UTF-16 {chunk.start}–{chunk.end}（末位不含）{chunk.pages.length ? ` · PDF 第 ${chunk.pages.map(p => p.page).join("、")} 页` : " · 无 PDF 页码"}</p>
            <p>{chunk.excerpt}</p><Button disabled={blocked} onClick={event => { citationTrigger.current = event.currentTarget; void c.openCitation(chunk.id); }}>重新核验分块 {chunk.ordinal} 原文</Button>
          </article>)}
        </>}
      </section>
    </div><aside className={styles.card} aria-label="本人分块问答历史"><h3>本人分块问答历史</h3><p className={styles.hint}>七天内 · 每次读取重新核验</p>
      <Button disabled={blocked} onClick={() => void c.loadHistory(1)}>刷新历史</Button>
      {s.history && !s.history.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无当前可访问的本人问答" />}
      <ul className={styles.history}>{s.history?.items.map(row => <li key={row.question.id}><strong>{row.query}</strong><small>{questionStatus[row.question.status]} · {formatTime(row.question.createdAt)}</small>
        <small>{row.index.title} · 来源 V{row.index.source.sourceRevision} · 索引 V{row.index.indexVersion}</small><Button disabled={blocked} onClick={() => void c.open(row.question.id)}>打开问题</Button></li>)}</ul>
      {s.history && <Pager label="问答历史分页" page={s.history.page} total={s.history.total} disabled={blocked} onPage={n => void c.loadHistory(n)} />}
    </aside></div>
    <Modal title="重新核验的原文分块" open={!!s.citation} destroyOnHidden width={760} onCancel={c.closeCitation}
      afterClose={() => citationTrigger.current?.focus({ preventScroll: true })} footer={<Button onClick={c.closeCitation}>关闭分块原文</Button>}>
      {s.citation && <><p>{s.citation.index.title} · 来源 V{s.citation.index.source.sourceRevision} · 索引 V{s.citation.index.indexVersion}</p>
        <dl className={styles.metadata}>{[["问题 ID", s.citation.questionId], ["索引 ID", s.citation.index.id], ["分块 ID", s.citation.chunk.id],
          ["来源 SHA-256", s.citation.chunk.contentDigest], ["UTF-16 位置", `${s.citation.chunk.start}–${s.citation.chunk.end}（末位不含）`],
          ["PDF 页码", s.citation.chunk.pages.length ? s.citation.chunk.pages.map(p => `${p.page}（${p.start}–${p.end}）`).join("、") : "无 PDF 页码"]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <pre className={styles.answer} style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>{s.citation.chunk.content}</pre></>}
    </Modal>
  </section>;
}
function Connected({ props }: { props: IndexedKnowledgeQuestionsProps }) {
  const { api, permissions: { view, operate, query, modelExecute } } = props, enterpriseId = props.enterprise!.id;
  const controller = useMemo(() => createIndexedKnowledgeQuestionsController({ api, enterpriseId, permissions: { view, operate, query, modelExecute } }),
    [api, enterpriseId, view, operate, query, modelExecute]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", hidden); };
  }, [controller]);
  return <IndexedKnowledgeQuestionsView props={props} state={state} controller={controller} />;
}
/** Root client host supplies original SDK/fence; function props never cross an RSC boundary. */
export function IndexedKnowledgeQuestionsPanel(props: IndexedKnowledgeQuestionsProps) {
  if (!props.enterprise) return <Empty description="请先选择已授权企业" />;
  if (!props.sessionKey || !props.memberId || !props.permissions.view || !props.permissions.query) return <Alert type="warning" title="当前身份没有知识查询权限" />;
  if (!props.api) return <IndexedKnowledgeQuestionsView props={props} state={unconnected.getSnapshot()} controller={unconnected} />;
  const key = JSON.stringify([props.enterprise.id, props.sessionKey, props.memberId, props.permissions]);
  return <Connected key={key} props={props} />;
}
const unconnected = createIndexedKnowledgeQuestionsController({ api: null, enterpriseId: "", permissions: { view: false, operate: false, query: false, modelExecute: false } });
