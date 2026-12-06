"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { Alert, Button, Empty, Input, Modal } from "antd";
import { AiProgress } from "../ai-progress/ai-progress";
import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { KnowledgeCitationDetails } from "../../../components/client-knowledge-citation";
import { questionStatus, formatTime } from "../enterprise-knowledge/model";
import { createTradeNewsController, type TradeNewsController, type TradeNewsState } from "./state";
import { categories, type TradeNewsProps } from "./types";
import styles from "./styles.module.css";

function Pager({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (n: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={styles.actions} aria-label={label}><Button disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} 页 · 共 {value1} 条", { value0: page, value1: total })}</span><Button disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</Button></nav>;
}
export function TradeNewsView({ props, state: s, controller: c }: { props: TradeNewsProps; state: TradeNewsState; controller: TradeNewsController }) {
  const t = useBusinessText(messages);
  const blocked = !!s.busy || s.denied, result = s.result, q = result?.question;
  const sourceTrigger = useRef<HTMLButtonElement>(null);
  return <section className={styles.root} aria-label={t("贸易资讯与有来源问答")}>
    <header><p className={styles.eyebrow}>TRADE NEWS</p><h2>{t("贸易资讯与有来源问答")}</h2><p>{t("{value0} · 本人资料范围", { value0: props.enterprise?.name ?? "" })}</p></header>
    <Alert type="info" showIcon title={t("合成资料样例")} description={t("三个入口均使用服务端已登记的合成资料，不实时抓取，不代表现行法规、市场行情或政策结论。问答保留七天，实际使用前请人工核实。")} />
    {!props.permissions.operate && <Alert type="info" title={t("当前为只读模式，可查看本人可用的历史与来源。")} />}
    {localizeMessage(t, s.error) && <Alert role="alert" type="error" showIcon title={localizeMessage(t, s.error)} />}
    {(s.busy || q?.status === "queued" || q?.status === "running") && <AiProgress phase={q?.status === "running" ? "generating" : q?.status === "queued" ? "queued" : s.busy === "submit" ? "preparing" : "retrieving"} />}
    <div className={styles.grid}>
      <div className={styles.stack}>
        <section className={styles.card} aria-label={t("资讯来源与问题")}>
          <h3>{t("贸易资讯问答")}</h3>
          <div className={styles.actions} aria-label={t("资讯类别")}>{Object.entries(categories).map(([key, label]) => <Button key={key}
            type={s.category === key ? "primary" : "default"} aria-pressed={s.category === key} disabled={s.denied}
            onClick={() => void c.chooseCategory(key as keyof typeof categories)}>{t(label)}</Button>)}</div>
          <div className={styles.field}><label htmlFor="trade-news-source">{t("已保存来源与版本")}</label>
            <select id="trade-news-source" className={styles.select} value={s.selected ? `${s.selected.sourceDocumentId}:${s.selected.sourceRevision}` : ""}
              disabled={blocked || !s.sources?.items.length} onChange={e => c.selectSource(e.target.value)}>
              <option value="">{t("请选择来源版本")}</option>{s.sources?.items.map(source => <option key={`${source.sourceDocumentId}:${source.sourceRevision}`}
                value={`${source.sourceDocumentId}:${source.sourceRevision}`}>{source.title} · {source.documentCode} · {source.sampleDate} · V{source.sourceRevision}</option>)}</select>
          </div>
          {s.sources && !s.sources.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("该类暂无已登记且当前可访问的合成来源")} />}
          {s.selected && <p className={styles.hint}>{t("{value0} · 样例日期 {value1} · 编号 {value2} · 版本 V{value3}", { value0: t(categories[s.selected.category]), value1: s.selected.sampleDate, value2: s.selected.documentCode, value3: s.selected.sourceRevision })}</p>}
          <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.loadSources(1)}>{t("重新载入来源")}</Button></div>
          {s.sources && <Pager label={t("来源分页")} page={s.sources.page} total={s.sources.total} disabled={blocked} onPage={n => void c.loadSources(n)} />}
          <form className={styles.field} onSubmit={event => { event.preventDefault(); void c.submit(); }}
            onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void c.submit(); } }}>
            <label htmlFor="trade-news-question">{t("资讯问题")}</label><Input.TextArea id="trade-news-question" rows={3} maxLength={500} showCount
              value={s.query} disabled={blocked || !props.permissions.operate} onChange={e => c.setQuery(e.target.value)}
              placeholder={t("针对所选资料提出问题")} aria-describedby="trade-news-submit-hint" />
            <p id="trade-news-submit-hint" className={styles.hint}>{t("只使用所选单一版本作答。Ctrl/⌘ + Enter 可提交；服务失败后相同问题沿用原请求键重试。")}</p>
            <div className={styles.actions}>
              <Button htmlType="submit" type="primary" disabled={blocked || !props.permissions.operate || !s.selected || !s.query.trim() || s.query.length > 500 || s.conflict}>{t("提交来源问答")}</Button>
            </div>
          </form>
        </section>
        <section className={styles.card} aria-label={t("问答结果")} aria-live="polite"><h3>{t("问答结果")}</h3>
          {!result || !q ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("选择来源并提问，或打开本人历史，查看真实处理结果。")} /> : <>
            <div className={styles.actions}><strong>{t(questionStatus[q.status])}</strong><Button disabled={blocked} onClick={() => void c.open(q.id)}>{t("刷新同一任务")}</Button></div>
            <h4>{result.query}</h4><p className={styles.hint}>{t(categories[result.source.category])} · {result.source.documentCode} · {result.source.sampleDate} · V{result.source.sourceRevision}</p>
            {q.runtime && <p className={styles.hint}>{t("原运行 {value0} · {value1}{value2}", { value0: q.runtime.runId, value1: q.runtime.status, value2: q.runtime.errorCode ? ` · ${q.runtime.errorCode}` : "" })}</p>}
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
        </section>
      </div>
      <aside className={styles.card} aria-label={t("资讯问答历史")}><h3>{t("资讯问答历史")}</h3><p className={styles.hint}>{t("本人 · 七天内 · 当前权限有效")}</p>
        <Button disabled={blocked} onClick={() => void c.loadHistory(1)}>{t("刷新历史")}</Button>
        {s.history && !s.history.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无当前可用的本人问答")} />}
        <ul className={styles.history}>{s.history?.items.map(row => <li key={row.question.id}><strong>{row.query}</strong><small>{t(questionStatus[row.question.status])} · {formatTime(row.question.createdAt)}</small>
          <small>{t(categories[row.source.category])} · {row.source.documentCode} · V{row.source.sourceRevision}</small><Button disabled={blocked} onClick={() => void c.open(row.question.id)}>{t("打开问题")}</Button></li>)}</ul>
        {s.history && <Pager label={t("问答历史分页")} page={s.history.page} total={s.history.total} disabled={blocked} onPage={n => void c.loadHistory(n)} />}
      </aside>
    </div>
    <Modal title={t("重新核验的保存来源")} open={!!s.original} destroyOnHidden width={760} onCancel={c.closeSource}
      afterClose={() => sourceTrigger.current?.focus({ preventScroll: true })} footer={<Button onClick={c.closeSource}>{t("关闭原文")}</Button>}>
      {s.original && <>
      <p>{t("{value0} · 合成样例 · {value1} · V{value2}", { value0: t(categories[s.original.source.category]), value1: s.original.source.sampleDate, value2: s.original.source.sourceRevision })}</p>
      <KnowledgeCitationDetails source={{ ...s.original.original, questionId: s.original.original.questionId! }} immutableHistoryAvailable />
      <ol>{s.original.original.locations.map(l => <li key={l.start}><p>{t("UTF-16 位置 {value0}–{value1}（末位不含）", { value0: l.start, value1: l.end })}</p><blockquote>{l.text}</blockquote></li>)}</ol>
      </>}
    </Modal>
  </section>;
}
function Connected({ props }: { props: TradeNewsProps }) {
  const { api, onExport } = props, enterpriseId = props.enterprise!.id;
  const { view, operate, export: canExport } = props.permissions;
  const controller = useMemo(() => createTradeNewsController({ api, enterpriseId,
    permissions: { view, operate, export: canExport }, onExport }), [api, enterpriseId, view, operate, canExport, onExport]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", hidden); };
  }, [controller]);
  return <TradeNewsView props={props} state={state} controller={controller} />;
}
/** Client host creates the API using original SDK/fence; functions cannot cross RSC boundary. */
export function TradeNewsPanel(props: TradeNewsProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.sessionKey || !props.memberId || !props.permissions.view) return <Alert type="warning" title={t("当前身份没有资讯资料访问权限")} />;
  const key = JSON.stringify([props.enterprise.id, props.sessionKey, props.memberId, props.permissions.view, props.permissions.operate, props.permissions.export]);
  return <Connected key={key} props={props} />;
}
