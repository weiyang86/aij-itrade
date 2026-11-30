import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { PdfKnowledgeApi } from "./types";

export function createPdfKnowledgeApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): PdfKnowledgeApi {
  const base = "/client/plugins/ai-itrade/pdf-knowledge/imports";
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    list(enterpriseId, page, pageSize, signal) {
      const query = params(enterpriseId); query.set("page", String(page)); query.set("pageSize", String(pageSize));
      return call(`${base}?${query}`, { signal });
    },
    create: (enterpriseId, input, signal) => call(base, { method: "POST", signal, body: JSON.stringify({ enterpriseId,
      fileAssetId: input.fileAssetId, documentCode: input.documentCode, title: input.title, idempotencyKey: input.idempotencyKey }) }),
    read: (enterpriseId, id, signal) => call(`${base}/${encodeURIComponent(id)}?${params(enterpriseId)}`, { signal }),
    source: (enterpriseId, id, signal) => call(`${base}/${encodeURIComponent(id)}/source?${params(enterpriseId)}`, { signal }),
  };
}
