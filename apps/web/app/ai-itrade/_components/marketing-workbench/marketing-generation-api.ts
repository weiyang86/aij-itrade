import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { MarketingDraft } from "./types";
import { marketingOutputFile, type MarketingChannelExport, type MarketingOutputRepresentation } from "../marketing-output/render";

export type MarketingGeneration = Readonly<{
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  language: string; status: "queued" | "running" | "succeeded" | "failed"; resultRevision: number;
  requestedByCurrentMember: boolean; runId: string | null; promptVersion: "itrade-marketing-copy/v1";
  errorCode: "MODEL_FAILED" | null; createdAt: string; updatedAt: string;
  outcomeUncertain?: boolean;
}>;
export type MarketingResultVersion = Readonly<{
  revision: number; text: string; origin: "generated" | "edited"; actorMemberId: string;
  runId: string; promptVersion: "itrade-marketing-copy/v1"; createdAt: string;
}>;
export type MarketingGenerationDetail = Readonly<{ generation: MarketingGeneration; versions: readonly MarketingResultVersion[] }>;
export type MarketingGenerationPage = Readonly<{ items: readonly MarketingGeneration[]; total: number; page: number; pageSize: number }>;
export type MarketingResultExport = Readonly<{
  format: "ai-itrade-marketing-result/v1"; exportedAt: string; generation: MarketingGeneration;
  source: { revision: number; draft: MarketingDraft }; version: MarketingResultVersion;
}>;
export interface MarketingGenerationApi {
  list(enterpriseId: string, recordId: string, page: number, signal?: AbortSignal): Promise<MarketingGenerationPage>;
  detail(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<MarketingGenerationDetail>;
  submit(recordId: string, body: { enterpriseId: string; expectedSourceRevision: number; requestKey: string; language: string }, signal?: AbortSignal): Promise<MarketingGenerationDetail>;
  refresh(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<MarketingGenerationDetail>;
  save(recordId: string, id: string, body: { enterpriseId: string; expectedResultRevision: number; text: string }, signal?: AbortSignal): Promise<MarketingGenerationDetail>;
  exportVersion(enterpriseId: string, recordId: string, id: string, revision: number, signal?: AbortSignal): Promise<MarketingResultExport>;
}

/** Reuse the host's existing lifecycle fence for every response and the download sink. */
export function createMarketingGenerationApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): MarketingGenerationApi {
  const base = "/client/plugins/ai-itrade/marketing-generation";
  const record = (id: string) => `${base}/${encodeURIComponent(id)}`;
  const request = (recordId: string, id: string) => `${record(recordId)}/requests/${encodeURIComponent(id)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      // A late failure from an old identity is cancellation, never a new session's 401/403.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); onDenied?.();
      }
      throw error;
    }
  }
  return {
    list: (enterpriseId, recordId, page, signal) => guarded(() => api(`${record(recordId)}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    detail: (enterpriseId, recordId, id, signal) => guarded(() => api(`${request(recordId, id)}?${query(enterpriseId)}`, { signal })),
    submit: (recordId, body, signal) => guarded(() => api(record(recordId), { method: "POST", body: JSON.stringify(body), signal })),
    refresh: (enterpriseId, recordId, id, signal) => guarded(() => api(`${request(recordId, id)}/refresh`, { method: "POST", body: JSON.stringify({ enterpriseId }), signal })),
    save: (recordId, id, body, signal) => guarded(() => api(`${request(recordId, id)}/result`, { method: "PATCH", body: JSON.stringify(body), signal })),
    exportVersion: (enterpriseId, recordId, id, revision, signal) => guarded(() => api(`${request(recordId, id)}/versions/${revision}/export?${query(enterpriseId)}`, { signal })),
  };
}

/** Sink can only consume a current one-use receipt issued by this host fence. */
export function deliverMarketingResultExport(fence: SideEffectFence, value: MarketingResultExport, representation?: MarketingOutputRepresentation): void | Promise<void> {
  if (typeof representation === "object" && representation.action === "copy") return deliverMarketingChannelCopy(fence, value, representation);
  fence.deliver(value, snapshot => {
    const file = representation ? marketingOutputFile(snapshot, representation)
      : { body: JSON.stringify(snapshot, null, 2), mime: "application/json;charset=utf-8", extension: "json" };
    const url = URL.createObjectURL(new Blob([file.body], { type: file.mime }));
    try {
      const anchor = document.createElement("a"); anchor.href = url;
      anchor.download = representation ? `marketing-result-${typeof representation === "object" ? representation.channel + "-" + snapshot.generation.id + "-" : ""}r${snapshot.version.revision}.${file.extension}`
        : `marketing-result-${snapshot.generation.id}-r${snapshot.version.revision}.json`;
      anchor.click();
    } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  });
}

/** Invoke the clipboard synchronously inside the original one-use authorization receipt. */
export function deliverMarketingChannelCopy(fence: SideEffectFence, value: MarketingResultExport, request: MarketingChannelExport,
  writeText: (text: string) => Promise<void> = text => navigator.clipboard.writeText(text)): Promise<void> {
  const generation = fence.begin();
  let completion: Promise<void> | undefined;
  fence.deliver(value, snapshot => {
    if (request.kind !== "channel" || request.action !== "copy" || request.representation !== "text") throw new Error("Invalid clipboard representation");
    const file = marketingOutputFile(snapshot, { ...request, action: "download" });
    try { completion = Promise.resolve(writeText(file.body)); }
    catch { completion = Promise.reject(new Error("Clipboard unavailable")); }
  });
  return completion!.then(() => { fence.issue({}, generation); }, () => {
    // Session cancellation takes priority over a late clipboard rejection.
    fence.issue({}, generation);
    throw Object.assign(new Error("Clipboard unavailable"), { code: "UI_CLIPBOARD_UNAVAILABLE" });
  });
}
