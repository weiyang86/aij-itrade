import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { IndustryCatalogApi } from "./types";
/** Existing SDK retains cookie, CSRF, API prefix and unified response envelope. */
export function createIndustryCatalogApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): IndustryCatalogApi {
  const base = "/client/plugins/ai-itrade/industry-catalog";
  const params = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1] = {}): Promise<T> {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    directory: (enterpriseId, signal) => call(`${base}/directory?${params(enterpriseId)}`, { signal }),
    list(enterpriseId, page, filters = {}, signal) {
      const q = params(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20");
      if (filters.industry) q.set("industry", filters.industry); if (filters.theme) q.set("theme", filters.theme);
      return call(`${base}/batches?${q}`, { signal });
    },
    import(enterpriseId, input, idempotencyKey, signal) {
      const common = { enterpriseId, industry: input.industry, theme: input.theme, idempotencyKey, format: input.format };
      return call(`${base}/batches`, { method: "POST", signal, body: JSON.stringify(input.format === "csv" ? { ...common, csv: input.csv }
        : { ...common, documentCode: input.documentCode, title: input.title, content: input.content }) });
    },
    detail: (enterpriseId, id, signal) => call(`${base}/batches/${encodeURIComponent(id)}?${params(enterpriseId)}`, { signal }),
    source: (enterpriseId, id, signal) => call(`${base}/sources/${encodeURIComponent(id)}?${params(enterpriseId)}`, { signal }),
    query: (enterpriseId, query, signal) => call(`${base}/query`, { method: "POST", signal, body: JSON.stringify({ enterpriseId, query }) }),
  };
}
