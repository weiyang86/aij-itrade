import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { IndexedKnowledgeQuestionsApi } from "./types";

/** Original SDK unwraps the original success envelope; original host fence owns live identity. */
export function createIndexedKnowledgeQuestionsApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): IndexedKnowledgeQuestionsApi {
  const base = "/client/plugins/ai-itrade/indexed-knowledge-questions", item = (id: string) => `${base}/questions/${encodeURIComponent(id)}`;
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await api<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    indexes(enterpriseId, page, pageSize, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", String(pageSize));
      return call(`${base}/indexes?${q}`, { signal });
    },
    submit(input, signal) { return call(`${base}/questions`, { method: "POST", signal, body: JSON.stringify({
      enterpriseId: input.enterpriseId, indexId: input.indexId, query: input.query, requestKey: input.requestKey,
    }) }); },
    list(enterpriseId, page, pageSize, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", String(pageSize));
      return call(`${base}/questions?${q}`, { signal });
    },
    read: (enterpriseId, id, signal) => call(`${item(id)}?${params(enterpriseId)}`, { signal }),
    citation: (enterpriseId, id, chunkId, signal) => call(`${item(id)}/citations/${encodeURIComponent(chunkId)}?${params(enterpriseId)}`, { signal }),
  };
}
