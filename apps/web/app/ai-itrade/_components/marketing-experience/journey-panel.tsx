"use client";
import type { MarketingJourney } from "./journey";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import styles from "./journey.module.css";

export function MarketingJourneyPanel({ journey, onContinue }: { journey: MarketingJourney; onContinue: () => void }) {
  const t = useBusinessText(messages);
  return <aside className={styles.guide} aria-label={t("当前任务进度与下一步")}>
    <div className={styles.location}><span>{t("正在查看")}</span><strong>{t(journey.viewing)}</strong><span className={styles.progress}>{t("任务进度：{value1}", { value1: t(journey.progress) })}</span></div>
    <div className={styles.next}><div><h2>{t(journey.title)}</h2><p>{t(journey.description)}</p></div>
      <button type="button" disabled={journey.disabled} onClick={journey.disabled ? undefined : onContinue}
        aria-describedby={journey.reason ? "marketing-journey-reason" : undefined}>{t(journey.label)}</button></div>
    {journey.reason && <p className={styles.reason} id="marketing-journey-reason" role="status">{t(journey.reason)}</p>}
  </aside>;
}
