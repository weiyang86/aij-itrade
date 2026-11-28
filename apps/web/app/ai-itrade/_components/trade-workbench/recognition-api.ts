import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { TradeRecognitionApi } from "./recognition-types";

/** Host passes its existing SDK and identity fence. No standalone fetch, token or storage owner. */
export function createTradeRecognitionApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): TradeRecognitionApi {
  const base = (recordId: string) => `/client/plugins/ai-itrade/trade-documents/${encodeURIComponent(recordId)}/recognitions`;
  const item = (recordId: string, id: string) => `${base(recordId)}/${encodeURIComponent(id)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    list: (enterpriseId, recordId, page, signal) => guarded(() => api(`${base(recordId)}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    detail: (enterpriseId, recordId, id, signal) => guarded(() => api(`${item(recordId, id)}?${query(enterpriseId)}`, { signal })),
    submit: (recordId, input, signal) => guarded(() => api(base(recordId), { method: "POST", body: JSON.stringify(input), signal })),
    refresh: (enterpriseId, recordId, id, signal) => guarded(() => api(`${item(recordId, id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    review: (recordId, id, input, signal) => guarded(() => api(`${item(recordId, id)}/review`, { method: "POST", body: JSON.stringify(input), signal })),
  };
}
