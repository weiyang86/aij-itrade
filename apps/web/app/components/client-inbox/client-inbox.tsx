"use client";

import { useId, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { InboxModel } from "./model";
import type { ClientInboxProps, InboxFilter, InboxState } from "./types";
import styles from "./client-inbox.module.css";

const dateLabel = (value: string) => value.replace("T", " ").replace(/\.\d+Z$/, " UTC");

export function ClientInbox(props: ClientInboxProps) {
  return <IdentityInbox key={props.identityKey} {...props} />;
}
function IdentityInbox({ api, readOnly = false, onSessionExpired }: ClientInboxProps) {
  const model = useMemo(() => new InboxModel(api, readOnly, onSessionExpired), [api, readOnly, onSessionExpired]);
  useLayoutEffect(() => { model.activate(); return () => model.dispose(); }, [model]);
  const id = useId();
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  return <ClientInboxView model={model} id={id} state={state} />;
}

/** Internal view export for targeted real React rendering / event tests. */
export function ClientInboxView({ model, id, state }: { model: InboxModel; id: string; state: InboxState }) {
  const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
  const busy = state.loading || state.opening || state.marking;
  return <section className={styles.panel} aria-labelledby={`${id}-title`} aria-busy={busy}>
    <div className={styles.heading}>
      <div><h2 id={`${id}-title`} className={styles.title}>站内消息</h2><p className={styles.note}>查看发给你的任务提醒。</p></div>
      <button type="button" className={styles.button} disabled={busy || !state.initialized} onClick={() => void model.load()}>刷新</button>
    </div>
    <div className={styles.toolbar}>
      <label htmlFor={`${id}-filter`}>消息状态</label>
      <select id={`${id}-filter`} className={styles.select} value={state.filter} disabled={busy || !state.initialized}
        onChange={event => void model.load(event.currentTarget.value as InboxFilter, 1)}>
        <option value="all">全部</option><option value="unread">未读</option><option value="read">已读</option>
      </select>
      {state.initialized && !state.loading && <span className={styles.note}>共 {state.total} 条</span>}
    </div>
    {model.readOnly && <p className={styles.note}>当前为只读，可以查看消息。</p>}
    {state.error && <div role="alert" className={styles.error}>{state.error}<button type="button" className={styles.button} disabled={busy} onClick={() => void model.load()}>重试</button></div>}
    <p role="status" className={styles.note}>{state.loading || !state.initialized ? "正在加载消息…" : state.opening ? "正在打开消息…" : state.marking ? "正在标为已读…" : ""}</p>
    {state.initialized && !state.loading && !state.error && state.items.length === 0 && <p className={styles.empty}>{state.page > 1 ? "本页暂无消息，请返回上一页。" : state.filter === "unread" ? "暂无未读消息。" : state.filter === "read" ? "暂无已读消息。" : "暂无站内消息。收到任务提醒后会显示在这里。"}</p>}
    <ul className={styles.list}>
      {state.items.map(row => <li key={row.id} className={styles.row}>
        <button type="button" className={styles.message} disabled={state.marking} aria-pressed={state.selected?.id === row.id} onClick={() => void model.open(row.id)}>
          <span className={styles.messageTitle}>{row.title}</span><span className={row.readAt ? styles.read : styles.unread}>{row.readAt ? "已读" : "未读"}</span>
          <time className={styles.timestamp} dateTime={row.createdAt}>{dateLabel(row.createdAt)}</time>
        </button>
      </li>)}
    </ul>
    <nav className={styles.pagination} aria-label="消息分页">
      <button type="button" className={styles.button} disabled={busy || state.page <= 1 || !state.initialized} onClick={() => void model.load(state.filter, state.page - 1)}>上一页</button>
      <span>第 {state.page} 页{!state.loading && ` / ${Math.max(state.page, pages)} 页`}</span>
      <button type="button" className={styles.button} disabled={busy || state.page >= pages || !state.initialized} onClick={() => void model.load(state.filter, state.page + 1)}>下一页</button>
    </nav>
    {state.selected && <article className={styles.detail} aria-labelledby={`${id}-message-title`}>
      <div className={styles.heading}><h3 id={`${id}-message-title`} className={styles.title}>{state.selected.title}</h3><button type="button" className={styles.button} disabled={state.marking} onClick={() => model.close()}>关闭详情</button></div>
      <p className={styles.body}>{state.selected.body}</p>
      <p className={styles.note}>{state.selected.readAt ? <>已读时间：<time dateTime={state.selected.readAt}>{dateLabel(state.selected.readAt)}</time></> : "这条消息尚未标为已读。"}</p>
      {!model.readOnly && <button type="button" className={styles.button} disabled={state.marking || state.selected.readAt !== null} onClick={() => void model.markRead()}>{state.selected.readAt ? "已读" : "标为已读"}</button>}
    </article>}
  </section>;
}
