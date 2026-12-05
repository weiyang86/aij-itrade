import styles from "./flow.module.css";

/** Business sequence only; saved/dirty/busy status is supplied by the existing owner. */
export function MarketingFlowHeading({ number, title, description, status }: {
  number: string; title: string; description?: string; status?: string;
}) {
  return <header className={styles.heading}>
    <h3><span className={styles.number}>{number}</span><span>{title}</span></h3>
    {description && <p>{description}</p>}
    {status && <span className={styles.status} role="status">{status}</span>}
  </header>;
}
