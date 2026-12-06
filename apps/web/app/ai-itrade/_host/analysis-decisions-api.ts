import type { ClientBinaryResponse } from "@aij/sdk";
import { clientApi } from "../../components/client-api.mjs";
import type { DecisionApi } from "../_components/analysis-reports/types";
import type { SideEffectFence } from "./side-effect-fence";

/** Original SDK, original session fence and original one-use host download owner. */
export function createAnalysisDecisionsApi(fence: SideEffectFence, onDenied: () => void): DecisionApi {
  const base = "/client/plugins/ai-itrade/analysis-decisions";
  const item = (id: string) => base + "/" + encodeURIComponent(id);
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function guarded<T extends object>(operation: () => Promise<T>): Promise<T> {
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
    create: (input, signal) => guarded(() => clientApi(base, { method: "POST", body: JSON.stringify({
      enterpriseId: input.enterpriseId, days: input.days, requestKey: input.requestKey }), signal })),
    list: (enterpriseId, page, pageSize, signal) => {
      const params = query(enterpriseId); params.set("page", String(page)); params.set("pageSize", String(pageSize));
      return guarded(() => clientApi(base + "?" + params, { signal }));
    },
    detail: (enterpriseId, id, signal) => guarded(() => clientApi(item(id) + "?" + query(enterpriseId), { signal })),
    refresh: (enterpriseId, id, signal) => guarded(() => clientApi(item(id) + "/refresh", { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    word: (enterpriseId, id, signal) => guarded(async () => {
      const file = await clientApi<ClientBinaryResponse>(item(id) + "/word?" + query(enterpriseId),
        { responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024, signal });
      const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const originalName = /^attachment; filename="(analysis-decision-[A-Za-z0-9_-]+\.docx)"$/.exec(file.headers.get("content-disposition") ?? "")?.[1];
      try {
        if (file.headers.get("content-type") !== mime || originalName !== "analysis-decision-" + id + ".docx"
          || file.bytes.length < 4 || file.bytes[0] !== 0x50 || file.bytes[1] !== 0x4b || file.bytes[2] !== 0x03 || file.bytes[3] !== 0x04) {
          throw new Error("Decision report download unavailable");
        }
        return { blob: new Blob([new Uint8Array(file.bytes)], { type: mime }), originalName };
      } finally { file.bytes.fill(0); }
    }),
  };
}
