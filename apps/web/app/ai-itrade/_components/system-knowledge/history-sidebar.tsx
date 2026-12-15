"use client";
import { useState } from "react";
import { Button, Input } from "antd";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import type { ConversationProject } from "./history";
import styles from "./styles.module.css";

export type ConversationEntry = { id: string; title: string; projectId: string };

export function HistorySidebar({ projects, entries, current, busy, historyUnavailable, onOpen, onNew, onCreateProject, onMove }: {
  projects: readonly ConversationProject[];
  entries: readonly ConversationEntry[];
  current: ConversationEntry;
  busy: boolean;
  historyUnavailable: boolean;
  onOpen: (id: string) => void;
  onNew: (projectId: string) => void;
  onCreateProject: (name: string) => void;
  onMove: (projectId: string) => void;
}) {
  const t = useBusinessText(messages);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const groups = [{ id: "", name: t("未分类") }, ...projects];
  const duplicate = projects.some(project => project.name.toLowerCase() === trimmed.toLowerCase());
  return <aside className={styles.sidebar} aria-label={t("知识问答历史")}>
    <div className={styles.sidebarHeading}><h3>{t("知识问答历史")}</h3>
      <Button type="text" size="small" disabled={busy} onClick={() => onNew(current.projectId)}>＋ {t("新对话")}</Button></div>
    <div className={styles.projectTools}>
      <Button size="small" disabled={busy || projects.length >= 16} aria-expanded={creating} onClick={() => setCreating(!creating)}>{t("新建项目")}</Button>
      {creating && <form className={styles.projectForm} onSubmit={e => {
        e.preventDefault();
        if (busy || !trimmed || duplicate) return;
        onCreateProject(trimmed);
        setName("");
        setCreating(false);
      }}>
        <Input size="small" aria-label={t("项目名称")} placeholder={t("项目名称")} maxLength={40} value={name} onChange={e => setName(e.target.value)} />
        <Button size="small" type="primary" htmlType="submit" disabled={!trimmed || duplicate || busy}>{t("创建")}</Button>
        {duplicate && <small role="status">{t("已有同名项目")}</small>}
      </form>}
      {historyUnavailable && <small role="status">{t("已保存的对话暂时无法加载")}</small>}
    </div>
    <div className={styles.threadList}>{groups.map(project => {
      const matching = entries.filter(entry => entry.projectId === project.id);
      return <details className={styles.project} key={project.id} open>
        <summary><span title={project.name}>{project.name}</span></summary>
        <Button className={styles.projectAdd} type="text" size="small" disabled={busy}
          aria-label={t("在 {value0} 中新建对话", { value0: project.name })} onClick={() => onNew(project.id)}>＋</Button>
        {matching.length ? <ul>{matching.map(entry => <li key={entry.id}><button type="button" title={entry.title}
          aria-current={current.id === entry.id ? "true" : undefined} disabled={busy} onClick={() => onOpen(entry.id)}>{entry.title}</button></li>)}</ul>
          : <p>{t("暂无对话")}</p>}
      </details>;
    })}</div>
    {projects.length > 0 && <label className={styles.projectSelect}>
      {t("当前对话的项目")}
      <select disabled={busy} value={current.projectId} onChange={event => onMove(event.target.value)}>
        {groups.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>}
  </aside>;
}
