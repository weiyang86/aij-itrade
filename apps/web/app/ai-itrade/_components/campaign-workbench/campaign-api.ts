import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";

export type CampaignTemplate = Readonly<{ heading: string; body: string; ctaText: string }>;
export type CampaignSource = Readonly<{ taskId: string; generationId: string; resultRevision: number; label: string; text: string; synthetic: boolean }>;
export type Campaign = Readonly<{
  id: string; enterpriseId: string; taskId: string; generationId: string; resultRevision: number; sourceTaskRevision: number;
  revision: number; status: "draft"; heading: string; synthetic: boolean; createdByMemberId: string; createdAt: string; updatedAt: string;
}>;
export type CampaignDetail = Readonly<{ campaign: Campaign; template: CampaignTemplate; sourceText: string }>;
export type CampaignVersion = Readonly<{ revision: number; template: CampaignTemplate; actorMemberId: string; createdAt: string }>;
export type CampaignPage = Readonly<{ items: readonly Campaign[]; total: number; page: number; pageSize: number }>;
export type CampaignVersionPage = Readonly<{ campaignId: string; items: readonly CampaignVersion[]; total: number; page: number; pageSize: number }>;
export type CampaignCreate = Readonly<{ enterpriseId: string; taskId: string; generationId: string; resultRevision: number; idempotencyKey: string; template: CampaignTemplate }>;
export interface CampaignApi {
  ensureForGeneration?(body: { enterpriseId: string; taskId: string; generationId: string; resultRevision: number }, signal?: AbortSignal): Promise<CampaignDetail>;
  list(enterpriseId: string, page: number, signal?: AbortSignal): Promise<CampaignPage>;
  create(body: CampaignCreate, signal?: AbortSignal): Promise<CampaignDetail>;
  detail(enterpriseId: string, id: string, signal?: AbortSignal): Promise<CampaignDetail>;
  update(id: string, body: { enterpriseId: string; expectedRevision: number; template: CampaignTemplate }, signal?: AbortSignal): Promise<CampaignDetail>;
  versions(enterpriseId: string, id: string, page: number, signal?: AbortSignal): Promise<CampaignVersionPage>;
}

/** Use the host's existing CSRF ClientApi and lifecycle fence, including on late denials. */
export function createCampaignApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): CampaignApi {
  const base = "/client/plugins/ai-itrade/campaigns";
  const item = (id: string) => `${base}/${encodeURIComponent(id)}`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId }).toString();
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    ensureForGeneration: (body, signal) => guarded(() => api(base + "/for-generation", { method: "POST", body: JSON.stringify(body), signal })),
    list: (enterpriseId, page, signal) => guarded(() => api(`${base}?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
    create: (body, signal) => guarded(() => api(base, { method: "POST", body: JSON.stringify(body), signal })),
    detail: (enterpriseId, id, signal) => guarded(() => api(`${item(id)}?${query(enterpriseId)}`, { signal })),
    update: (id, body, signal) => guarded(() => api(item(id), { method: "PATCH", body: JSON.stringify(body), signal })),
    versions: (enterpriseId, id, page, signal) => guarded(() => api(`${item(id)}/versions?${query(enterpriseId)}&page=${page}&pageSize=20`, { signal })),
  };
}
