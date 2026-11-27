type DrawerOptions = {
  sidebar: HTMLElement;
  close: (restoreFocus: boolean) => void;
};

// Adapted from AIJ Foundation admin-shell.tsx, 224a2d3735ca20579b1fe2603bfb228b07a51c16.
// See SOURCE_NOTICE.md for the retained private-use and redistribution restrictions.
export function bindShellDrawer({ sidebar, close }: DrawerOptions): () => void {
  const media = window.matchMedia("(max-width: 770px)");
  if (!media.matches) { close(false); return () => {}; }
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const controls = () => Array.from(sidebar.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), [tabindex='0']"))
    .filter(element => !element.closest("[hidden], [inert]") && element.getClientRects().length > 0);
  const initialControls = controls();
  (initialControls.find(element => element.getAttribute("aria-current") === "page") ?? initialControls[0] ?? sidebar).focus();
  const onResize = () => { if (!media.matches) close(false); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key !== "Tab") return;
    const items = controls();
    const first = items[0], last = items[items.length - 1];
    const outside = !sidebar.contains(document.activeElement);
    if (!first) { event.preventDefault(); sidebar.focus(); }
    else if (event.shiftKey && (outside || document.activeElement === first)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (outside || document.activeElement === last)) { event.preventDefault(); first.focus(); }
  };
  media.addEventListener("change", onResize);
  document.addEventListener("keydown", onKeyDown);
  return () => {
    document.body.style.overflow = previousOverflow;
    media.removeEventListener("change", onResize);
    document.removeEventListener("keydown", onKeyDown);
  };
}
