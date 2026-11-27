"use client";

import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import styles from "./shell.module.css";
import { bindDisclosure } from "./disclosure";

/** Native Tab/Enter/Space disclosure; Escape restores focus, outside/Tab dismissal does not steal it. */
export function ShellPopover({ label, trigger, className, open, onOpen, onClose, children }: {
  label: string; trigger: ReactNode; className?: string; open: boolean;
  onOpen: () => void; onClose: () => void; children: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !root.current || !button.current || !panel.current) return;
    return bindDisclosure(root.current, button.current, panel.current, onClose);
  }, [open, onClose]);
  return <div className={styles.popoverAnchor} ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) onClose();
  }}>
    <button ref={button} type="button" className={className ?? styles.control} aria-label={label} title={label}
      aria-expanded={open} aria-controls={id} onClick={() => open ? onClose() : onOpen()}>{trigger}</button>
    {open && <div id={id} ref={panel} role="dialog" aria-label={label} tabIndex={-1} className={styles.popover} onClick={event => {
      if ((event.target as HTMLElement).closest("button:not(:disabled), a[href]")) button.current?.focus();
    }}>{children}</div>}
  </div>;
}
