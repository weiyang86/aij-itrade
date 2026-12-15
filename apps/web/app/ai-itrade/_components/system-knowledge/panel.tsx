"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";
import type { InterfaceText } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Input } from "antd";
import { displayAnswer, domainHref, domainLabels, formatTime, generalNotice } from "./model";
import { createSystemKnowledgeController, type SystemKnowledgeController, type SystemKnowledgeState } from "./state";
import type { SystemKnowledgeAnswer, SystemKnowledgeProps } from "./types";
import { conversationRunIds, emptyProjects, moveRuns, readProjects, savedProject, savedThreads, writeProjects, type SavedThread } from "./history";
import { HistorySidebar } from "./history-sidebar";
import styles from "./styles.module.css";

function displayTime(t: InterfaceText, value?: string): string {
  const formatted = formatTime(value), suffix = "（北京时间）";
  return formatted.endsWith(suffix) ? formatted.slice(0, -suffix.length) + t(suffix) : formatted;
}

function Answer({ answer, enterpriseId }: { answer: SystemKnowledgeAnswer; enterpriseId: string }) {
  const t = useBusinessText(messages);
  const general = answer.general;
  const chat = answer.chat;
  const cited = new Set(chat?.citationIds ?? []);
  const citations = [...answer.citations].sort((a, b) => Number(cited.has(b.citationId ?? "")) - Number(cited.has(a.citationId ?? "")));
  const awaiting = chat?.status === "queued" || chat?.status === "running";
  if (answer.lookup === "lead-contact") return <div className={styles.answer}>
    <span className={styles.answerLabel}>{t("活动线索查询")}</span><p className={styles.text}>{answer.answer}</p>
    <div className={styles.leadLinks}>{citations.map((source, index) => <a href={source.href} key={source.id}>
      {citations.length === 1 ? t("打开线索") : t("打开第 {value0} 条线索", { value0: index + 1 })} <span aria-hidden="true">↗</span></a>)}
    {!citations.length && <a href={domainHref("leads", enterpriseId)}>{t("查看活动与线索")} <span aria-hidden="true">↗</span></a>}</div>
  </div>;
  return <div className={styles.answer}>
    {chat?.status === "succeeded" && <span className={styles.answerLabel}>{chat.basis === "sources" ? t("依据当前授权资料") : t("一般知识，非本系统记录")}</span>}
    {!awaiting && <p className={styles.text}>{displayAnswer(answer.answer)}</p>}
    {chat && ["failed", "unavailable"].includes(chat.status) && <p className={styles.notice}>{t(generalNotice(chat.code))}</p>}
    {!chat && !general && !answer.citations.length && answer.coverage.length > 0 && <div className={styles.actions} aria-label={t("核对原业务记录")}>{answer.coverage.map(c =>
      <a key={c.domain} href={domainHref(c.domain, enterpriseId)}>{t("查看{value0}", { value0: t(domainLabels[c.domain]) })}</a>)}</div>}
    {citations.length > 0 && <details className={styles.sources}><summary>{cited.size
      ? t("核对 {value0} 条引用 · {value1} 份检索资料", { value0: cited.size, value1: citations.length })
      : t("查看来源 · {value0} 份资料", { value0: citations.length })}</summary>
    {citations.map(c => <details className={styles.source} key={`${c.domain}:${c.id}`}>
      <summary><span>{c.title}</span>{cited.has(c.citationId ?? "") && <small>{t("本次引用")}</small>}</summary>
      <div className={styles.sourceHeading}><span>{t(domainLabels[c.domain])}</span></div>
      <h3>{c.title}</h3><p className={styles.text}>{c.excerpt || t("此记录没有可展示的正文摘录。")}</p>
      <dl className={styles.metadata}>
        {c.file && <><dt>{t("真实文件名")}</dt><dd>{t("{value0} · {value1} · {value2} 字节 · {value3}", { value0: c.file.originalName, value1: c.file.mimeType, value2: c.file.size, value3: c.file.status })}</dd></>}
        {c.uploadedAt && <><dt>{t("上传时间")}</dt><dd>{displayTime(t, c.uploadedAt)}</dd></>}
        {c.savedAt && <><dt>{t("资料保存时间")}</dt><dd>{displayTime(t, c.savedAt)}</dd></>}
        {c.operatedAt && <><dt>{t("归属 / 操作时间")}</dt><dd>{displayTime(t, c.operatedAt)}{c.revision ? t(" · 版本 {value0}", { value0: c.revision }) : ""}</dd></>}
        <dt>{t("内容来源")}</dt><dd>{c.source}</dd>
      </dl><a href={c.href}>{t("打开原业务入口 ")}<span aria-hidden="true">↗</span></a>
    </details>)}</details>}
    {answer.coverage.length > 0 && <details className={styles.coverage}><summary>{t("查看本次检索范围与限制")}</summary><ul>{answer.coverage.map(c =>
      <li key={c.domain}><strong>{t(domainLabels[c.domain])}</strong> · {c.status === "limited" ? t("搜索不完整") : t("已检索")}{c.note ? `：${c.note}` : ""}</li>)}</ul><p>{t("不检索密钥、会话、无权企业及管理员安全日志。")}</p></details>}
    {general && <section className={styles.general} aria-label={t("一般知识补充")}><strong>{t(general.label)}</strong>
      {general.status === "succeeded" ? <p className={styles.text}>{general.text}</p> :
        general.status === "queued" || general.status === "running" ? <p>{t("正在等待本次一般知识回答；同步只读取原 Run。")}</p> :
          <p>{t(generalNotice(general.code))}</p>}
      <small>{t("一般模型输出不作为系统文件、个人操作或时间的证据。")}</small>
    </section>}
  </div>;
}

function ConversationProgress({ state }: { state: SystemKnowledgeState }) {
  const t = useBusinessText(messages);
  const model = state.answer?.chat ?? state.answer?.general;
  const phase = state.pending === "query" ? "search" : model?.status === "queued" ? "queued"
    : model?.status === "running" ? "answer" : state.pending === "read" ? "check" : null;
  if (!phase) return null;
  const labels = { search: "正在检索授权资料", queued: "已排队，等待生成回答", answer: "正在整理回答", check: "正在确认原请求状态" } as const;
  return <div className={styles.progress} data-knowledge-phase={phase} role="status">
    <span className={styles.signal} aria-hidden="true"><i /><i /><i /></span>
    <div><strong>{t(labels[phase])}</strong>
      {phase !== "search" && !!state.answer?.coverage.length && <p>{t("已核对 {value0} 个检索范围，找到 {value1} 份资料", {
        value0: state.answer.coverage.length, value1: state.answer.citations.length,
      })}</p>}
    </div>
  </div>;
}

export function SystemKnowledgeView({ props, state: s, controller: c, onNewConversation }: {
  props: SystemKnowledgeProps; state: SystemKnowledgeState; controller: SystemKnowledgeController; onNewConversation?: () => void;
}) {
  const t = useBusinessText(messages);
  const blocked = !!s.pending || s.denied || s.suspended;
  const runId = s.binding?.runId;
  const conversation = useRef<HTMLDivElement>(null);
  const submittedQuestion = s.binding?.query;
  useLayoutEffect(() => { if (submittedQuestion && conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight; }, [submittedQuestion, s.history.length]);
  const examples = s.answer && !s.binding?.uncertain ? ["总结成三条要点", "有哪些风险需要留意？", "下一步怎么做？"]
    : !s.history.length && !s.binding ? ["合同中的付款条件是什么？", "总结一下客户的主要要求。"] : [];
  return <section className={styles.panel} aria-label={t("授权知识库连续对话")}>
    <header className={styles.heading}><span>{t("企业知识对话")}</span><h2>{t("直接问，接着聊")}</h2>
      <p>{t("{value0} · 结合有权读取的私有知识、共享资料和已保存业务内容回答。", { value0: props.enterprise?.name ?? "" })}</p></header>
    {localizeMessage(t, s.error) && <Alert type="error" title={localizeMessage(t, s.error)} showIcon />}
    {s.denied && <Alert type="warning" title={t("会话或企业权限需要重新确认")} />}
    {s.suspended && <Alert type="info" title={t("私有对话已收起")} description={t("离开页面后已清除问题、回答和来源。原请求凭据仍在本会话内保留。")} action={<Button onClick={c.resume}>{t("继续当前企业")}</Button>} />}
    {(s.history.length > 0 || !!s.binding?.query || !!s.answer || !!s.pending) && <div ref={conversation} className={styles.conversation} role="log" aria-label={t("企业知识对话")}
      tabIndex={0}>
      {s.history.map((t, i) => <section key={i}><div className={styles.question}>{t.query}</div><Answer answer={t.answer} enterpriseId={props.enterprise!.id} /></section>)}
      {s.binding?.query && <div className={styles.question}>{s.binding.query}</div>}
      {s.answer && <Answer answer={s.answer} enterpriseId={props.enterprise!.id} />}
      <ConversationProgress state={s} />
    </div>}
    {runId && s.binding?.uncertain && <div className={styles.actions}><Button disabled={blocked || !props.permissions.aiRead} onClick={() => void c.read()}>{t("继续查看本次回答")}</Button>
      <small>{t("回答会自动更新，无需重复发送问题。")}</small></div>}
    <form className={styles.composer} onSubmit={e => { e.preventDefault(); void c.submit(); }}>
      <label htmlFor="system-knowledge-query">{t("向当前企业提问")}</label>
      {examples.length > 0 && <div className={styles.examples}>{examples.map(example => <Button key={example} htmlType="button" size="small" disabled={blocked || !!s.query.trim()}
        onClick={() => c.setQuery(t(example))}>{t(example)}</Button>)}</div>}
      {s.binding && !s.binding.query && !runId && <p>{t("原请求状态仍需确认，请重新输入原问题，使用原请求重试。")}</p>}
      <Input.TextArea id="system-knowledge-query" rows={3} maxLength={500} value={s.query} disabled={blocked || !!s.binding?.uncertain && !!s.binding.query}
        onKeyDown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); if (s.query.trim()) void c.submit(); } }}
        onChange={e => c.setQuery(e.target.value)} placeholder={s.answer || s.history.length ? t("继续追问，例如：它的主要风险是什么？") : t("输入你的业务问题")} />
      <div className={styles.actions}><small>{props.permissions.operate && props.permissions.aiExecute ? t("回答基于本次检索到的资料，来源可展开核对。") : t("可检索资料；AI 回答还需企业操作与 AI 执行权限。")}</small>
        {(s.answer || s.history.length > 0) && <Button disabled={blocked || !onNewConversation && !!s.binding?.uncertain} onClick={onNewConversation ?? c.resetConversation}>{t("新对话")}</Button>}
        {(!runId || !s.binding?.uncertain) && <Button type="primary" htmlType="submit" disabled={blocked || !s.query.trim()}>{s.binding?.uncertain ? t("使用原请求重试") : s.answer || s.history.length ? t("发送追问") : t("发送问题")}</Button>}
      </div>
      {s.binding?.uncertain && <small>{t("正在确认本次回答，请先等待或继续查看本次回答。")}</small>}
    </form>
  </section>;
}

type LiveThread = { id: string; projectId: string; knownRuns: string[]; title?: string };
type ConversationSnapshot = LiveThread & { state: SystemKnowledgeState };
const initialThread = (): LiveThread => ({ id: "initial", projectId: "", knownRuns: [] });
const hasContent = (state: SystemKnowledgeState) => !!(state.binding || state.history.length || state.query.trim());
const titleOf = (thread: LiveThread, state: SystemKnowledgeState) => thread.title || state.history[0]?.query || state.binding?.query || state.query.trim();

function Session({ props }: { props: SystemKnowledgeProps }) {
  const [c] = useState(() => createSystemKnowledgeController({ api: props.api, enterpriseId: props.enterprise!.id, permissions: props.permissions }));
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  const t = useBusinessText(messages);
  const preferencesKey = props.historyScope ? `aij.itrade.rag.projects.v1:${props.historyScope}` : "";
  const [preferences, setPreferences] = useState(emptyProjects);
  const [active, setActive] = useState<LiveThread>(initialThread);
  const [snapshots, setSnapshots] = useState<ConversationSnapshot[]>([]);
  const [saved, setSaved] = useState<SavedThread[]>([]);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  useLayoutEffect(() => c.setApi(props.api), [c, props.api]);
  useEffect(() => { c.start(); return () => c.dispose(); }, [c]);
  useEffect(() => {
    const clear = () => { c.clearPrivate(); setSaved([]); setSnapshots([]); setActive(initialThread()); };
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, [c]);
  const reads = useRef({ runId: "", count: 0 });
  const runId = s.binding?.runId, status = s.answer?.chat?.status ?? s.answer?.general?.status;
  const { api, permissions } = props, enterpriseId = props.enterprise!.id;
  useEffect(() => {
    let live = true;
    if (preferencesKey) void Promise.resolve().then(() => { if (live) setPreferences(readProjects(preferencesKey)); });
    return () => { live = false; };
  }, [preferencesKey]);
  useEffect(() => {
    if (s.denied || s.suspended || !permissions.aiRead || !api.history || !api.deliverHistory) return;
    const abort = new AbortController();
    void api.history(enterpriseId, abort.signal).then(result => {
      if (abort.signal.aborted) return;
      api.deliverHistory?.(result, response => { setSaved(savedThreads(response.items)); setHistoryUnavailable(false); });
    }).catch(() => { if (!abort.signal.aborted) setHistoryUnavailable(true); });
    return () => abort.abort();
  }, [api, enterpriseId, permissions.aiRead, s.denied, s.suspended, runId]);
  useEffect(() => {
    if (!runId || !active.projectId || s.denied || s.suspended) return;
    let live = true;
    void Promise.resolve().then(() => {
      if (live) setPreferences(current => current.runProjects[runId] === active.projectId ? current : moveRuns(current, [runId], active.projectId));
    });
    return () => { live = false; };
  }, [active.projectId, runId, s.denied, s.suspended]);
  useEffect(() => {
    if (preferencesKey && (preferences.projects.length || Object.keys(preferences.runProjects).length)) writeProjects(preferencesKey, preferences);
  }, [preferencesKey, preferences]);
  useEffect(() => {
    if (!runId || !["queued", "running"].includes(status ?? "") || s.pending || s.suspended || s.denied || !props.permissions.aiRead) return;
    if (reads.current.runId !== runId) reads.current = { runId, count: 0 };
    if (reads.current.count >= 12) return;
    const timer = setTimeout(() => { reads.current.count++; void c.read(); }, Math.min(10000, 3000 + reads.current.count * 1000));
    return () => clearTimeout(timer);
  }, [c, runId, status, s.pending, s.suspended, s.denied, props.permissions.aiRead]);
  if (s.denied || s.suspended) return <SystemKnowledgeView props={props} state={s} controller={c} />;
  const activeRuns = [...active.knownRuns, ...conversationRunIds(s)];
  const localRuns = new Set([...activeRuns, ...snapshots.flatMap(thread => [...thread.knownRuns, ...conversationRunIds(thread.state)])]);
  const savedOnly = permissions.aiRead ? saved.filter(thread => !thread.runs.some(run => localRuns.has(run.id))) : [];
  const activeEntry = { id: active.id, title: titleOf(active, s) || t("新对话"), projectId: active.projectId };
  const entries = [activeEntry, ...snapshots.map(thread => ({ id: thread.id, title: titleOf(thread, thread.state) || t("新对话"), projectId: thread.projectId })),
    ...savedOnly.map(thread => ({ id: thread.id, title: thread.title, projectId: savedProject(preferences, thread.runs) }))];
  function leaveCurrent(next: LiveThread, restored?: SystemKnowledgeState) {
    if (!c.switchConversation(restored)) return false;
    const loadingSaved = s.pending === "read" && active.knownRuns.length > 0
      && (!s.binding?.runId || active.knownRuns.includes(s.binding.runId)) && !s.query;
    setSnapshots(previous => [
      ...(!loadingSaved && (hasContent(s) || active.knownRuns.length) ? [{ ...active, state: s }] : []),
      ...previous.filter(thread => thread.id !== next.id && thread.id !== active.id),
    ].slice(0, 24));
    setActive(next);
    return true;
  }
  function newConversation(projectId: string) {
    return leaveCurrent({ id: window.crypto.randomUUID(), projectId, knownRuns: [] });
  }
  function openConversation(id: string) {
    if (id === active.id) return;
    const local = snapshots.find(thread => thread.id === id);
    if (local) { leaveCurrent(local, local.state); return; }
    const remote = savedOnly.find(thread => thread.id === id);
    if (!remote || !leaveCurrent({ id, projectId: savedProject(preferences, remote.runs), title: remote.title, knownRuns: remote.runs.map(run => run.id) })) return;
    void c.restore(remote.runs);
  }
  return <div className={styles.workspace}>
    <HistorySidebar projects={preferences.projects} entries={entries} current={activeEntry} busy={s.pending === "query"} historyUnavailable={historyUnavailable}
      onOpen={openConversation} onNew={newConversation}
      onCreateProject={name => {
        const project = { id: window.crypto.randomUUID(), name };
        if (newConversation(project.id)) setPreferences(current => ({ ...current, projects: [...current.projects, project] }));
      }}
      onMove={projectId => {
        setActive(current => ({ ...current, projectId }));
        setPreferences(current => moveRuns(current, activeRuns, projectId));
      }} />
    <SystemKnowledgeView props={props} state={s} controller={c} onNewConversation={() => newConversation(active.projectId)} />
  </div>;
}
export function SystemKnowledgePanel(props: SystemKnowledgeProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey || !props.permissions.view || !props.permissions.query) return <Alert type="info" title={t("请选择有系统查询权限的企业并确认当前会话")} />;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.historyScope, props.permissions])} props={props} />;
}
