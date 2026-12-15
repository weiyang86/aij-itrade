import { readWebsiteRun, type WebsiteCopy, type WebsiteRun, type WebsiteTurn } from "@aij/contracts";
import type { ClientApi } from "@aij/sdk";
import { downloadTradeFile } from "../../_host/trade-documents-api";
import type { SideEffectFence } from "../../_host/side-effect-fence";

export type WebsiteRequest = Readonly<{ requestKey: string; message: string; draft: WebsiteCopy; history: readonly WebsiteTurn[] }>;

export function createWebsiteBuilderApi(client: ClientApi, fence: SideEffectFence, onDenied: () => void) {
  const base = "/client/plugins/ai-itrade/website-builder/runs";
  async function request(path: string, init: Parameters<ClientApi>[1]) {
    const ticket = fence.begin();
    try {
      const result = readWebsiteRun(await client<unknown>(path, { ...init, cache: "no-store" }));
      return fence.issue(result, ticket);
    } catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate();
        onDenied();
      }
      throw error;
    }
  }
  return {
    submit: (enterpriseId: string, value: WebsiteRequest, signal: AbortSignal) => request(base, {
      method: "POST", body: JSON.stringify({ enterpriseId, ...value }), signal,
    }),
    read: (enterpriseId: string, runId: string, signal: AbortSignal) => request(
      `${base}/${encodeURIComponent(runId)}?${new URLSearchParams({ enterpriseId })}`, { signal }),
    deliver: (value: WebsiteRun, sink: (run: WebsiteRun) => void) => fence.deliver(value, sink),
    download: (html: string, filename: string) => {
      const ticket = fence.begin();
      const file = fence.issue({ blob: new Blob([html], { type: "text/html;charset=utf-8" }), originalName: filename }, ticket);
      fence.deliver(file, downloadTradeFile);
    },
  };
}
export type WebsiteBuilderApi = ReturnType<typeof createWebsiteBuilderApi>;
