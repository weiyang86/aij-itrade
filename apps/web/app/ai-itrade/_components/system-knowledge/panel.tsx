"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Input } from "antd";
import { AiProgress } from "../ai-progress/ai-progress";
import { domainHref, domainLabels, formatTime, generalNotice } from "./model";
import { createSystemKnowledgeController, type SystemKnowledgeController, type SystemKnowledgeState } from "./state";
import type { SystemKnowledgeAnswer, SystemKnowledgeProps } from "./types";
import styles from "./styles.module.css";

function Answer({ answer, enterpriseId }: { answer: SystemKnowledgeAnswer; enterpriseId: string }) {
  const general = answer.general;
  const chat = answer.chat;
  return <div className={styles.answer}>
    {chat?.status === "succeeded" && <span className={styles.answerLabel}>{chat.basis === "sources" ? "依据当前授权资料" : "一般知识，非本系统记录"}</span>}
    <p className={styles.text}>{answer.answer}</p>
    {chat && ["queued", "running"].includes(chat.status) && <AiProgress phase="generating" />}
    {chat && ["failed", "unavailable"].includes(chat.status) && <p className={styles.notice}>{generalNotice(chat.code)}</p>}
    {!chat && !general && !answer.citations.length && answer.coverage.length > 0 && <div className={styles.actions} aria-label="核对原业务记录">{answer.coverage.map(c =>
      <a key={c.domain} href={domainHref(c.domain, enterpriseId)}>查看{domainLabels[c.domain]}</a>)}</div>}
    {answer.citations.length > 0 && <details className={styles.sources}><summary>查看来源 · {answer.citations.length} 份资料</summary>
    {answer.citations.map(c => <details className={styles.source} key={`${c.domain}:${c.id}`}>
      <summary><span>{c.title}</span>{chat?.citationIds?.includes(c.citationId ?? "") && <small>本次引用</small>}</summary>
      <div className={styles.sourceHeading}><span>{domainLabels[c.domain]}</span>{c.synthetic && <strong>合成演练记录</strong>}</div>
      <h3>{c.title}</h3><p className={styles.text}>{c.excerpt || "此记录没有可展示的正文摘录。"}</p>
      <dl className={styles.metadata}>
        {c.file && <><dt>真实文件名</dt><dd>{c.file.originalName} · {c.file.mimeType} · {c.file.size} 字节 · {c.file.status}</dd></>}
        {c.uploadedAt && <><dt>上传时间</dt><dd>{formatTime(c.uploadedAt)}</dd></>}
        {c.savedAt && <><dt>资料保存时间</dt><dd>{formatTime(c.savedAt)}</dd></>}
        {c.operatedAt && <><dt>归属 / 操作时间</dt><dd>{formatTime(c.operatedAt)}{c.revision ? ` · 版本 ${c.revision}` : ""}</dd></>}
        <dt>内容来源</dt><dd>{c.source}</dd>
      </dl><a href={c.href}>打开原业务入口 <span aria-hidden="true">↗</span></a>
    </details>)}</details>}
    {answer.coverage.length > 0 && <details className={styles.coverage}><summary>查看本次检索范围与限制</summary><ul>{answer.coverage.map(c =>
      <li key={c.domain}><strong>{domainLabels[c.domain]}</strong> · {c.status === "limited" ? "搜索不完整" : "已检索"}{c.note ? `：${c.note}` : ""}</li>)}</ul><p>不检索密钥、会话、无权企业及管理员安全日志。</p></details>}
    {general && <section className={styles.general} aria-label="一般知识补充"><strong>{general.label}</strong>
      {general.status === "succeeded" ? <p className={styles.text}>{general.text}</p> :
        general.status === "queued" || general.status === "running" ? <p>正在等待本次一般知识回答；同步只读取原 Run。</p> :
          <p>{generalNotice(general.code)}</p>}
      <small>一般模型输出不作为系统文件、个人操作或时间的证据。</small>
    </section>}
  </div>;
}

export function SystemKnowledgeView({ props, state: s, controller: c }: { props: SystemKnowledgeProps; state: SystemKnowledgeState; controller: SystemKnowledgeController }) {
  const blocked = !!s.pending || s.denied || s.suspended;
  const runId = s.binding?.runId;
  return <section className={styles.panel} aria-label="授权知识库连续对话">
    <header className={styles.heading}><span>企业知识对话</span><h2>直接问，接着聊</h2>
      <p>{props.enterprise?.name} · 结合有权读取的私有知识、共享资料和已保存业务内容回答。</p></header>
    {!s.answer && !s.history.length && !s.pending && <div className={styles.empty}><strong>从一个实际业务问题开始</strong>
      <p>“合同中的付款条件是什么？” “总结一下客户的主要要求。”<br />回答后可以继续问：“这对交付有什么影响？”</p></div>}
    {s.error && <Alert type="error" title={s.error} showIcon />}
    {s.denied && <Alert type="warning" title="会话或企业权限需要重新确认" />}
    {s.suspended && <Alert type="info" title="私有对话已收起" description="离开页面后已清除问题、回答和来源。原请求凭据仍在本会话内保留。" action={<Button onClick={c.resume}>继续当前企业</Button>} />}
    <div className={styles.conversation} aria-live="polite">
      {s.history.map((t, i) => <section key={i}><div className={styles.question}>{t.query}</div><Answer answer={t.answer} enterpriseId={props.enterprise!.id} /></section>)}
      {s.binding?.query && <div className={styles.question}>{s.binding.query}</div>}
      {s.answer && <Answer answer={s.answer} enterpriseId={props.enterprise!.id} />}
      {s.pending && <AiProgress phase={s.pending === "query" ? "retrieving" : "generating"} />}
    </div>
    {runId && s.binding?.uncertain && <div className={styles.actions}><Button disabled={blocked || !props.permissions.aiRead} onClick={() => void c.read()}>继续查看本次回答</Button>
      <small>回答会自动更新，无需重复发送问题。</small></div>}
    <form className={styles.composer} onSubmit={e => { e.preventDefault(); void c.submit(); }}>
      <label htmlFor="system-knowledge-query">向当前企业提问</label>
      {s.binding && !s.binding.query && !runId && <p>原请求状态仍需确认，请重新输入原问题，使用原请求重试。</p>}
      <Input.TextArea id="system-knowledge-query" rows={3} maxLength={500} value={s.query} disabled={blocked || !!s.binding?.uncertain && !!s.binding.query}
        onChange={e => c.setQuery(e.target.value)} placeholder={s.answer || s.history.length ? "继续追问，例如：它的主要风险是什么？" : "输入你的业务问题"} />
      <div className={styles.actions}><small>{props.permissions.operate && props.permissions.aiExecute ? "回答基于本次检索到的资料，来源可展开核对。" : "可检索资料；AI 回答还需企业操作与 AI 执行权限。"}</small>
        {(s.answer || s.history.length > 0) && <Button disabled={blocked || !!s.binding?.uncertain} onClick={c.resetConversation}>新对话</Button>}
        {(!runId || !s.binding?.uncertain) && <Button type="primary" htmlType="submit" disabled={blocked || !s.query.trim()}>{s.binding?.uncertain ? "使用原请求重试" : s.answer || s.history.length ? "发送追问" : "发送问题"}</Button>}
      </div>
      {s.binding?.uncertain && <small>正在确认本次回答，请先等待或继续查看本次回答。</small>}
    </form>
  </section>;
}

function Session({ props }: { props: SystemKnowledgeProps }) {
  const [c] = useState(() => createSystemKnowledgeController({ api: props.api, enterpriseId: props.enterprise!.id, permissions: props.permissions }));
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  useLayoutEffect(() => c.setApi(props.api), [c, props.api]);
  useEffect(() => { c.start(); return () => c.dispose(); }, [c]);
  useEffect(() => {
    const clear = () => c.clearPrivate();
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, [c]);
  const reads = useRef({ runId: "", count: 0 });
  const runId = s.binding?.runId, status = s.answer?.chat?.status ?? s.answer?.general?.status;
  useEffect(() => {
    if (!runId || !["queued", "running"].includes(status ?? "") || s.pending || s.suspended || s.denied || !props.permissions.aiRead) return;
    if (reads.current.runId !== runId) reads.current = { runId, count: 0 };
    if (reads.current.count >= 12) return;
    const timer = setTimeout(() => { reads.current.count++; void c.read(); }, Math.min(10000, 3000 + reads.current.count * 1000));
    return () => clearTimeout(timer);
  }, [c, runId, status, s.pending, s.suspended, s.denied, props.permissions.aiRead]);
  return <SystemKnowledgeView props={props} state={s} controller={c} />;
}
export function SystemKnowledgePanel(props: SystemKnowledgeProps) {
  if (!props.enterprise || !props.sessionKey || !props.permissions.view || !props.permissions.query) return <Alert type="info" title="请选择有系统查询权限的企业并确认当前会话" />;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions])} props={props} />;
}
