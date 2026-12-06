"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useRef } from "react";
import { adjacentTab } from "../knowledge-portal/model";
import styles from "./experience.module.css";

export const PLAN_TABS = [
  { id: "answers", label: "2.1 回答需求" }, { id: "brief", label: "2.2 确认简报" },
  { id: "sources", label: "2.3 生成方案" }, { id: "review", label: "2.4 确认方案" },
] as const;
export type MarketingPlanTab = typeof PLAN_TABS[number]["id"];
export type MarketingPlanNavigation = Readonly<{ id: string; active: MarketingPlanTab; onChange: (tab: MarketingPlanTab) => void }>;

export function selectPlanTab(navigation: MarketingPlanNavigation, tab: MarketingPlanTab) {
  navigation.onChange(tab);
  // Continuation buttons and the last answer become hidden after navigation.
  // Restore focus to the selected tab after React commits the visible panel.
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => document.getElementById(`${navigation.id}-tab-${tab}`)?.focus());
}

/** Same roving focus and Arrow/Home/End behavior as the existing RetainedTabs.
 * The two original owners remain siblings, each mounted once across all four panels. */
export function MarketingPlanTabs({ navigation }: { navigation: MarketingPlanNavigation }) {
  const t = useBusinessText(messages);
  const buttons = useRef(new Map<MarketingPlanTab, HTMLButtonElement>());
  return <div className={styles.planTabs} role="tablist" aria-label={t("营销方案分步")}>
    {PLAN_TABS.map(tab => <button key={tab.id} type="button" role="tab" id={`${navigation.id}-tab-${tab.id}`}
      aria-selected={navigation.active === tab.id} aria-controls={`${navigation.id}-panel-${tab.id}`}
      tabIndex={navigation.active === tab.id ? 0 : -1}
      ref={node => { if (node) buttons.current.set(tab.id, node); else buttons.current.delete(tab.id); }}
      onClick={() => selectPlanTab(navigation, tab.id)} onKeyDown={event => {
        const next = adjacentTab(PLAN_TABS.map(item => item.id), tab.id, event.key);
        if (next) { event.preventDefault(); selectPlanTab(navigation, next); buttons.current.get(next)?.focus(); }
      }}>{t(tab.label)}</button>)}
  </div>;
}

export function planTabPanel(navigation: MarketingPlanNavigation | undefined, tab: MarketingPlanTab) {
  return navigation ? { id: `${navigation.id}-panel-${tab}`, role: "tabpanel", "aria-labelledby": `${navigation.id}-tab-${tab}`,
    tabIndex: 0, hidden: navigation.active !== tab, inert: navigation.active !== tab || undefined } as const : {};
}

export function MarketingPlanTabActions({ navigation, tab, nextLabel }: {
  navigation?: MarketingPlanNavigation; tab: MarketingPlanTab; nextLabel?: string;
}) {
  const t = useBusinessText(messages);
  if (!navigation) return null;
  const index = PLAN_TABS.findIndex(item => item.id === tab);
  return <nav className={styles.planTabActions} aria-label={t("{value1}导航", { value1: t(PLAN_TABS[index].label) })}>
    {index > 0 && <button type="button" className={styles.textButton} onClick={() => selectPlanTab(navigation, PLAN_TABS[index - 1].id)}>{t("上一项：{value1}", { value1: t(PLAN_TABS[index - 1].label.slice(4)) })}</button>}
    {index < PLAN_TABS.length - 1 && <button type="button" className={styles.primary} onClick={() => selectPlanTab(navigation, PLAN_TABS[index + 1].id)}>
      {nextLabel ?? t("下一项：{value1}", { value1: t(PLAN_TABS[index + 1].label.slice(4)) })}</button>}
  </nav>;
}
