import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { validateTradePdfCreated, validateTradePdfPage, validateTradePdfPreview, validateTradePdfSource, validateTradePdfSummary } from "./model";
import type { TradePdfImportApi } from "./types";

export const TRADE_PDF_IMPORT_PATH = "/client/ai-itrade/trade-pdf-imports";
export function createTradePdfImportApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): TradePdfImportApi {
  async function call<T extends object>(path: string, init: Parameters<ClientApi>[1], parse: (raw: unknown) => T): Promise<T> {
    const ticket = fence.begin();
    const check = () => { if (init?.signal?.aborted) throw Object.assign(new Error("Request cancelled"), { name: "AbortError" }); fence.issue({}, ticket); };
    try { check(); const raw = await request<unknown>(path, { ...init, cache: "no-store" }); check(); return fence.issue(parse(raw), ticket); }
    catch (error) {
      check(); // A scoped cancellation or stale identity must never invalidate the current session.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  return {
    preview: (input, signal) => call(`${TRADE_PDF_IMPORT_PATH}/preview`, { method: "POST", signal,
      body: JSON.stringify({ enterpriseId: input.enterpriseId, fileAssetId: input.fileAssetId, documentType: input.documentType }) }, raw => validateTradePdfPreview(raw, input)),
    create: (input, signal) => call(TRADE_PDF_IMPORT_PATH, { method: "POST", signal,
      body: JSON.stringify({ enterpriseId: input.enterpriseId, fileAssetId: input.fileAssetId, documentType: input.documentType,
        expectedChecksum: input.expectedChecksum, idempotencyKey: input.idempotencyKey }) }, raw => validateTradePdfCreated(raw, input)),
    list(enterpriseId, page, pageSize, signal) {
      const params = query(enterpriseId); params.set("page", String(page)); params.set("pageSize", String(pageSize));
      return call(`${TRADE_PDF_IMPORT_PATH}?${params}`, { signal }, raw => validateTradePdfPage(raw, enterpriseId, page, pageSize));
    },
    read: (enterpriseId, id, signal) => call(`${TRADE_PDF_IMPORT_PATH}/${encodeURIComponent(id)}?${query(enterpriseId)}`, { signal }, raw => validateTradePdfSummary(raw, enterpriseId, id)),
    source: (enterpriseId, id, signal) => call(`${TRADE_PDF_IMPORT_PATH}/${encodeURIComponent(id)}/source?${query(enterpriseId)}`, { signal }, raw => validateTradePdfSource(raw, enterpriseId, id)),
  };
}
