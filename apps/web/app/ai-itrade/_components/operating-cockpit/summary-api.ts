import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { OperatingSummary, OperatingSummaryApi } from "./summary-types";

/** Original authenticated SDK and the SAME host fence as overview and record openers. */
export function createOperatingSummaryApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): OperatingSummaryApi {
  return { async read({ enterpriseId, days, signal }) {
    const generation = fence.begin();
    try {
      return fence.issue(await request<OperatingSummary>("/client/plugins/ai-itrade/operating-summary?" + new URLSearchParams({ enterpriseId, days: String(days) }), { signal }), generation);
    } catch (error) {
      // A late denial from a prior identity must never invalidate the new session.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  } };
}
