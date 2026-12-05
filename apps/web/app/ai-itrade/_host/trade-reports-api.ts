import type { ClientBinaryResponse } from "@aij/sdk";
import { clientApi } from "../../components/client-api.mjs";
import type { TradeReportsApi } from "../_components/trade-workbench/reports-types";
import type { TradeFileDownload } from "../_components/trade-workbench/documents-types";
import type { SideEffectFence } from "./side-effect-fence";

/** Same original SDK, session boundary and one-use download receipts as the document host. */
export function createTradeReportsApi(fence: SideEffectFence, onDenied: () => void): TradeReportsApi & {
  word(enterpriseId: string, recordId: string, reportId: string): Promise<TradeFileDownload>;
} {
  const base = "/client/plugins/ai-itrade/trade-documents";
  const path = (recordId: string) => base + "/" + encodeURIComponent(recordId) + "/reports";
  const query = (enterpriseId: string) => "?" + new URLSearchParams({ enterpriseId });
  async function call<T extends object>(operation: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await operation(), generation); }
    catch (error) {
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied();
      }
      throw error;
    }
  }
  return {
    create: (recordId, body) => call(() => clientApi(path(recordId), { method: "POST", body: JSON.stringify(body) })),
    list: (enterpriseId, recordId, page, pageSize) => call(() => clientApi(path(recordId) + query(enterpriseId) + `&page=${page}&pageSize=${pageSize}`)),
    read: (enterpriseId, recordId, reportId) => call(() => clientApi(path(recordId) + "/" + encodeURIComponent(reportId) + query(enterpriseId))),
    word: (enterpriseId, recordId, reportId) => call(async () => {
      const file = await clientApi<ClientBinaryResponse>(path(recordId) + "/" + encodeURIComponent(reportId) + "/word" + query(enterpriseId),
        { responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024 });
      const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const originalName = /^attachment; filename="(trade-review-[A-Za-z0-9_-]+\.docx)"$/.exec(file.headers.get("content-disposition") ?? "")?.[1];
      if (file.headers.get("content-type") !== mime || !originalName || file.bytes.length < 4
        || file.bytes[0] !== 0x50 || file.bytes[1] !== 0x4b || file.bytes[2] !== 0x03 || file.bytes[3] !== 0x04) {
        throw new Error("Word report download unavailable");
      }
      return { blob: new Blob([new Uint8Array(file.bytes)], { type: mime }), originalName };
    }),
    export: (enterpriseId, recordId, reportId) => call(async () => {
      const file = await clientApi<ClientBinaryResponse>(path(recordId) + "/" + encodeURIComponent(reportId) + "/export" + query(enterpriseId),
        { responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024 });
      if (file.headers.get("content-type") !== "application/json") throw new Error("Report download unavailable");
      const originalName = /^attachment; filename="(trade-review-[A-Za-z0-9_-]+\.json)"$/.exec(file.headers.get("content-disposition") ?? "")?.[1] ?? "trade-review.json";
      return { blob: new Blob([new Uint8Array(file.bytes)], { type: "application/json" }), originalName };
    }),
  };
}
