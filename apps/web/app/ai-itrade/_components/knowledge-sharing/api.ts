import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { KnowledgeSharingApi } from "./types";

/** Original SDK owns credentials/CSRF/envelope/CID; original host owns the session fence. */
export function createKnowledgeSharingApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): KnowledgeSharingApi {
  const base = "/client/plugins/ai-itrade/knowledge-sharing";
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  const item = (id: string) => `${base}/requests/${encodeURIComponent(id)}`;
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try {
      init.signal?.throwIfAborted();
      const result = await request<T>(path, { ...init, cache: "no-store" });
      init.signal?.throwIfAborted();
      return fence.issue(result, ticket);
    }
    catch (error) {
      init.signal?.throwIfAborted(); // Even a transport ignoring abort cannot revoke the next view.
      fence.issue({}, ticket); // A late denial cannot revoke the new session.
      const aborted = error && typeof error === "object" && ("name" in error && error.name === "AbortError" || "code" in error && error.code === "UI_RESPONSE_STALE");
      if (!aborted && error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  const post = <T extends object>(path: string, body: object, signal?: AbortSignal) => call<T>(path, { method: "POST", body: JSON.stringify(body), signal });
  return {
    sources(enterpriseId, page, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
      return call(`${base}/sources?${q}`, { signal });
    },
    requests(enterpriseId, queue, page, signal) {
      const q = params(enterpriseId); q.set("queue", queue); q.set("page", String(page)); q.set("pageSize", "20");
      return call(`${base}/requests?${q}`, { signal });
    },
    apply: (i, signal) => post(`${base}/requests`, { enterpriseId: i.enterpriseId, documentId: i.documentId, sourceRevision: i.sourceRevision, purpose: i.purpose, idempotencyKey: i.idempotencyKey }, signal),
    read: (enterpriseId, id, signal) => call(`${item(id)}?${params(enterpriseId)}`, { signal }),
    decide: (id, i, signal) => post(`${item(id)}/decision`, { enterpriseId: i.enterpriseId, expectedRevision: i.expectedRevision, decision: i.decision, reason: i.reason }, signal),
    publish: (id, i, signal) => post(`${item(id)}/publish`, { enterpriseId: i.enterpriseId, expectedRevision: i.expectedRevision, idempotencyKey: i.idempotencyKey }, signal),
    withdraw: (id, i, signal) => post(`${item(id)}/withdraw`, { enterpriseId: i.enterpriseId, expectedRevision: i.expectedRevision, idempotencyKey: i.idempotencyKey, reason: i.reason }, signal),
    published(enterpriseId, page, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
      return call(`${base}/published?${q}`, { signal });
    },
    query: (enterpriseId, query, signal) => post(`${base}/query`, { enterpriseId, query }, signal),
    source(enterpriseId, id, query, signal) {
      const q = params(enterpriseId); q.set("query", query);
      return call(`${base}/publications/${encodeURIComponent(id)}/source?${q}`, { signal });
    },
  };
}
