import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { decodeCorrectionDetail, decodeCorrectionResult } from "./decoder";
import type { CatalogCorrectionsApi } from "./types";

/** Existing SDK retains CSRF/cookies/envelope/CID. The original host owns the fence. */
export function createCatalogCorrectionsApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): CatalogCorrectionsApi {
  const path = (enterpriseId: string, rowId: string, tail = "") => `/client/plugins/ai-itrade/catalog-corrections/rows/${encodeURIComponent(rowId)}${tail}?${new URLSearchParams({ enterpriseId })}`;
  async function call<T extends object>(url: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(url, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    async detail(enterpriseId, rowId, signal) { return decodeCorrectionDetail(await call(path(enterpriseId, rowId), { signal }), rowId); },
    async correct(enterpriseId, rowId, input, idempotencyKey, expectedAttempt, signal) {
      // POST enterprise is body-only, and only the frozen C1 fields may cross the boundary.
      const url = `/client/plugins/ai-itrade/catalog-corrections/rows/${encodeURIComponent(rowId)}`;
      return decodeCorrectionResult(await call(url, { method: "POST", signal, body: JSON.stringify({ enterpriseId, idempotencyKey, expectedAttempt,
        documentCode: input.documentCode, title: input.title, content: input.content }) }), rowId);
    },
    // Decode exact source against the currently selected attempt in the controller.
    source: (enterpriseId, rowId, attemptId, signal) => call(path(enterpriseId, rowId, `/attempts/${encodeURIComponent(attemptId)}/source`), { signal }),
  };
}
