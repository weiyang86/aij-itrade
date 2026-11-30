import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { TradeNewsApi } from "./types";

/** Reuses original Cookie/CSRF/CID/envelope and the host's SINGLE identity fence. */
export function createTradeNewsApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): TradeNewsApi {
  const base = "/client/plugins/ai-itrade/trade-news", item = (id: string) => `${base}/questions/${encodeURIComponent(id)}`;
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await api<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket); // Old denial cannot invalidate a new identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  return {
    sources(enterpriseId, category, page, pageSize, signal) {
      const q = params(enterpriseId); q.set("category", category); q.set("page", String(page)); q.set("pageSize", String(pageSize));
      return call(`${base}/sources?${q}`, { signal });
    },
    submit(input, signal) { return call(`${base}/questions`, { method: "POST", signal, body: JSON.stringify({
      enterpriseId: input.enterpriseId, sourceDocumentId: input.sourceDocumentId, sourceRevision: input.sourceRevision,
      question: input.question, idempotencyKey: input.idempotencyKey,
    }) }); },
    list(enterpriseId, page, pageSize, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", String(pageSize));
      return call(`${base}/questions?${q}`, { signal });
    },
    read: (enterpriseId, id, signal) => call(`${item(id)}?${params(enterpriseId)}`, { signal }),
    source: (enterpriseId, id, signal) => call(`${item(id)}/source?${params(enterpriseId)}`, { signal }),
    exportQuestion: (enterpriseId, id, signal) => call(`${item(id)}/export?${params(enterpriseId)}`, { signal }),
  };
}
