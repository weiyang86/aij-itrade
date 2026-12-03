import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { EnterpriseKnowledgeApi } from "./types";

/** Original SDK owns Cookie/CSRF/envelope; original host fence owns response lifecycle. */
export function createEnterpriseKnowledgeApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void, unified = false): EnterpriseKnowledgeApi {
  const base = "/client/plugins/ai-itrade/enterprise-knowledge";
  const document = (id: string) => `${base}/documents/${encodeURIComponent(id)}`;
  const question = (id: string) => `${base}/questions/${encodeURIComponent(id)}`;
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket); // Old denial must not invalidate a new identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  const post = <T extends object>(path: string, body: object, signal?: AbortSignal) => call<T>(path, { method: "POST", body: JSON.stringify(body), signal });
  return {
    versions(enterpriseId, id, page, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
      return call(`${document(id)}/versions?${q}`, { signal });
    },
    version: (enterpriseId, id, revision, signal) => call(`${document(id)}/versions/${revision}?${params(enterpriseId)}`, { signal }),
    list(enterpriseId, page, status, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20"); q.set("status", status);
      return call(`${base}/documents?${q}`, { signal });
    },
    create: (enterpriseId, input, signal) => post(`${base}/documents`, { enterpriseId, documentCode: input.documentCode, title: input.title, content: input.content }, signal),
    importFile(enterpriseId, file, documentCode, title, signal) {
      const body = new FormData(); body.append("enterpriseId", enterpriseId); body.append("documentCode", documentCode); body.append("title", title); body.append("file", file, file.name);
      return call(`${base}/documents/import`, { method: "POST", body, signal });
    },
    read: (enterpriseId, id, signal) => call(`${document(id)}?${params(enterpriseId)}`, { signal }),
    update: (enterpriseId, id, expectedUpdatedAt, input, signal) => call(document(id), { method: "PATCH", signal,
      body: JSON.stringify({ enterpriseId, expectedUpdatedAt, ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.content === undefined ? {} : { content: input.content }), ...(input.status === undefined ? {} : { status: input.status }) }) }),
    query: (enterpriseId, query, signal) => post(`${base}/${unified ? "unified/" : ""}query`, { enterpriseId, query }, signal),
    source(enterpriseId, evidence, query, signal) {
      const q = params(enterpriseId); q.set("expectedUpdatedAt", evidence.updatedAt); q.set("query", query);
      return call(`${document(evidence.documentId)}/source?${q}`, { signal });
    },
    submitQuestion: (enterpriseId, query, idempotencyKey, signal) => post(`${base}/${unified ? "unified/" : ""}questions`, { enterpriseId, query, idempotencyKey }, signal),
    listQuestions(enterpriseId, page, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
      return call(`${base}/${unified ? "unified/" : ""}questions?${q}`, { signal });
    },
    readQuestion: (enterpriseId, id, signal) => call(`${question(id)}?${params(enterpriseId)}`, { signal }),
    citation: (enterpriseId, qid, did, signal) => call(`${question(qid)}/citations/${encodeURIComponent(did)}?${params(enterpriseId)}`, { signal }),
  };
}
