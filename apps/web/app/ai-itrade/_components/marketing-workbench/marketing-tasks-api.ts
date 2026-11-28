import type { ClientApi } from "@aij/sdk";
import type { MarketingDraft, MarketingStep } from "./types";

export type SavedMarketingTask = Readonly<{
  id: string; enterpriseId: string; ownerMemberId: string; revision: number;
  draft: MarketingDraft; step: MarketingStep; createdAt: string; updatedAt: string; synthetic: boolean;
}>;
export type SavedMarketingVersion = Readonly<{
  revision: number; draft: MarketingDraft; step: MarketingStep; actorMemberId: string; createdAt: string;
}>;
export type MarketingTaskPage = Readonly<{ items: readonly SavedMarketingTask[]; total: number; page: number; pageSize: number }>;
export type MarketingTaskSnapshot = Readonly<{ format: "ai-itrade-marketing-task/v1"; exportedAt: string; task: SavedMarketingTask }>;
export type MarketingTaskWrite = { enterpriseId: string; draft: MarketingDraft; step: MarketingStep };
export interface MarketingTasksApi {
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<MarketingTaskPage>;
  detail(enterpriseId: string, id: string, signal?: AbortSignal): Promise<SavedMarketingTask>;
  create(body: MarketingTaskWrite, signal?: AbortSignal): Promise<SavedMarketingTask>;
  update(id: string, body: MarketingTaskWrite & { expectedRevision: number }, signal?: AbortSignal): Promise<SavedMarketingTask>;
  versions(enterpriseId: string, id: string, signal?: AbortSignal): Promise<readonly SavedMarketingVersion[]>;
  exportSnapshot(enterpriseId: string, id: string, signal?: AbortSignal): Promise<MarketingTaskSnapshot>;
}

/** The existing SDK owns cookie credentials, no-store, envelopes, cancellation and safe failures. */
export function createMarketingTasksApi(api: ClientApi): MarketingTasksApi {
  const base = "/client/plugins/ai-itrade/marketing-tasks";
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  return {
    list: (enterpriseId, page, pageSize, signal) => api(`${base}?${query(enterpriseId)}&page=${page}&pageSize=${pageSize}`, { signal }),
    detail: (enterpriseId, id, signal) => api(`${base}/${encodeURIComponent(id)}?${query(enterpriseId)}`, { signal }),
    create: (body, signal) => api(base, { method: "POST", body: JSON.stringify(body), signal }),
    update: (id, body, signal) => api(`${base}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body), signal }),
    versions: (enterpriseId, id, signal) => api(`${base}/${encodeURIComponent(id)}/versions?${query(enterpriseId)}`, { signal }),
    exportSnapshot: (enterpriseId, id, signal) => api(`${base}/${encodeURIComponent(id)}/export?${query(enterpriseId)}`, { signal }),
  };
}

/** Host may pass this as onExport; the payload must first come from the real export API. */
export function downloadMarketingTaskSnapshot(snapshot: MarketingTaskSnapshot): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `marketing-task-${snapshot.task.id}-r${snapshot.task.revision}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
