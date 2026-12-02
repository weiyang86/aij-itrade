"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { adjacentTab } from "./model";
import styles from "./styles.module.css";

export type PortalTab = Readonly<{ id: string; label: string; view: ReactNode }>;
/** The supplied owner mounts on first visit and stays mounted at the same position.
 * Switching tabs does not clone an owner, refresh it, or execute any paid action. */
export function RetainedTabs({ tabs, label, active, onChange }: {
  tabs: readonly PortalTab[]; label: string; active: string; onChange: (id: string) => void;
}) {
  const id = useId(), buttons = useRef(new Map<string, HTMLButtonElement>());
  const selected = tabs.some(tab => tab.id === active) ? active : tabs[0]?.id ?? "";
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([selected]));
  // Navigation from a batch/row also counts as a visit. Adjust before committing children.
  if (!visited.has(selected)) setVisited(new Set([...visited, selected]));
  const select = (next: string) => { setVisited(previous => new Set([...previous, next])); onChange(next); };
  return <div className={styles.tabWorkspace}>
    <div className={styles.tabs} role="tablist" aria-label={label}>
      {tabs.map(tab => <button key={tab.id} ref={node => { if (node) buttons.current.set(tab.id, node); else buttons.current.delete(tab.id); }}
        type="button" role="tab" id={`${id}-tab-${tab.id}`} aria-selected={selected === tab.id} aria-controls={`${id}-panel-${tab.id}`}
        tabIndex={selected === tab.id ? 0 : -1} onClick={() => select(tab.id)} onKeyDown={event => {
          const next = adjacentTab(tabs.map(item => item.id), tab.id, event.key);
          if (next) { event.preventDefault(); select(next); buttons.current.get(next)?.focus(); }
        }}>{tab.label}</button>)}
    </div>
    {tabs.map(tab => <div key={tab.id} id={`${id}-panel-${tab.id}`} role="tabpanel" aria-labelledby={`${id}-tab-${tab.id}`}
      hidden={selected !== tab.id} tabIndex={0} className={styles.tabPanel}>
      {visited.has(tab.id) || selected === tab.id ? tab.view : null}
    </div>)}
  </div>;
}
