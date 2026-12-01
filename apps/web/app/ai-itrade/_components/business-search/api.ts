import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { searchTarget, validSearchId, validSearchQuery } from "./model";
import type { BusinessSearchApi, SearchPage } from "./types";

/** Original SDK owns cookies, prefix and envelope; original host fence owns identity lifetime. */
export function createBusinessSearchApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessSearchApi {
  return {
    async search(enterpriseId, query, signal) {
      if (!validSearchId(enterpriseId) || !validSearchQuery(query)) throw Object.assign(new Error("Invalid search input"), { status: 400 });
      const params = new URLSearchParams({ enterpriseId, kind: query.kind, q: query.q, page: String(query.page), pageSize: String(query.pageSize) });
      const ticket = fence.begin();
      try {
        const result = await request<SearchPage>(`/client/ai-itrade/business-search?${params}`, { method: "GET", signal, cache: "no-store" });
        if (signal?.aborted) throw Object.assign(new Error("Search cancelled"), { name: "AbortError" });
        return fence.issue(result, ticket);
      } catch (error) {
        // Check the original generation before handling late 401/403; never revoke a newer identity.
        fence.issue({}, ticket);
        if (!signal?.aborted && error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
          fence.invalidate(); onDenied?.();
        }
        throw error;
      }
    },
    open(page, item, onOpen) {
      if (!page.items.includes(item)) throw new Error("Search item is stale");
      const target = searchTarget(item);
      fence.deliver(page, () => onOpen(target));
    },
  };
}
