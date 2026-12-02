import { createBusinessOverviewControllerV2 } from "../business-overview-extension/state";
import type { BusinessOverviewApiV2 } from "../business-overview-extension/types";
import type { OverviewQuery } from "../business-overview/types";

type Options = Parameters<typeof createBusinessOverviewControllerV2>[0];

/** Reuses the original validated, abortable V2 controller; no parallel detail readers. */
export function createOperatingWorkspaceController(options: Options) {
  let api = options.api, correlationId: string | null = null;
  async function observe<T>(query: OverviewQuery, operation: () => Promise<T>) {
    correlationId = null;
    try { return await operation(); }
    catch (error) {
      if (!query.signal?.aborted) {
        const cid = error && typeof error === "object" && "correlationId" in error ? error.correlationId : null;
        correlationId = typeof cid === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(cid) ? cid : null;
      }
      throw error;
    }
  }
  const transport: BusinessOverviewApiV2 = {
    overview: query => observe(query, () => api.overview(query)),
    details: query => observe(query, () => api.details(query)),
  };
  const original = createBusinessOverviewControllerV2({ ...options, api: transport });
  type State = ReturnType<typeof original.getSnapshot> & { correlationId: string | null };
  let source = original.getSnapshot();
  let snapshot: State = { ...source, correlationId: null };
  const getSnapshot = (): State => {
    const next = original.getSnapshot();
    if (source !== next) { source = next; snapshot = { ...next, correlationId: next.error ? correlationId : null }; }
    return snapshot;
  };
  return {
    ...original, getSnapshot,
    setApi(next: BusinessOverviewApiV2) { api = next; },
  };
}
export type OperatingWorkspaceController = ReturnType<typeof createOperatingWorkspaceController>;
export type OperatingWorkspaceState = ReturnType<OperatingWorkspaceController["getSnapshot"]>;
