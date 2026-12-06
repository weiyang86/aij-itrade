"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { analysisTabs, initialAnalysisSelection, selectAnalysisTab, type AnalysisTab } from "./model";
import styles from "./analysis-decision.module.css";

export type AnalysisDecisionWorkspaceProps = Readonly<{ overview: ReactNode; questions: ReactNode }>;
const labels: Record<AnalysisTab, string> = { overview: "经营概览", questions: "五个预设业务问数" };

/** Host composes the original V2 overview and V1 questions; this portal owns only tab state. */
export function AnalysisDecisionWorkspace({ overview, questions }: AnalysisDecisionWorkspaceProps) {
  const t = useBusinessText(messages);
  const [selection, setSelection] = useState(initialAnalysisSelection);
  const id = useId();
  const choose = (tab: AnalysisTab) => setSelection(current => selectAnalysisTab(current, tab));
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: AnalysisTab) {
    const current = analysisTabs.indexOf(tab);
    const next = event.key === "ArrowRight" ? (current + 1) % 2 : event.key === "ArrowLeft" ? (current + 1) % 2
      : event.key === "Home" ? 0 : event.key === "End" ? 1 : null;
    if (next === null) return;
    event.preventDefault();
    choose(analysisTabs[next]);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }
  return <section className={styles.workspace} aria-label={t("AI 分析决策")}>
    <header className={styles.hero}>
      <div><p className={styles.eyebrow}>{t("AI-iTrade · 业务记录与分析")}</p><h1>{t("AI 分析决策")}</h1>
        <p>{t("汇集营销、贸易和线索处理记录，从可核对的事实开始分析。")}</p>
        <small>{t("概览使用原业务统计；预设问数由你选择并发起。")}</small></div>
      <div className={styles.orbit} aria-hidden="true"><i /><i /><i /><span>AI</span></div>
    </header>
    <div className={styles.tabs} role="tablist" aria-label={t("分析功能")}>{analysisTabs.map(tab => <button type="button" key={tab}
      id={`${id}-${tab}-tab`} role="tab" aria-selected={selection.active === tab} aria-controls={`${id}-${tab}-panel`}
      tabIndex={selection.active === tab ? 0 : -1} onClick={() => choose(tab)} onKeyDown={event => onKeyDown(event, tab)}>{t(labels[tab])}</button>)}</div>
    {analysisTabs.map(tab => <section key={tab} id={`${id}-${tab}-panel`} role="tabpanel" tabIndex={0}
      aria-labelledby={`${id}-${tab}-tab`} hidden={selection.active !== tab} className={styles.slot}>
      {selection.visited[tab] ? tab === "overview" ? overview : questions : null}
    </section>)}
  </section>;
}
