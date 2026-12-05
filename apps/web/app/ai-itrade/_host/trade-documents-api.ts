import type { ClientBinaryResponse } from "@aij/sdk";
import { clientApi } from "../../components/client-api.mjs";
import type { TradeDocumentsApi, TradeFileDescriptor, TradeFileDownload } from "../_components/trade-workbench/documents-types";
import type { SideEffectFence } from "./side-effect-fence";

export function createTradeDocumentsApi(fence: SideEffectFence, onDenied: () => void): TradeDocumentsApi {
  const path = "/client/plugins/ai-itrade/trade-documents";
  const query = (enterpriseId: string) => "?" + new URLSearchParams({ enterpriseId });
  async function call<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) onDenied();
      throw error;
    }
  }
  return {
    list: (enterpriseId, page, pageSize) => call(() => clientApi(path + query(enterpriseId) + `&page=${page}&pageSize=${pageSize}`)),
    read: (enterpriseId, id) => call(() => clientApi(path + "/" + encodeURIComponent(id) + query(enterpriseId))),
    create: input => call(() => clientApi(path, { method: "POST", body: JSON.stringify(input) })),
    update: (id, input) => call(() => clientApi(path + "/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(input) })),
    delete: (id, input) => call(() => clientApi(path + "/" + encodeURIComponent(id), { method: "DELETE", body: JSON.stringify(input) })),
    versions: (enterpriseId, id) => call(() => clientApi(path + "/" + encodeURIComponent(id) + "/versions" + query(enterpriseId))),
    download: (enterpriseId, id) => call(async () => {
      const generation = fence.begin();
      const file = await clientApi<ClientBinaryResponse>(path + "/" + encodeURIComponent(id) + "/file" + query(enterpriseId), { responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024 });
      const disposition = file.headers.get("content-disposition") ?? "";
      const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
      let originalName = "trade-document";
      if (encoded) { try { originalName = decodeURIComponent(encoded); } catch { /* safe fallback */ } }
      originalName = Array.from(originalName).map(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 || char === "/" || char === "\\" ? "_" : char).join("").slice(0, 200) || "trade-document";
      return fence.issue({ blob: new Blob([new Uint8Array(file.bytes)], { type: file.headers.get("content-type") ?? "application/octet-stream" }), originalName }, generation);
    }),
  };
}
export function uploadBusinessFile(file: File, onUploadProgress?: (event: { loaded: number; total: number | null }) => void, signal?: AbortSignal): Promise<TradeFileDescriptor> {
  const body = new FormData(); body.append("file", file);
  return clientApi("/client/files", { method: "POST", body, onUploadProgress, signal });
}
export function downloadTradeFile(file: TradeFileDownload) {
  const url = URL.createObjectURL(file.blob), anchor = document.createElement("a");
  anchor.href = url; anchor.download = file.originalName; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
}
