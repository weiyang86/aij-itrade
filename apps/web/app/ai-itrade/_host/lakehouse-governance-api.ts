import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "./side-effect-fence";
import type { LakehouseGovernanceApi } from "../_components/lakehouse-cockpit/types";
/** Original SDK owns the cookie, origin, CID and response envelope. Same fence owns downloads. */
export function createLakehouseGovernanceApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): LakehouseGovernanceApi {
  const base = "/client/plugins/ai-itrade/lakehouse-governance";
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
    read: (enterpriseId, page, signal) => call(`${base}?${new URLSearchParams({ enterpriseId, page: String(page), pageSize: "20" })}`, { signal }),
    check: (body, signal) => call(`${base}/checks`, { method: "POST", body: JSON.stringify(body), signal }),
    repair: (ruleId, body, signal) => call(`${base}/repairs/${encodeURIComponent(ruleId)}`, { method: "POST", body: JSON.stringify(body), signal }),
    export: (enterpriseId, signal) => call(`${base}/export?${new URLSearchParams({ enterpriseId })}`, { signal }),
  };
}
