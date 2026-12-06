"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Input, Modal } from "antd";
import { createEnterpriseKnowledgeController } from "../enterprise-knowledge/state";
import type { EnterpriseKnowledgeProps } from "../enterprise-knowledge/types";
import { formatTime, questionStatus } from "../enterprise-knowledge/model";
import { AiProgress } from "../ai-progress/ai-progress";
import styles from "./styles.module.css";

function Session({ props }: { props: EnterpriseKnowledgeProps }) {
  const t = useBusinessText(messages);
  const [c] = useState(() => createEnterpriseKnowledgeController({ api: props.api, enterpriseId: props.enterprise!.id,
    permissions: { ...props.permissions, manage: false }, questionsEnabled: props.questionsEnabled }));
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot), busy = !!s.pending;
  const blocked = busy || s.denied || s.suspended;
  useLayoutEffect(() => c.setApi(props.api), [c, props.api]);
  useEffect(() => { void c.start().then(() => c.loadHistory(1)); return () => c.dispose(); }, [c]);
  useEffect(() => {
    const clear = () => c.clearPrivate(), visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [c]);
  const q = s.question, waiting = q?.status === "queued" || q?.status === "running";
  const reads = useRef({ id: "", attempts: 0 });
  useEffect(() => {
    if (!q || !["queued", "running"].includes(q.status) || s.pending || s.denied || s.suspended) return;
    if (reads.current.id !== q.id) reads.current = { id: q.id, attempts: 0 };
    if (reads.current.attempts >= 12) return;
    // GET only: original runtime can reconcile this Run, never submit a new one.
    const timer = setTimeout(() => { reads.current.attempts++; void c.openQuestion(q.id); }, Math.min(10000, 3000 + reads.current.attempts * 1000));
    return () => clearTimeout(timer);
  }, [c, q, s.pending, s.denied, s.suspended]);
  const allowed = props.questionsEnabled && props.permissions.operate && props.permissions.query;
  return <section className={styles.layout} aria-label={t("企业资料统一问答")}>
    <div className={styles.conversation}>
      <header><span className={styles.badge}>{t("企业资料助手")}</span><h2>{t("一个问题，检索有权资料")}</h2><p>{t("自动覆盖本人资料、本企业有效共享资料，以及已导入的文本、CSV 和文字 PDF。回答附原文依据。")}</p></header>
      {localizeMessage(t, s.error) && <Alert type="error" title={localizeMessage(t, s.error)} showIcon />}
      {s.suspended && <Button onClick={() => void c.resume().then(() => c.loadHistory(1))}>{t("继续当前企业对话")}</Button>}
      {s.denied && <Alert type="warning" title={t("当前访问资格已变化，请重新选择企业或登录。")} />}
      {(busy || waiting) && <AiProgress phase={q?.status === "running" ? "generating" : q?.status === "queued" ? "queued" : s.pending === "question-submit" ? "preparing" : "retrieving"} />}
      {!q && !busy && <div className={styles.empty}><strong>{t("从一个具体问题开始")}</strong><p>{t("例如：餐盒在越南市场的产品卖点和渠道建议是什么？")}</p><small>{t("采用词项检索，请包含资料原文关键词；不会检索无权资料或未导入的业务附件。")}</small></div>}
      {q && <article className={styles.answer} aria-live="polite">
        <div className={styles.question}>{s.history?.items.find(v => v.id === q.id)?.query || s.questionBinding?.query || t("已保存的问题")}</div>
        <div className={styles.answerHeading}><strong>{t(questionStatus[q.status])}</strong><Button disabled={blocked} onClick={() => void c.openQuestion(q.id)}>{t("刷新本次回答")}</Button></div>
        {q.answer && <p className={styles.text}>{q.answer}</p>}
        {q.status === "refused" && <Alert type="info" title={t("当前资料不足以支持回答")} description={t("请补充相关资料或使用原文中的关键词。本次未调用模型。")} />}
        {q.status === "failed" && <Alert type="error" title={t("本次回答未完成")} description={t("请先刷新本次回答核对状态；不会自动重新扣费。")} />}
        {q.citations.length > 0 && <div className={styles.citations}><h3>{t("回答依据 · {value0} 份资料", { value0: q.citations.length })}</h3>{q.citations.map((v, i) => <section key={v.documentId}><strong>{i + 1}. {v.title}</strong><p>{v.excerpt}</p><small>{t("资料版本时间 {value0}", { value0: formatTime(v.updatedAt) })}</small><Button disabled={blocked || q.status !== "answered"} onClick={() => void c.citation(v)}>{t("查看原文位置")}</Button></section>)}</div>}
      </article>}
      <form className={styles.composer} onSubmit={e => { e.preventDefault(); void c.submitQuestion(); }}>
        <label htmlFor="unified-knowledge-query">{t("向企业资料提问")}</label>
        <Input.TextArea id="unified-knowledge-query" aria-label={t("向企业资料提问")} rows={3} maxLength={500} value={s.questionQuery}
          disabled={blocked || !allowed || !!s.questionBinding} onChange={e => c.setQuestionQuery(e.target.value)} placeholder={t("输入问题，无需逐份选择资料")} />
        <div><small>{allowed ? t("提交将使用 AI；历史和引用不重复生成。") : t("发起问答需企业操作、知识查询和 AI 执行权限。")}</small>
          {s.questionBinding && <Button disabled={blocked} onClick={c.newQuestion}>{t("新问题")}</Button>}
          <Button type="primary" htmlType="submit" disabled={blocked || !allowed || !s.questionQuery.trim()}>{s.questionBinding ? t("重试原请求") : t("发送问题")}</Button></div>
      </form>
    </div>
    <aside className={styles.history}><div className={styles.answerHeading}><h3>{t("我的对话历史")}</h3><Button size="small" disabled={blocked} onClick={() => void c.loadHistory(1)}>{t("刷新")}</Button></div><p>{t("保留七天；每次打开重新核验当前资料权限。")}</p>
      {!s.history?.items.length && <p>{t("暂无可访问的对话")}</p>}
      {s.history?.items.map(v => <button type="button" className={styles.historyItem} key={v.id} disabled={blocked} onClick={() => void c.openQuestion(v.id)}><strong>{v.query}</strong><small>{t(questionStatus[v.status])} · {formatTime(v.createdAt)}</small></button>)}
      {s.history && <nav aria-label={t("对话历史分页")}><Button disabled={blocked || s.history.page === 1} onClick={() => void c.loadHistory(s.history!.page - 1)}>{t("上一页")}</Button><span>{t("{value0} · 共 {value1} 条", { value0: s.history.page, value1: s.history.total })}</span><Button disabled={blocked || s.history.page * 20 >= s.history.total} onClick={() => void c.loadHistory(s.history!.page + 1)}>{t("下一页")}</Button></nav>}
    </aside>
    <Modal open={!!s.source} title={<span style={{ display: "block", paddingInlineEnd: 36, overflowWrap: "anywhere" }}>{s.source?.title ?? t("原文位置")}</span>} footer={null} onCancel={c.closeSource}>
      {s.source && <><p>{t("准确版本 · {value0}", { value0: formatTime(s.source.updatedAt) })}</p>{s.source.locations.map(l => <blockquote key={l.start}>{l.text}<small>{t("原文位置 {value0}–{value1}", { value0: l.start, value1: l.end })}</small></blockquote>)}<pre className={styles.source}>{s.source.content}</pre></>}
    </Modal>
  </section>;
}
export function UnifiedKnowledgePanel(props: EnterpriseKnowledgeProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.permissions.view || !props.permissions.query) return <Alert type="info" title={t("请选择有知识查询权限的企业")} />;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions, props.questionsEnabled])} props={props} />;
}
