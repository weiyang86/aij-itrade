export const SAME_REQUEST_READ_LIMIT = 12;
export const SAME_REQUEST_INTERVAL_MS = 2000;
export function waitForSameRequest(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, SAME_REQUEST_INTERVAL_MS);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}
export function needsSameRequestRead(status: string | null, hasResult: boolean, parseError: string | null) {
  return status === null || status === "queued" || status === "running" || status === "succeeded" && !hasResult && !parseError;
}
/** An unbound recognition is an incomplete submission, never an accepted queued Run. */
export function needsAcceptedRunRead(runId: string | null, status: string | null, hasResult: boolean, parseError: string | null) {
  return !!runId && status !== null && needsSameRequestRead(status, hasResult, parseError);
}
