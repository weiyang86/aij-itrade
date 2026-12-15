import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { CalendarSnapshot } from "../regional-workspace/model";
import type { OperatingSummary, OperatingSummaryApi } from "./summary-types";

/** Original authenticated SDK and the SAME host fence as overview and record openers. */
export function createOperatingSummaryApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): OperatingSummaryApi {
  async function readFenced<T extends object>(path: string, signal?: AbortSignal) {
    const generation = fence.begin();
    try {
      return fence.issue(await request<T>("/client/plugins/ai-itrade/operating-summary" + path, { signal }), generation);
    } catch (error) {
      // A late denial from a prior identity must never invalidate the new session.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    read: ({ enterpriseId, days, signal }) =>
      readFenced<OperatingSummary>("?" + new URLSearchParams({ enterpriseId, days: String(days) }), signal),
    readCalendar: ({ enterpriseId, signal }) =>
      readFenced<CalendarSnapshot>("/calendar?" + new URLSearchParams({ enterpriseId }), signal),
  };
}
