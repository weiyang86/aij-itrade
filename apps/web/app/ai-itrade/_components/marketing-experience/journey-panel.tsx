import type { MarketingJourney } from "./journey";
import styles from "./journey.module.css";

export function MarketingJourneyPanel({ journey, onContinue }: { journey: MarketingJourney; onContinue: () => void }) {
  return <aside className={styles.guide} aria-label="当前任务进度与下一步">
    <div className={styles.location}><span>正在查看</span><strong>{journey.viewing}</strong><span className={styles.progress}>任务进度：{journey.progress}</span></div>
    <div className={styles.next}><div><h2>{journey.title}</h2><p>{journey.description}</p></div>
      <button type="button" disabled={journey.disabled} onClick={journey.disabled ? undefined : onContinue}
        aria-describedby={journey.reason ? "marketing-journey-reason" : undefined}>{journey.label}</button></div>
    {journey.reason && <p className={styles.reason} id="marketing-journey-reason" role="status">{journey.reason}</p>}
  </aside>;
}
