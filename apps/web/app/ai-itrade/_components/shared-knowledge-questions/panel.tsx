"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { Alert, Button, Empty, Input, Modal } from "antd";
import { RetainedTabs, type PortalTab } from "../knowledge-portal/retained-tabs";
import { AiProgress } from "../ai-progress/ai-progress";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { questionStatus, formatTime } from "../enterprise-knowledge/model";
import { createSharedKnowledgeQuestionsController, type SharedKnowledgeQuestionsController, type SharedKnowledgeQuestionsState } from "./state";
import { type SharedKnowledgeQuestionsProps } from "./types";
import { normalizeQuestion } from "./model";
import styles from "./styles.module.css";

function Pager({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (n: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={styles.actions} aria-label={label}><Button disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} 页 · 共 {value1} 条", { value0: page, value1: total })}</span><Button disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</Button></nav>;
}
export function SharedKnowledgeQuestionsView({ props, state: s, controller: c }: { props: SharedKnowledgeQuestionsProps; state: SharedKnowledgeQuestionsState; controller: SharedKnowledgeQuestionsController }) {
  const t = useBusinessText(messages);
  const [active, setActive] = useState<string>(props.fixedSource ? "question" : props.initialTab ?? "question");
  const blocked = !!s.busy || s.denied || !props.api, result = s.result, q = result?.question;
  const sourceTrigger = useRef<HTMLButtonElement>(null);
  const tabs: PortalTab[] = [
      { id: "question", label: t("提问与回答"), view: <div className={styles.grid}>
        <section className={styles.card} aria-label={t("共享来源与问题")}>
          <h3>{props.fixedSource?.source.title ?? t("共享知识问答")}</h3>
          {!props.fixedSource && <div className={styles.field}><label htmlFor="shared-knowledge-questions-source">{t("有效共享发布与版本")}</label>
            <select id="shared-knowledge-questions-source" className={styles.select} value={s.selected ? s.selected.id : ""}
              disabled={blocked || !s.sources?.items.length} onChange={e => c.selectSource(e.target.value)}>
              <option value="">{t("请选择共享发布版本")}</option>{s.sources?.items.map(source => <option key={source.id}
                value={source.id}>{source.source.title} · {source.source.documentCode} · V{source.sourceRevision}</option>)}</select>
          </div>}
          {s.sources && !s.sources.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无当前可访问的有效共享发布，请联系资料管理员确认发布状态")} />}
          {s.selected && <p className={styles.hint}>{t("发布于 {value0} · 编号 {value1} · 版本 V{value2}", { value0: formatTime(s.selected.publishedAt), value1: s.selected.source.documentCode, value2: s.selected.sourceRevision })}</p>}
          {!props.fixedSource && <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.loadSources(1)}>{t("重新载入来源")}</Button></div>}
          {s.sources && <Pager label={t("来源分页")} page={s.sources.page} total={s.sources.total} disabled={blocked} onPage={n => void c.loadSources(n)} />}
          <form className={styles.field} onSubmit={event => { event.preventDefault(); void c.submit(); }}
            onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void c.submit(); } }}>
            <label htmlFor="shared-knowledge-questions-question">{t("共享知识问题")}</label><Input.TextArea id="shared-knowledge-questions-question" rows={3} maxLength={500} showCount
              value={s.query} disabled={blocked || !props.permissions.operate} onChange={e => c.setQuery(e.target.value)}
              placeholder={t("针对所选资料提出问题")} aria-describedby="shared-knowledge-questions-submit-hint" />
            <p id="shared-knowledge-questions-submit-hint" className={styles.hint}>{t("只使用所选单一版本作答。Ctrl/⌘ + Enter 可提交；服务失败后相同问题沿用原请求键重试。")}</p>
            <div className={styles.actions}>
              <Button htmlType="submit" type="primary" disabled={blocked || !props.permissions.operate || !s.selected || !normalizeQuestion(s.query) || normalizeQuestion(s.query).length > 500 || s.conflict}>{t("提交共享问答")}</Button>
            </div>
          </form>
        </section>
        <section className={styles.card} aria-label={t("问答结果")} aria-live="polite"><h3>{t("问答结果")}</h3>
          {!result || !q ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t(props.fixedSource ? "向所选发布版本提问，结果将在这里显示。" : "选择来源并提问，或打开本人历史，查看真实处理结果。")} /> : <>
            <div className={styles.actions}><strong>{t(questionStatus[q.status])}</strong><Button disabled={blocked} onClick={() => void c.open(q.id)}>{t("刷新同一任务")}</Button></div>
            <h4>{result.query}</h4><p className={styles.hint}>{t("{value0} · 发布于 {value1} · V{value2}", { value0: result.source.source.documentCode, value1: formatTime(result.source.publishedAt), value2: result.source.sourceRevision })}</p>
            {q.runtime && <p className={styles.hint}>{t("运行 {value0} · {value1}{value2}{value3}", { value0: q.runtime.runId, value1: q.runtime.status, value2: q.runtime.traceId ? ` · Trace ${q.runtime.traceId}` : "", value3: q.runtime.errorCode ? ` · ${q.runtime.errorCode}` : "" })}</p>}
            {q.status === "queued" && <p>{t("问题已排队；尚无可展示的已接受答案。请刷新同一任务查看进展。")}</p>}
            {q.status === "running" && <p>{t("原运行正在处理，等待原知识服务重新授权并保存结果。")}</p>}
            {q.status === "refused" && <Alert type="warning" title={t("资料不足，无法基于该来源回答。请补充资料后重新提问。")} />}
            {q.status === "failed" && <Alert type="error" title={t("原问答处理失败")} description={q.failureCode || t("可先刷新同一任务核实状态，或保留原问题重试。")} />}
            {q.status === "answered" && q.answer && <p className={styles.answer}>{q.answer}</p>}
            {q.citations.map(citation => <article className={styles.citation} key={citation.documentId}><h4>{t("来源依据 · {value0}", { value0: citation.title })}</h4><p>{citation.excerpt}</p>
              <ol>{citation.locations.map(l => <li key={l.start}><span>{t("UTF-16 字符位置 {value0}–{value1}（末位不含）", { value0: l.start, value1: l.end })}</span><blockquote>{l.text}</blockquote></li>)}</ol></article>)}
            <div className={styles.actions}><Button ref={sourceTrigger} disabled={blocked || !q.citations.length} onClick={() => void c.openSource()}>{t("重新核验原文位置")}</Button>
              {props.permissions.export && <Button disabled={blocked || !props.onExport} onClick={() => void c.exportQuestion()}>{t("按当前权限取回 JSON")}</Button>}</div>
          </>}
        </section></div> },
      ...(!props.fixedSource ? [{ id: "history", label: t("问答历史"), view: <aside className={styles.card} aria-label={t("本人共享问答历史")}><h3>{t("本人共享问答历史")}</h3><p className={styles.hint}>{t("本人 · 七天内 · 当前权限有效")}</p>
        <Button disabled={blocked} onClick={() => void c.loadHistory(1)}>{t("刷新历史")}</Button>
        {s.history && !s.history.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无当前可用的本人问答")} />}
        <ul className={styles.history}>{s.history?.items.map(row => <li key={row.question.id}><strong>{row.query}</strong><small>{t(questionStatus[row.question.status])} · {formatTime(row.question.createdAt)}</small>
          <small>{row.source.source.documentCode} · V{row.source.sourceRevision}</small><Button disabled={blocked} onClick={() => { setActive("question"); void c.open(row.question.id); }}>{t("打开问题")}</Button></li>)}</ul>
        {s.history && <Pager label={t("问答历史分页")} page={s.history.page} total={s.history.total} disabled={blocked} onPage={n => void c.loadHistory(n)} />}
      </aside> }] : []),
      ];
  return <section className={styles.root} aria-label={t("企业共享知识来源问答")}>
    {!props.fixedSource && <><header><p className={styles.eyebrow}>SHARED KNOWLEDGE</p><h2>{t("企业共享知识来源问答")}</h2><p>{t("{value0} · 本人问答范围", { value0: props.enterprise?.name ?? "" })}</p></header>
      <Alert type="info" showIcon title={t("使用当前有效的共享发布版本")} description={t("只基于所选发布版本回答；答案仅本人可见，保留七天。发布被替换或撤回、来源停用或权限变化后，历史、引用和导出也会停止访问。")} /></>}
    {!props.api && <Alert type="warning" title={t("问答服务尚未接通，操作暂不可用。")} />}
    {!props.permissions.operate && <Alert type="info" title={t("当前为只读模式，可查看本人可用的历史与来源。")} />}
    {localizeMessage(t, s.error) && <Alert role="alert" type="error" showIcon title={localizeMessage(t, s.error)} />}
    {(s.busy || q?.status === "queued" || q?.status === "running") && <AiProgress phase={q?.status === "running" ? "generating" : q?.status === "queued" ? "queued" : s.busy === "submit" ? "preparing" : "retrieving"} />}
    {props.fixedSource ? tabs[0].view
      : <RetainedTabs preRender label={t("共享知识问答")} active={active} onChange={setActive} tabs={tabs} />}
    <Modal title={t("重新核验的保存来源")} open={!!s.original} destroyOnHidden width={760} onCancel={c.closeSource}
      afterClose={() => sourceTrigger.current?.focus({ preventScroll: true })} footer={<Button onClick={c.closeSource}>{t("关闭原文")}</Button>}>
      {s.original && <>
      <p>{t("{value0} · 当前有效发布 · V{value1}", { value0: s.original.source.source.documentCode, value1: s.original.source.sourceRevision })}</p>
      <Alert type="info" title={t("本次问答绑定的不可变发布版本")} description={t("已重新核验当前发布与访问权限；后续私有草稿不会替换以下原文。")} />
      <dl className={styles.metadata}>{[[t("标题"), s.original.original.title], [t("发布编号"), s.original.source.id], [t("来源版本"), String(s.original.source.sourceRevision)],
        [t("版本保存时间"), s.original.original.updatedAt], ["SHA-256", s.original.original.checksum]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h3>{t("回答引用摘录")}</h3><p className={styles.answer}>{s.original.original.excerpt}</p>
      <h3>{t("发布版本原文")}</h3><pre className={styles.answer}>{s.original.original.content}</pre>
      <ol>{s.original.original.locations.map(l => <li key={l.start}><p>{t("UTF-16 位置 {value0}–{value1}（末位不含）", { value0: l.start, value1: l.end })}</p><blockquote>{l.text}</blockquote></li>)}</ol>
      </>}
    </Modal>
  </section>;
}
function Connected({ props }: { props: SharedKnowledgeQuestionsProps }) {
  const { api: configuredApi, onExport, fixedSource } = props, enterpriseId = props.enterprise!.id;
  const api = configuredApi!;
  const { view, operate, export: canExport } = props.permissions;
  const controller = useMemo(() => createSharedKnowledgeQuestionsController({ api, enterpriseId,
    permissions: { view, operate, export: canExport }, onExport, fixedSource }), [api, enterpriseId, view, operate, canExport, onExport, fixedSource]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", hidden); };
  }, [controller]);
  return <SharedKnowledgeQuestionsView props={props} state={state} controller={controller} />;
}
/** Client host creates the API using original SDK/fence; functions cannot cross RSC boundary. */
export function SharedKnowledgeQuestionsPanel(props: SharedKnowledgeQuestionsProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.sessionKey || !props.memberId || !props.permissions.view) return <Alert type="warning" title={t("当前身份没有共享知识访问权限")} />;
  const key = JSON.stringify([props.enterprise.id, props.sessionKey, props.memberId, props.permissions.view, props.permissions.operate, props.permissions.export]);
  if (!props.api) return <SharedKnowledgeQuestionsView props={props} state={unconnectedState} controller={unconnectedController} />;
  return <Connected key={key} props={props} />;
}

// No network or local fake owner when host wiring is absent. All controls are disabled.
const unconnectedController = createSharedKnowledgeQuestionsController({
  enterpriseId: "", permissions: { view: false, operate: false, export: false },
  api: null,
});
const unconnectedState = unconnectedController.getSnapshot();
