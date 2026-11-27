/** Small DOM binding used by the actual React disclosure and exercised without a browser/DB. */
export function bindDisclosure(root: HTMLElement, trigger: HTMLButtonElement, panel: HTMLElement, onClose: () => void, ownerDocument: Document = root.ownerDocument) {
  (panel.querySelector<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)") ?? panel).focus();
  const pointer = (event: PointerEvent) => { if (!root.contains(event.target as Node)) onClose(); };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); trigger.focus(); }
  };
  ownerDocument.addEventListener("pointerdown", pointer);
  ownerDocument.addEventListener("keydown", key);
  return () => { ownerDocument.removeEventListener("pointerdown", pointer); ownerDocument.removeEventListener("keydown", key); };
}
