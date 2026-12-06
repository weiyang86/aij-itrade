"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { AiProgress } from "../ai-progress/ai-progress";
import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Tag } from "antd";
import { formatTime, questionStatus } from "../enterprise-knowledge/model";
import styles from "./styles.module.css";
import { createIndexedKnowledgeQuestionsController, type IndexedKnowledgeQuestionsController, type IndexedKnowledgeQuestionsState } from "./state";
import { validQuestion } from "./model";
import type { IndexedKnowledgeQuestionsProps } from "./types";

function Pager({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (n: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={styles.pagination} aria-label={label}><Button size="small" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} / {value1} 页 · 共 {value2} 条", { value0: page, value1: Math.max(1, Math.ceil(total / 20)), value2: total })}</span><Button size="small" disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</Button></nav>;
}
export function IndexedKnowledgeQuestionsView({ props, state: s, controller: c }: {
  props: IndexedKnowledgeQuestionsProps; state: IndexedKnowledgeQuestionsState; controller: IndexedKnowledgeQuestionsController;
}) {
  const t = useBusinessText(messages);
  const blocked = !!s.busy || s.denied || !props.api || !props.permissions.query;
  const canSubmit = props.permissions.operate && props.permissions.modelExecute, result = s.result, q = result?.question;
  const citationTrigger = useRef<HTMLElement | null>(null);
  return <section className={styles.root} aria-label={t("持久分块知识问答")} aria-busy={!!s.busy} data-knowledge-view="questions">
    <header className={styles.heading}><p className={styles.eyebrow}>{t("AI-iTrade / 知识问答")}</p><h2>{t("向资料提问，查看回答依据")}</h2><p>{t("{value0} · 本人问答 · 七天保留", { value0: props.enterprise?.name ?? "" })}</p></header>
    <p className={styles.hint}>{t("基于所选索引中的实际分块做词法检索；引用可核对资料版本、UTF-16 位置与 PDF 页码。")}</p>
    {!props.api && <Alert type="warning" title={t("原问答服务尚未接通，操作暂不可用。")} />}
    {!canSubmit && <Alert type="info" title={t("当前为只读模式，可查看已授权的本人历史与引用。提交需要业务操作及原模型执行权限。")} />}
    {localizeMessage(t, s.error) && <Alert role="alert" type="error" showIcon title={localizeMessage(t, s.error)} />}
    {(s.busy || q?.status === "queued" || q?.status === "running") && <AiProgress phase={q?.status === "running" ? "generating" : q?.status === "queued" ? "queued" : s.busy === "submit" ? "preparing" : "retrieving"} />}
    <div className={styles.grid}><div className={styles.stack}>
      <section className={styles.card} aria-label={t("选择索引与提问")}><h3>{t("选择索引与提问")}</h3>
        <div className={styles.field}><label htmlFor="indexed-knowledge-index">{t("选择可查询资料")}</label>
          <select id="indexed-knowledge-index" className={styles.select} value={s.selected?.id ?? ""} disabled={blocked || !s.indexes?.items.length}
            onChange={e => c.selectIndex(e.target.value)}><option value="">{t("请选择有效索引")}</option>{s.indexes?.items.map(i => <option key={i.id} value={i.id}>
              {t("{value0} · {value1} V{value2} · 索引 V{value3}", { value0: i.title, value1: i.source.kind === "shared" ? t("共享发布") : t("私有资料"), value2: i.source.sourceRevision, value3: i.indexVersion })}</option>)}</select>
        </div>
        {s.indexes && !s.indexes.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无可查询的有效持久索引，请联系具有知识管理权限的成员构建索引。")} />}
        {s.selected && <p className={styles.hint}>{t("{value0} 个实际分块 · 来源 V{value1} · 索引 V{value2}", { value0: s.selected.chunkCount, value1: s.selected.source.sourceRevision, value2: s.selected.indexVersion })}</p>}
        <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.loadIndexes(1)}>{t("重新载入索引")}</Button></div>
        {s.indexes && <Pager label={t("索引分页")} page={s.indexes.page} total={s.indexes.total} disabled={blocked} onPage={n => void c.loadIndexes(n)} />}
        <form className={styles.field} onSubmit={event => { event.preventDefault(); void c.submit(); }} onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void c.submit(); }
        }}><label htmlFor="indexed-knowledge-query">{t("知识问题")}</label>
          <Input.TextArea id="indexed-knowledge-query" rows={3} maxLength={500} showCount value={s.query} disabled={blocked || !canSubmit}
            onChange={e => c.setQuery(e.target.value)} placeholder={t("针对所选资料提出问题")} aria-describedby="indexed-knowledge-hint" />
          <p id="indexed-knowledge-hint" className={styles.hint}>{t("最多检索四个真实分块。Ctrl/⌘ + Enter 提交；结果未确认时重试同一问题会沿用原请求。")}</p>
          <div className={styles.actions}><Button type="primary" htmlType="submit" disabled={blocked || !canSubmit || !s.selected || !validQuestion(s.query) || s.conflict}>{t("提交分块问答")}</Button></div>
        </form>
      </section>
      <aside className={styles.card} aria-label={t("本人分块问答历史")}><div className={styles.sectionHeading}><h3>{t("本人问答历史")}</h3>
        <Button size="small" disabled={blocked} onClick={() => void c.loadHistory(1)}>{t("刷新历史")}</Button></div><p className={styles.hint}>{t("七天内 · 每次读取重新核验")}</p>
        {s.history && !s.history.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无当前可访问的本人问答，可先选资料提问。")} />}
        {!s.history && !s.busy && <p className={styles.hint}>{t("刷新历史，读取当前身份可访问的问题。")}</p>}
        <ul className={styles.history}>{s.history?.items.map(row => <li key={row.question.id} data-current={row.question.id === q?.id || undefined}><strong>{row.query}</strong><small>{t(questionStatus[row.question.status])} · {formatTime(row.question.createdAt)}</small>
          <small>{t("{value0} · 来源 V{value1} · 索引 V{value2}", { value0: row.index.title, value1: row.index.source.sourceRevision, value2: row.index.indexVersion })}</small><Button size="small" disabled={blocked} aria-current={row.question.id === q?.id ? "true" : undefined} onClick={() => void c.open(row.question.id)}>{t("打开问题")}</Button></li>)}</ul>
        {s.history && <Pager label={t("问答历史分页")} page={s.history.page} total={s.history.total} disabled={blocked} onPage={n => void c.loadHistory(n)} />}
      </aside>
    </div>
      <section className={styles.card} aria-label={t("分块问答结果")} aria-live="polite" data-knowledge-result><div className={styles.sectionHeading}><h3>{t("当前回答")}</h3>{q && <Tag>{t(questionStatus[q.status])}</Tag>}</div>
        {!result || !q ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("选择有效索引并提问，或打开本人历史查看实际结果。")} /> : <>
          <h4 className={styles.question}>{result.query}</h4><p className={styles.hint}>{t("{value0} · 来源 V{value1} · 索引 V{value2}{value3}", { value0: result.index.title, value1: result.index.source.sourceRevision, value2: result.index.indexVersion, value3: !result.index.active ? t(" · 已重建的历史索引") : "" })}</p>
          {q.status === "queued" && <p>{t("问题已排队，尚无原服务已接受的答案。请刷新同一问题查看进展。")}</p>}
          {q.status === "running" && <p>{t("原运行正在处理，等待重新授权并保存结果。")}</p>}
          {q.status === "refused" && <Alert type="warning" title={t("当前分块资料不足，无法形成有依据的答案。")} description={t("请缩小问题范围，或选择含有相关内容的有效资料。")} />}
          {q.status === "failed" && <Alert type="error" title={t("原问答处理失败")} description={t("可先刷新同一问题核实原运行状态；错误代码可在来源与运行记录中查看。")} />}
          {q.status === "answered" && q.answer && <p className={styles.answer}>{q.answer}</p>}
          <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.open(q.id)}>{t("刷新同一问题")}</Button><span className={styles.hint}>{t("只读取当前问题，不重新调用模型。")}</span></div>
          <details className={styles.records} data-knowledge-records><summary>{t("来源与运行记录")}</summary>
            <dl className={styles.metadata}>{[[t("问题 ID"), q.id], [t("索引 ID"), result.index.id], [t("来源 ID"), result.index.source.documentId], [t("来源 SHA-256"), result.index.contentDigest],
              [t("检索方式"), result.mode], [t("创建时间"), formatTime(q.createdAt)], [t("更新时间"), formatTime(q.updatedAt)],
              ...(q.runtime ? [["Run", q.runtime.runId], [t("运行状态"), q.runtime.status], [t("提示版本"), q.runtime.promptVersion], ["Trace", q.runtime.traceId ?? t("无")], [t("运行错误"), q.runtime.errorCode ?? t("无")]] : []),
              ...(q.failureCode ? [[t("失败代码"), q.failureCode]] : [])].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </details>
          <div className={styles.sourceHeading}><h3>{t("回答引用")}</h3><p className={styles.hint}>{t("引用摘录用于核对回答依据，不代表全文覆盖。")}</p></div>
          {!q.citations.length && <p className={styles.hint}>{t("当前状态尚无已保存的回答引用。可先核对下方实际检索分块。")}</p>}
          {q.citations.map((citation, n) => <article className={styles.citation} key={`${citation.documentId}-${n}`}><h4>{t("回答引用 · {value0}", { value0: citation.title })}</h4>
            <ol>{citation.locations.map(l => <li key={`${l.start}-${l.end}`}><span>{t("UTF-16 {value0}–{value1}（末位不含）", { value0: l.start, value1: l.end })}</span><blockquote>{l.text}</blockquote></li>)}</ol></article>)}
          <h4 className={styles.sourceHeading}>{t("检索命中与问答引用分块")}</h4><p className={styles.hint}>{t("以下为持久检索命中的准确分块；原问答链从中核验引用并按既有长度限制向模型提供引用摘录，不表示完整分块或整篇资料均已送入模型。点击时重新检查来源和访问权限。")}</p>
          {result.inputChunks.map(chunk => <article className={styles.citation} key={chunk.id}><strong>{t("分块 {value0}", { value0: chunk.ordinal })}</strong>
            <p className={styles.hint}>{t("UTF-16 {value0}–{value1}（末位不含）{value2}", { value0: chunk.start, value1: chunk.end, value2: chunk.pages.length ? t(" · PDF 第 {value0} 页", { value0: chunk.pages.map(p => p.page).join("、") }) : t(" · 无 PDF 页码") })}</p>
            <p>{chunk.excerpt}</p><Button disabled={blocked} onClick={event => { citationTrigger.current = event.currentTarget; void c.openCitation(chunk.id); }}>{t("重新核验分块 {value0} 原文", { value0: chunk.ordinal })}</Button>
          </article>)}
          <p className={styles.nextStep}>{t("下一步：打开引用原文，核对资料版本和具体位置后再用于业务判断。来源失效时请重新选择资料。")}</p>
        </>}
      </section>
    </div>
    <p className={styles.hint}>{t("重建索引后，有效来源的旧引用继续保留。来源撤回、替换、删除或权限失效后停止访问；过期问题不再提供引用。")}</p>
    <Modal title={t("重新核验的原文分块")} open={!!s.citation} destroyOnHidden width={760} onCancel={c.closeCitation}
      afterClose={() => citationTrigger.current?.focus({ preventScroll: true })} footer={<Button onClick={c.closeCitation}>{t("关闭分块原文")}</Button>}>
      {s.citation && <><p>{t("{value0} · 来源 V{value1} · 索引 V{value2}", { value0: s.citation.index.title, value1: s.citation.index.source.sourceRevision, value2: s.citation.index.indexVersion })}</p>
        <p>{t("UTF-16 {value0}–{value1}（末位不含） · {value2}", { value0: s.citation.chunk.start, value1: s.citation.chunk.end, value2: s.citation.chunk.pages.length ? t("PDF 第 {value0} 页", { value0: s.citation.chunk.pages.map(p => p.page).join("、") }) : t("无 PDF 页码") })}</p>
        <pre className={styles.sourceText}>{s.citation.chunk.content}</pre>
        <details className={styles.records}><summary>{t("来源与运行记录")}</summary><dl className={styles.metadata}>{[[t("问题 ID"), s.citation.questionId], [t("索引 ID"), s.citation.index.id], [t("分块 ID"), s.citation.chunk.id],
          [t("来源 SHA-256"), s.citation.chunk.contentDigest], [t("原文件 ID"), s.citation.chunk.fileId ?? t("未提供")], [t("原文件 SHA-256"), s.citation.chunk.fileChecksum ?? t("未提供")], [t("解析版本"), s.citation.chunk.parserVersion ?? t("无")],
          [t("PDF 页范围（UTF-16）"), s.citation.chunk.pages.length ? s.citation.chunk.pages.map(p => `${p.page}（${p.start}–${p.end}）`).join("、") : t("无 PDF 页码")]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details></>}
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
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.sessionKey || !props.memberId || !props.permissions.view || !props.permissions.query) return <Alert type="warning" title={t("当前身份没有知识查询权限")} />;
  if (!props.api) return <IndexedKnowledgeQuestionsView props={props} state={unconnected.getSnapshot()} controller={unconnected} />;
  const key = JSON.stringify([props.enterprise.id, props.sessionKey, props.memberId, props.permissions]);
  return <Connected key={key} props={props} />;
}
const unconnected = createIndexedKnowledgeQuestionsController({ api: null, enterpriseId: "", permissions: { view: false, operate: false, query: false, modelExecute: false } });
