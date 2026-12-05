import type { CampaignApi } from "../_components/campaign-workbench/campaign-api";
import type { CampaignPublication, CampaignPublicationApi } from "../_components/campaign-publication/api";
import type { MarketingTasksApi } from "../_components/marketing-workbench/marketing-tasks-api";
import type { MarketingGenerationApi } from "../_components/marketing-workbench/marketing-generation-api";
import type { MarketingOutputIntegration, MarketingOutputRequest } from "../_components/marketing-output";
import type { SideEffectFence } from "./side-effect-fence";

type State = { pending: boolean; error: string | null; publication: MarketingOutputIntegration["publication"];
  publications: readonly NonNullable<MarketingOutputIntegration["publication"]>[] };
export function createMarketingOutputController(options: {
  enterpriseId: string; canPublish: boolean; fence: SideEffectFence; tasks: MarketingTasksApi;
  generations: MarketingGenerationApi; campaigns: CampaignApi; publications: CampaignPublicationApi;
  readPublic: (slug: string) => Promise<{ publicationId: string }>;
  onOpenCampaign: (campaignId: string) => void;
}) {
  let state: State = { pending: false, error: null, publication: undefined, publications: [] };
  let disposed = false;
  let refreshEpoch = 0;
  let retry: { signature: string; key: string } | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const changed = () => Object.assign(new Error("Saved marketing source changed"), { status: 409 });
  const bound = (publication: CampaignPublication, request: MarketingOutputRequest) => publication.enterpriseId === request.enterpriseId
    && publication.taskId === request.taskId && publication.sourceTaskRevision === request.sourceRevision
    && publication.generationId === request.generationId && publication.resultRevision === request.resultRevision;
  async function refreshPublications() {
    if (disposed) return;
    const epoch = ++refreshEpoch;
    let receipt: number;
    try { receipt = options.fence.begin(); } catch { return; }
    const publications: NonNullable<MarketingOutputIntegration["publication"]>[] = [];
    try {
      for (let page = 1; page <= 5; page++) {
        const listing = await options.publications.list(options.enterpriseId, page);
        if (disposed || epoch !== refreshEpoch) return;
        options.fence.issue({}, receipt);
        if (listing.page !== page || listing.pageSize !== 20 || !Array.isArray(listing.items)) throw changed();
        for (const publication of listing.items) {
          if (publication.enterpriseId !== options.enterpriseId || !/^[A-Za-z0-9_-]{32}$/.test(publication.publicSlug)) throw changed();
          if (publication.status === "published") {
            try {
              const visible = await options.readPublic(publication.publicSlug);
              if (visible.publicationId !== publication.id) continue;
            } catch (error) {
              if (error && typeof error === "object" && "status" in error && Number(error.status) === 404) continue;
              throw error;
            }
          }
          if (disposed || epoch !== refreshEpoch) return;
          options.fence.issue({}, receipt);
          publications.push({ enterpriseId: publication.enterpriseId, taskId: publication.taskId, sourceRevision: publication.sourceTaskRevision,
            generationId: publication.generationId, resultRevision: publication.resultRevision, status: publication.status,
            ...(publication.status === "published" ? { publicUrl: "/ai-itrade/public/campaigns/" + publication.publicSlug } : {}) });
        }
        if (page * listing.pageSize >= listing.total) break;
      }
      if (!disposed && epoch === refreshEpoch) set({ publications });
    } catch { if (!disposed && epoch === refreshEpoch) set({ publications: [] }); }
  }
  async function publish(request: MarketingOutputRequest) {
    if (disposed || state.pending || !options.canPublish || !options.campaigns.ensureForGeneration) return;
    if (request.enterpriseId !== options.enterpriseId) { set({ error: "请切换到该任务所在企业后重试。" }); return; }
    refreshEpoch++;
    const receipt = options.fence.begin();
    const current = () => { if (disposed) throw Object.assign(new Error("Disposed"), { name: "AbortError" }); options.fence.issue({}, receipt); };
    set({ pending: true, error: null });
    try {
      const [task, detail] = await Promise.all([options.tasks.detail(request.enterpriseId, request.taskId),
        options.generations.detail(request.enterpriseId, request.taskId, request.generationId)]);
      current();
      const generation = detail.generation;
      const version = detail.versions.find(value => value.revision === request.resultRevision);
      if (task.id !== request.taskId || task.enterpriseId !== request.enterpriseId || task.revision !== request.sourceRevision
        || (task.draft.outputMode ?? "content") !== request.outputMode || generation.id !== request.generationId
        || generation.recordId !== request.taskId || generation.enterpriseId !== request.enterpriseId
        || generation.status !== "succeeded" || !generation.sourceIsCurrent || generation.sourceRevision !== request.sourceRevision
        || generation.resultRevision !== request.resultRevision || generation.language !== request.language || !version
        || version.runId !== generation.runId) throw changed();
      const activity = await options.campaigns.ensureForGeneration({ enterpriseId: request.enterpriseId, taskId: request.taskId,
        generationId: request.generationId, resultRevision: request.resultRevision });
      current();
      const campaign = activity.campaign;
      if (campaign.enterpriseId !== request.enterpriseId || campaign.taskId !== request.taskId || campaign.sourceTaskRevision !== request.sourceRevision
        || campaign.generationId !== request.generationId || campaign.resultRevision !== request.resultRevision || activity.sourceText !== version.text) throw changed();
      if (campaign.revision !== 1 || activity.template.body !== version.text) {
        set({ error: "活动内容已另行编辑，请核对活动当前页面后发布。" });
        options.onOpenCampaign(campaign.id);
        return;
      }
      let publication: CampaignPublication | undefined;
      for (let page = 1; page <= 50; page++) {
        const listing = await options.publications.list(request.enterpriseId, page);
        current();
        if (listing.page !== page || listing.pageSize !== 20 || !Array.isArray(listing.items)
          || listing.items.some(value => value.enterpriseId !== request.enterpriseId)) throw changed();
        publication = listing.items.find(value => value.campaignId === campaign.id && value.campaignRevision === campaign.revision && bound(value, request));
        if (publication || page * listing.pageSize >= listing.total) break;
        if (page === 50) throw Object.assign(new Error("Publication list limit"), { status: 409 });
      }
      if (!publication) {
        const signature = JSON.stringify([request.enterpriseId, campaign.id, campaign.revision]);
        if (retry?.signature !== signature) retry = { signature, key: crypto.randomUUID().replaceAll("-", "") };
        publication = await options.publications.publishDirect({ enterpriseId: request.enterpriseId, campaignId: campaign.id,
          expectedRevision: campaign.revision, idempotencyKey: retry.key });
        current();
      }
      if (!bound(publication, request) || publication.campaignId !== campaign.id || publication.campaignRevision !== campaign.revision
        || !/^[A-Za-z0-9_-]{32}$/.test(publication.publicSlug) || !["published", "withdrawn"].includes(publication.status)) throw changed();
      if (publication.status === "published") {
        const visible = await options.readPublic(publication.publicSlug);
        current();
        if (visible.publicationId !== publication.id) throw changed();
      }
      set({ publication: { enterpriseId: publication.enterpriseId, taskId: publication.taskId, sourceRevision: publication.sourceTaskRevision,
        generationId: publication.generationId, resultRevision: publication.resultRevision, status: publication.status,
        ...(publication.status === "published" ? { publicUrl: "/ai-itrade/public/campaigns/" + publication.publicSlug } : {}) },
        error: publication.status === "withdrawn" ? "此活动版本已撤回，请在活动中保存新版本后发布。" : null });
      retry = null;
    } catch (error) {
      if (disposed) return;
      try { current(); } catch { set({ pending: false, error: null, publication: undefined }); return; }
      const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
      set({ error: status === 409 ? "任务或活动版本已变化，请读取最新内容后再发布。"
        : status === 404 ? "当前活动或公开页面不可用，请到活动与线索中核对。"
          : "发布尚未确认完成，请使用同一操作重试；系统会复用原请求。" });
    } finally { if (!disposed && state.pending) set({ pending: false }); }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    activate() { disposed = false; },
    dispose() { disposed = true; refreshEpoch++; listeners.clear(); retry = null; state = { pending: false, error: null, publication: undefined, publications: [] }; },
    refreshPublications,
    publish,
  };
}
