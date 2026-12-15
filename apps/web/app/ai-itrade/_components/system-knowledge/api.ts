import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { SavedKnowledgeHistory, SystemKnowledgeApi, SystemKnowledgeAnswer } from "./types";

/** Original SDK owns session/CSRF/envelope; fence invalidation precedes every denial callback. */
export function createSystemKnowledgeApi(clientApi: ClientApi, fence: SideEffectFence, onDenied?: () => void): SystemKnowledgeApi {
  const base = "/client/plugins/ai-itrade/system-knowledge";
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1]): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await clientApi<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket); // A late denial from an old identity cannot invalidate the current identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    query: (enterpriseId, query, requestKey, signal, conversation) => call<SystemKnowledgeAnswer>(`${base}/queries`, { method: "POST", signal,
      body: JSON.stringify({ enterpriseId, query, requestKey, ...conversation }) }),
    read: (enterpriseId, runId, signal) => call<SystemKnowledgeAnswer>(`${base}/runs/${encodeURIComponent(runId)}?${new URLSearchParams({ enterpriseId })}`, { signal }),
    history: (enterpriseId, signal) => call<SavedKnowledgeHistory>(`${base}/history?${new URLSearchParams({ enterpriseId })}`, { signal }),
    deliverHistory: (value, sink) => fence.deliver(value, sink),
    deliver: (value, sink) => fence.deliver(value, sink),
  };
}
