import type { ClientApi, ClientBinaryResponse } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { BusinessQuestionsApi, QuestionExport } from "./types";

/** B9 adapter pattern: original SDK, original fence, no credentials or download owner. */
export function createBusinessQuestionsApi(clientApi: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessQuestionsApi {
  const base = "/client/plugins/ai-itrade/business-questions";
  const item = (id: string) => `${base}/${encodeURIComponent(id)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      // An old denial is cancellation; it must not invalidate a new session.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate();
        // Preserve the real denial so the panel purges even if host cleanup throws.
        try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  return {
    create: (input, signal) => guarded(() => clientApi(base, { method: "POST", body: JSON.stringify({ enterpriseId: input.enterpriseId, questionId: input.questionId, requestKey: input.requestKey }), signal })),
    list: (enterpriseId, page, pageSize, signal) => {
      const params = query(enterpriseId); params.set("page", String(page)); params.set("pageSize", String(pageSize));
      return guarded(() => clientApi(`${base}?${params}`, { signal }));
    },
    detail: (enterpriseId, id, signal) => guarded(() => clientApi(`${item(id)}?${query(enterpriseId)}`, { signal })),
    refresh: (enterpriseId, id, signal) => guarded(() => clientApi(`${item(id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    exportVersion: (enterpriseId, id, signal) => guarded(async () => {
      // A returns a JSON attachment rather than an envelope. Use the ORIGINAL SDK's
      // bounded binary branch once, then receipt the parsed JSON for the host sink.
      const file = await clientApi<ClientBinaryResponse>(`${item(id)}/export?${query(enterpriseId)}`, { signal, responseKind: "binary", maxResponseBytes: 512 * 1024 });
      try {
        if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(file.headers.get("content-type") ?? "")) throw new Error("Invalid question export type");
        const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(file.bytes));
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid question export JSON");
        return data as QuestionExport;
      } finally { file.bytes.fill(0); }
    }),
  };
}
