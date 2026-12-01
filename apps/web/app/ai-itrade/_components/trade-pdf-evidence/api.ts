import type { ClientApi, ClientBinaryResponse } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { evidenceId, evidenceName, validateEvidenceDownload, validateEvidenceManifest } from "./model";
import type { EvidenceDownload, EvidenceSelectors, TradePdfEvidenceApi } from "./types";

export const TRADE_PDF_EVIDENCE_PATH = "/client/ai-itrade/trade-pdf-evidence";
export function createTradePdfEvidenceApi(request: ClientApi, fence: SideEffectFence,
  onDownload: (file: EvidenceDownload) => void, onDenied?: () => void): TradePdfEvidenceApi {
  const path = (s: EvidenceSelectors, download = false) => {
    const query = new URLSearchParams({ enterpriseId: evidenceId(s.enterpriseId), recordId: evidenceId(s.recordId) });
    if (s.pdfImportId !== undefined) query.set("pdfImportId", evidenceId(s.pdfImportId));
    return `${TRADE_PDF_EVIDENCE_PATH}/${evidenceId(s.reportId)}${download ? "/download" : ""}?${query}`;
  };
  async function call<T extends object>(signal: AbortSignal | undefined, operation: () => Promise<T>): Promise<T> {
    const ticket = fence.begin();
    const check = () => {
      if (signal?.aborted) throw Object.assign(new Error("Evidence request cancelled"), { name: "AbortError" });
      fence.issue({}, ticket);
    };
    try { check(); const value = await operation(); check(); return fence.issue(value, ticket); }
    catch (error) {
      check(); // Old/aborted 401 or 403 must never invalidate the current identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    read: (selectors, signal) => call(signal, async () => validateEvidenceManifest(await request<unknown>(path(selectors), { signal, cache: "no-store" }), selectors)),
    download: (selectors, signal) => call(signal, async () => {
      const response = await request<ClientBinaryResponse>(path(selectors, true), { signal, cache: "no-store", responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024 });
      if (response.headers.get("content-type") !== "application/json"
        || response.headers.get("content-disposition") !== `attachment; filename="${evidenceName(selectors.reportId)}"`) throw new Error("Evidence download unavailable");
      const { digest } = validateEvidenceDownload(response.bytes, selectors);
      return { blob: new Blob([new Uint8Array(response.bytes)], { type: "application/json" }), originalName: evidenceName(selectors.reportId), digest };
    }),
    deliver: file => fence.deliver(file, onDownload),
  };
}
