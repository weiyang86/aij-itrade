import { ConflictException, NotFoundException } from "@nestjs/common";
import type { CampaignPublicationScope, PublicCampaignAccess, PublicCampaignAccessScope, PublishedCampaignScope } from "./campaign-publication.ports";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";

export type DirectPublicationSnapshot = {
  campaign_id: string; campaign_revision: number; source_record_id: string; generation_id: string;
  source_task_revision: number; result_revision: number; template: CampaignTemplate; synthetic: boolean;
};

export async function directPublicationSnapshot(scope: CampaignPublicationScope, campaignId: string, revision: number): Promise<DirectPublicationSnapshot> {
  const rows = await scope.tx.$queryRaw<DirectPublicationSnapshot[]>`SELECT c.id AS campaign_id,c.revision AS campaign_revision,
    c.source_record_id,c.generation_id,c.source_task_revision,c.result_revision,v.template,c.synthetic
    FROM ai_itrade_campaign c JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
    JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id
    JOIN ai_itrade_enterprise e ON e.id=c.enterprise_id AND e.project_id=c.project_id
    JOIN ai_itrade_marketing_task t ON t.record_id=r.id
    JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id AND g.record_id=r.id AND g.project_id=c.project_id
      AND g.enterprise_id=c.enterprise_id AND g.workspace_id=e.workspace_id
    JOIN ai_itrade_marketing_result_version rv ON rv.generation_id=g.id AND rv.revision=c.result_revision
      AND rv.ai_run_id=g.ai_run_id AND rv.prompt_version=g.prompt_version
    WHERE c.id=${campaignId} AND c.project_id=${scope.projectId} AND c.enterprise_id=${scope.enterpriseId}
      AND c.source_record_id=${scope.recordId ?? null} AND c.revision=${revision} AND c.status='draft'
      AND e.workspace_id=${scope.workspaceId} AND e.status='active' AND e.synthetic=${scope.synthetic} AND c.synthetic=e.synthetic
      AND r.kind='marketing-task' AND r.status='active' AND t.revision=c.source_task_revision
      AND g.status='succeeded' AND g.source_revision=c.source_task_revision AND g.result_revision=c.result_revision AND rv.text=c.source_text
      AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id=${scope.memberId}
        OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment assignment WHERE assignment.record_id=r.id
          AND assignment.project_id=r.project_id AND assignment.enterprise_id=r.enterprise_id AND assignment.member_id=${scope.memberId}))
    FOR SHARE OF e,r,c,t,g`;
  if (rows.length !== 1) throw new ConflictException({ code: "CAMPAIGN_PUBLICATION_CHANGED", message: "Activity or source version changed; reload before publishing" });
  return rows[0];
}

type DirectBinding = { enterprise_id: string; workspace_id: string; published_by_member_id: string; source_record_id: string; review_id: string | null };
type DirectPublicRow = DirectBinding & { id: string; campaign_id: string; source_owner_member_id: string; template: CampaignTemplate;
  template_hash: string; synthetic: boolean; published_at: Date | string };

export async function withDirectPublished<T>(scope: PublicCampaignAccessScope, slug: string, binding: DirectBinding, access: PublicCampaignAccess,
  safeTemplate: (value: unknown) => value is CampaignTemplate, templateHash: (template: CampaignTemplate) => string,
  operation: (scope: PublishedCampaignScope) => Promise<T>): Promise<T> {
  const missing = () => new NotFoundException("Campaign unavailable");
  const actors = { enterpriseId: binding.enterprise_id, workspaceId: binding.workspace_id, publisherMemberId: binding.published_by_member_id,
    reviewerMemberId: null, sourceRecordId: binding.source_record_id, publicationMode: "direct" as const };
  if (binding.review_id !== null) throw missing();
  await access.assertActors(scope, actors);
  const rows = await scope.tx.$queryRaw<DirectPublicRow[]>`SELECT p.*,r.owner_member_id AS source_owner_member_id
    FROM ai_itrade_campaign_publication p
    JOIN ai_itrade_enterprise e ON e.id=p.enterprise_id AND e.project_id=p.project_id AND e.workspace_id=p.workspace_id
    JOIN ai_itrade_campaign c ON c.id=p.campaign_id AND c.project_id=p.project_id AND c.enterprise_id=p.enterprise_id
    JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=p.campaign_revision
    JOIN ai_itrade_scoped_record r ON r.id=p.source_record_id AND r.project_id=p.project_id AND r.enterprise_id=p.enterprise_id
    JOIN ai_itrade_marketing_task t ON t.record_id=r.id
    JOIN ai_itrade_marketing_generation g ON g.id=p.generation_id AND g.record_id=r.id AND g.project_id=p.project_id
      AND g.enterprise_id=p.enterprise_id AND g.workspace_id=p.workspace_id
    JOIN ai_itrade_marketing_result_version rv ON rv.generation_id=g.id AND rv.revision=p.result_revision
      AND rv.ai_run_id=g.ai_run_id AND rv.prompt_version=g.prompt_version
    WHERE p.project_id=${scope.projectId} AND p.public_slug=${slug} AND p.publication_mode='direct' AND p.review_id IS NULL
      AND p.status='published' AND p.revision=1 AND p.withdrawn_at IS NULL AND e.status='active' AND e.synthetic=p.synthetic
      AND c.synthetic=p.synthetic AND c.status='draft' AND c.source_record_id=p.source_record_id AND c.generation_id=p.generation_id
      AND c.revision=p.campaign_revision AND c.source_task_revision=p.source_task_revision AND c.result_revision=p.result_revision
      AND r.kind='marketing-task' AND r.status='active' AND t.revision=p.source_task_revision
      AND g.status='succeeded' AND g.source_revision=p.source_task_revision AND g.result_revision=p.result_revision
      AND rv.text=c.source_text AND v.template=p.template FOR SHARE OF e,r,c,t,g,p`;
  if (rows.length !== 1) throw missing();
  const publication = rows[0];
  if (!safeTemplate(publication.template) || templateHash(publication.template) !== publication.template_hash
    || !Number.isFinite(new Date(publication.published_at).getTime()) || publication.enterprise_id !== binding.enterprise_id
    || publication.workspace_id !== binding.workspace_id || publication.source_record_id !== binding.source_record_id
    || publication.published_by_member_id !== binding.published_by_member_id) throw missing();
  await access.assertActors(scope, actors);
  return operation({ tx: scope.tx, projectId: scope.projectId, enterpriseId: publication.enterprise_id, workspaceId: publication.workspace_id,
    publicationId: publication.id, campaignId: publication.campaign_id, sourceRecordId: publication.source_record_id,
    sourceOwnerMemberId: publication.source_owner_member_id, synthetic: publication.synthetic,
    template: Object.freeze({ ...publication.template }), publishedAt: new Date(publication.published_at).toISOString() });
}
