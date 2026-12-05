import { ConflictException, HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";
import { marketingRecordId } from "../marketing-tasks/marketing-tasks.dto";
import { CampaignPublicationListDto, CampaignPublicationQueryDto, DirectPublishCampaignDto, PublishCampaignDto, WithdrawCampaignPublicationDto, campaignPublicationInput, type CampaignPublication, type CampaignPublicationPage, type PublicCampaign } from "./campaign-publication.dto";
import { directPublicationSnapshot, withDirectPublished } from "./direct-publication";
import { ITRADE_BUSINESS_ACCESS, ITRADE_CAMPAIGN_PUBLICATION_REVIEW, ITRADE_PUBLIC_CAMPAIGN_ACCESS, type CampaignPublicationBusinessAccess, type CampaignPublicationEvent, type CampaignPublicationReview, type CampaignPublicationScope, type CampaignReview, type PublicCampaignAccess, type PublicCampaignAccessScope, type PublicCampaignRequest, type PublishedCampaignScope } from "./campaign-publication.ports";

type Stored = {
  id: string; project_id: string; enterprise_id: string; workspace_id: string; campaign_id: string; campaign_revision: number;
  review_id: string | null; publication_mode?: "reviewed" | "direct"; source_record_id: string; generation_id: string; source_task_revision: number; result_revision: number;
  template_hash: string; template: CampaignTemplate; synthetic: boolean; published_by_member_id: string;
  public_slug: string; status: "published" | "withdrawn"; revision: 1 | 2; idempotency_key: string; request_hash: string;
  published_at: Date | string; withdrawn_at: Date | string | null; withdrawn_by_member_id: string | null;
  withdraw_idempotency_key: string | null; withdraw_request_hash: string | null;
};
type PublicStored = Stored & { source_owner_member_id: string; reviewer_member_id: string | null };
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const publicationTemplateHash = (t: CampaignTemplate) => hash({ heading: t.heading, body: t.body, ctaText: t.ctaText });
const wide = (s: CampaignPublicationScope) => s.role !== "user" && s.recordVisibility === "enterprise";
const missing = () => new NotFoundException("Campaign unavailable");
const unavailable = () => new ServiceUnavailableException("Campaign publications unavailable");
const changed = () => new ConflictException({ code: "CAMPAIGN_PUBLICATION_CHANGED", message: "Campaign, source, approval or publication changed; reload and retain your input" });
const keyConflict = () => new ConflictException({ code: "CAMPAIGN_PUBLICATION_IDEMPOTENCY_CONFLICT", message: "This request key or review is already bound to a publication" });
/** No executable/URL fields. HTML-looking content remains literal text in the fixed React template. */
export function safePublicationTemplate(value: unknown): value is CampaignTemplate {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).sort().join(",") !== "body,ctaText,heading") return false;
  const t = value as CampaignTemplate;
  return ([['heading', 160], ['body', 20000], ['ctaText', 80]] as const).every(([key, max]) =>
    typeof t[key] === "string" && t[key].trim().length > 0 && t[key].length <= max
      && !Array.from(t[key]).some(c => c.charCodeAt(0) < 32 && ![9, 10, 13].includes(c.charCodeAt(0))));
}

/** Business-only publication owner. All auth/audit/transactions are supplied by the original owners. */
@Injectable()
export class CampaignPublicationService {
  constructor(
    @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: CampaignPublicationBusinessAccess,
    @Inject(ITRADE_CAMPAIGN_PUBLICATION_REVIEW) private readonly reviews: CampaignPublicationReview,
    @Inject(ITRADE_PUBLIC_CAMPAIGN_ACCESS) private readonly publicAccess: PublicCampaignAccess,
  ) {}

  publishDirect(request: ClientRequest, input: unknown): Promise<CampaignPublication> {
    const body = campaignPublicationInput(DirectPublishCampaignDto, input);
    return this.access.run(request, "operate", this.selection(body.enterpriseId, "campaign-publication-direct-publish", body.campaignId), async scope => {
      const requestKey = hash([scope.projectId, scope.enterpriseId, scope.memberId, body.idempotencyKey]);
      const payload = hash(["direct", scope.projectId, scope.enterpriseId, scope.memberId, body.campaignId, body.expectedRevision]);
      const previous = await scope.tx.$queryRaw<Stored[]>`SELECT * FROM ai_itrade_campaign_publication
        WHERE project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND published_by_member_id=${scope.memberId} AND idempotency_key=${requestKey}`;
      if (previous.length) {
        if (previous.length !== 1 || previous[0].request_hash !== payload || previous[0].publication_mode !== "direct"
          || previous[0].review_id !== null || previous[0].campaign_id !== body.campaignId) throw keyConflict();
        return this.output(await this.read(scope, previous[0].id, body.campaignId));
      }
      const snapshot = await directPublicationSnapshot(scope, body.campaignId, body.expectedRevision);
      if (!safePublicationTemplate(snapshot.template)) throw changed();
      await this.publicAccess.assertActors(scope, { enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId,
        publisherMemberId: scope.memberId, reviewerMemberId: null, sourceRecordId: this.parent(scope), publicationMode: "direct" });
      const inserted = await scope.tx.$executeRaw`INSERT INTO ai_itrade_campaign_publication
        (id,project_id,enterprise_id,workspace_id,campaign_id,campaign_revision,review_id,publication_mode,source_record_id,generation_id,
          source_task_revision,result_revision,template_hash,template,synthetic,published_by_member_id,public_slug,status,revision,idempotency_key,request_hash)
        VALUES (${randomUUID()},${scope.projectId},${scope.enterpriseId},${scope.workspaceId},${body.campaignId},${body.expectedRevision},NULL,'direct',
          ${snapshot.source_record_id},${snapshot.generation_id},${snapshot.source_task_revision},${snapshot.result_revision},
          ${publicationTemplateHash(snapshot.template)},${JSON.stringify(snapshot.template)}::jsonb,${snapshot.synthetic},${scope.memberId},
          ${randomBytes(24).toString("base64url")},'published',1,${requestKey},${payload}) ON CONFLICT DO NOTHING`;
      if (inserted !== 0 && inserted !== 1) throw unavailable();
      const saved = await scope.tx.$queryRaw<Stored[]>`SELECT * FROM ai_itrade_campaign_publication
        WHERE project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND published_by_member_id=${scope.memberId} AND idempotency_key=${requestKey}`;
      if (saved.length !== 1 || saved[0].request_hash !== payload || saved[0].publication_mode !== "direct" || saved[0].review_id !== null) throw keyConflict();
      return this.output(await this.read(scope, saved[0].id, body.campaignId));
    });
  }

  publish(request: ClientRequest, input: unknown): Promise<CampaignPublication> {
    const b = campaignPublicationInput(PublishCampaignDto, input);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-publication-publish", b.campaignId), async s => {
      const key = hash([s.projectId, s.enterpriseId, s.memberId, b.idempotencyKey]);
      const payload = hash([s.projectId, s.enterpriseId, s.memberId, b.campaignId, b.reviewId, b.expectedRevision]);
      // Replays never reactivate a withdrawn/stale publication. They return the original persisted record.
      const previous = await s.tx.$queryRaw<Stored[]>`SELECT * FROM ai_itrade_campaign_publication
        WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND published_by_member_id=${s.memberId} AND idempotency_key=${key}`;
      if (previous.length) {
        if (previous.length !== 1 || previous[0].request_hash !== payload || previous[0].campaign_id !== b.campaignId) throw keyConflict();
        return this.output(await this.read(s, previous[0].id, b.campaignId));
      }
      const a = await this.reviews.requireApprovedSnapshot(s, b.reviewId, b.campaignId, b.expectedRevision);
      this.assertApproved(s, a, b.reviewId, b.campaignId, b.expectedRevision);
      await this.publicAccess.assertActors(s, { enterpriseId: s.enterpriseId, workspaceId: s.workspaceId,
        publisherMemberId: s.memberId, reviewerMemberId: a.decision!.reviewerMemberId, sourceRecordId: a.taskId });
      const n = await s.tx.$executeRaw`INSERT INTO ai_itrade_campaign_publication
        (id,project_id,enterprise_id,workspace_id,campaign_id,campaign_revision,review_id,source_record_id,generation_id,
          source_task_revision,result_revision,template_hash,template,synthetic,published_by_member_id,public_slug,status,revision,idempotency_key,request_hash)
        VALUES (${randomUUID()},${s.projectId},${s.enterpriseId},${s.workspaceId},${b.campaignId},${b.expectedRevision},${a.id},${a.taskId},${a.generationId},
          ${a.sourceTaskRevision},${a.resultRevision},${a.templateHash},${JSON.stringify(a.template)}::jsonb,${a.synthetic},${s.memberId},
          ${randomBytes(24).toString("base64url")},'published',1,${key},${payload}) ON CONFLICT DO NOTHING`;
      if (n !== 0 && n !== 1) throw unavailable();
      const saved = await s.tx.$queryRaw<Stored[]>`SELECT * FROM ai_itrade_campaign_publication
        WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND published_by_member_id=${s.memberId} AND idempotency_key=${key}`;
      if (saved.length !== 1 || saved[0].request_hash !== payload || saved[0].review_id !== a.id) throw keyConflict();
      return this.output(await this.read(s, saved[0].id, b.campaignId));
    });
  }

  list(request: ClientRequest, input: unknown): Promise<CampaignPublicationPage> {
    const q = campaignPublicationInput(CampaignPublicationListDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-publication-list"), async s => {
      const [page] = await s.tx.$queryRaw<{ items: Stored[]; total: number }[]>`WITH visible AS (
        SELECT p.* FROM ai_itrade_campaign_publication p JOIN ai_itrade_campaign c ON c.id=p.campaign_id
          JOIN ai_itrade_scoped_record r ON r.id=p.source_record_id
        WHERE p.project_id=${s.projectId} AND p.enterprise_id=${s.enterpriseId} AND p.workspace_id=${s.workspaceId}
          AND c.project_id=p.project_id AND c.enterprise_id=p.enterprise_id AND c.source_record_id=r.id AND c.status='draft'
          AND r.project_id=p.project_id AND r.enterprise_id=p.enterprise_id AND r.kind='marketing-task' AND r.status='active'
          AND (${wide(s)}::boolean OR r.owner_member_id=${s.memberId} OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment x
            WHERE x.record_id=r.id AND x.project_id=r.project_id AND x.enterprise_id=r.enterprise_id AND x.member_id=${s.memberId})))
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p.published_at DESC,p.id DESC),'[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY published_at DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;
      if (!page || !Array.isArray(page.items)) throw unavailable();
      return { items: page.items.map(p => this.output(p)), total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<CampaignPublication> {
    marketingRecordId(id); const q = campaignPublicationInput(CampaignPublicationQueryDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-publication-read", q.campaignId), async s => this.output(await this.read(s, id, q.campaignId)));
  }

  withdraw(request: ClientRequest, id: string, input: unknown): Promise<CampaignPublication> {
    marketingRecordId(id); const b = campaignPublicationInput(WithdrawCampaignPublicationDto, input);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-publication-withdraw", b.campaignId), async s => {
      const p = await this.read(s, id, b.campaignId, true);
      const key = hash([s.projectId, s.enterpriseId, s.memberId, b.idempotencyKey]);
      const payload = hash([s.projectId, s.enterpriseId, s.memberId, id, b.campaignId, b.expectedPublicationRevision]);
      if (p.status === "withdrawn") {
        if (p.withdrawn_by_member_id === s.memberId && p.withdraw_idempotency_key === key && p.withdraw_request_hash === payload) return this.output(p);
        throw changed();
      }
      if (p.revision !== b.expectedPublicationRevision || p.revision !== 1) throw changed();
      try {
        const n = await s.tx.$executeRaw`UPDATE ai_itrade_campaign_publication SET status='withdrawn',revision=2,withdrawn_at=CURRENT_TIMESTAMP,
          withdrawn_by_member_id=${s.memberId},withdraw_idempotency_key=${key},withdraw_request_hash=${payload}
          WHERE id=${id} AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND campaign_id=${b.campaignId} AND status='published' AND revision=${b.expectedPublicationRevision}`;
        if (n === 0) throw changed(); if (n !== 1) throw unavailable();
      } catch (error) {
        if (error && typeof error === "object" && "meta" in error && (error.meta as { code?: string } | null)?.code === "23505") throw keyConflict();
        throw error;
      }
      return this.output(await this.read(s, id, b.campaignId));
    });
  }

  publicDetail(request: PublicCampaignRequest, slug: string): Promise<PublicCampaign> {
    return this.withPublished(request, slug, async s => ({ publicationId: s.publicationId, heading: s.template.heading, body: s.template.body,
      ctaText: s.template.ctaText, synthetic: s.synthetic, publishedAt: s.publishedAt }));
  }

  /** C writes leads ONLY in this callback. Locks remain held through C + root AuditLog/commit. */
  withPublished<T>(request: PublicCampaignRequest, slug: string, operation: (scope: PublishedCampaignScope) => Promise<T>): Promise<T> {
    if (typeof slug !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(slug)) return Promise.reject(missing());
    return this.publicAccess.run(request, s => this.withPublishedInTransaction(s, slug, operation)).catch((error: unknown) => {
      if (error instanceof HttpException && [401, 403, 404].includes(error.getStatus())) throw missing();
      throw error;
    });
  }

  /** Original validity rules, same caller transaction. No ClientMember impersonation or nested public Gate. */
  async withPublishedInTransaction<T>(s: PublicCampaignAccessScope, slug: string,
    operation: (scope: PublishedCampaignScope) => Promise<T>): Promise<T> {
      if (typeof slug !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(slug)) throw missing();
      // Resolve immutable bindings without locks, then take original membership
      // advisory locks BEFORE the parent share lock, matching private Gate order.
      // The authoritative query below locks and rechecks the entire binding.
      const bindings = await s.tx.$queryRaw<PublicStored[]>`SELECT p.*,d.reviewer_member_id FROM ai_itrade_campaign_publication p
        LEFT JOIN ai_itrade_campaign_review_decision d ON d.review_id=p.review_id AND d.project_id=p.project_id AND d.enterprise_id=p.enterprise_id
        WHERE p.project_id=${s.projectId} AND p.public_slug=${slug} AND p.status='published'`;
      if (bindings.length !== 1) throw missing();
      const binding = bindings[0];
      if (binding.publication_mode === "direct") return withDirectPublished(s, slug, binding, this.publicAccess, safePublicationTemplate, publicationTemplateHash, operation);
      await this.publicAccess.assertActors(s, { enterpriseId: binding.enterprise_id, workspaceId: binding.workspace_id,
        publisherMemberId: binding.published_by_member_id, reviewerMemberId: binding.reviewer_member_id, sourceRecordId: binding.source_record_id });
      const rows = await s.tx.$queryRaw<PublicStored[]>`SELECT p.*,r.owner_member_id AS source_owner_member_id,d.reviewer_member_id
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
          JOIN ai_itrade_campaign_review a ON a.id=p.review_id AND a.project_id=p.project_id AND a.enterprise_id=p.enterprise_id
          JOIN ai_itrade_campaign_review_decision d ON d.review_id=a.id AND d.project_id=a.project_id AND d.enterprise_id=a.enterprise_id
        WHERE p.project_id=${s.projectId} AND p.public_slug=${slug} AND p.status='published' AND p.revision=1 AND p.withdrawn_at IS NULL
          AND e.status='active' AND e.synthetic=p.synthetic AND c.synthetic=p.synthetic AND a.synthetic=p.synthetic
          AND c.status='draft' AND c.source_record_id=p.source_record_id AND c.generation_id=p.generation_id
          AND c.revision=p.campaign_revision AND c.source_task_revision=p.source_task_revision AND c.result_revision=p.result_revision
          AND r.kind='marketing-task' AND r.status='active' AND t.revision=p.source_task_revision
          AND g.status='succeeded' AND g.source_revision=p.source_task_revision AND g.result_revision=p.result_revision AND rv.text=c.source_text
          AND a.campaign_id=p.campaign_id AND a.campaign_revision=p.campaign_revision AND a.source_record_id=p.source_record_id
          AND a.generation_id=p.generation_id AND a.source_task_revision=p.source_task_revision AND a.result_revision=p.result_revision
          AND a.created_by_member_id=c.created_by_member_id AND a.template=p.template AND a.template_hash=p.template_hash AND v.template=p.template
          AND d.decision='approved' AND d.decision_revision=1 AND d.reviewer_member_id<>a.created_by_member_id AND d.reviewer_member_id<>a.submitted_by_member_id
        FOR SHARE OF e,r,c,t,g,a,d,p`;
      if (rows.length !== 1) throw missing();
      const p = rows[0];
      if (!safePublicationTemplate(p.template) || publicationTemplateHash(p.template) !== p.template_hash || !Number.isFinite(new Date(p.published_at).getTime())) throw missing();
      await this.publicAccess.assertActors(s, { enterpriseId: p.enterprise_id, workspaceId: p.workspace_id,
        publisherMemberId: p.published_by_member_id, reviewerMemberId: p.reviewer_member_id, sourceRecordId: p.source_record_id });
      return operation({ tx: s.tx, projectId: s.projectId, enterpriseId: p.enterprise_id, workspaceId: p.workspace_id,
        publicationId: p.id, campaignId: p.campaign_id, sourceRecordId: p.source_record_id, sourceOwnerMemberId: p.source_owner_member_id,
        synthetic: p.synthetic, template: Object.freeze({ heading: p.template.heading, body: p.template.body, ctaText: p.template.ctaText }),
        publishedAt: new Date(p.published_at).toISOString() });
  }

  private selection(enterpriseId: string, event: CampaignPublicationEvent, campaignId?: string) {
    return { enterpriseId, kind: "marketing-task" as const, event: `marketing-task.${event}` as const, ...(campaignId ? { campaignId } : {}) };
  }
  private parent(s: CampaignPublicationScope) { if (!s.recordId) throw unavailable(); return s.recordId; }
  private assertApproved(s: CampaignPublicationScope, a: CampaignReview, reviewId: string, campaignId: string, revision: number) {
    if (!a || !a.current || a.status !== "approved" || a.decisionRevision !== 1 || a.decision?.decision !== "approved"
      || a.id !== reviewId || a.campaignId !== campaignId || a.campaignRevision !== revision || a.enterpriseId !== s.enterpriseId
      || a.taskId !== this.parent(s) || a.synthetic !== s.synthetic || !safePublicationTemplate(a.template)
      || publicationTemplateHash(a.template) !== a.templateHash || a.decision.reviewerMemberId === a.createdByMemberId
      || a.decision.reviewerMemberId === a.submittedByMemberId) throw changed();
  }
  private async read(s: CampaignPublicationScope, id: string, campaignId: string, lock = false): Promise<Stored> {
    // The original gate already holds the real parent's write/share lock. Public callbacks share-lock p; withdrawal locks p exclusively.
    const rows = lock ? await s.tx.$queryRaw<Stored[]>`SELECT p.* FROM ai_itrade_campaign_publication p
      WHERE p.id=${id} AND p.project_id=${s.projectId} AND p.enterprise_id=${s.enterpriseId} AND p.workspace_id=${s.workspaceId}
        AND p.campaign_id=${campaignId} AND p.source_record_id=${this.parent(s)} FOR UPDATE OF p`
      : await s.tx.$queryRaw<Stored[]>`SELECT p.* FROM ai_itrade_campaign_publication p
        WHERE p.id=${id} AND p.project_id=${s.projectId} AND p.enterprise_id=${s.enterpriseId} AND p.workspace_id=${s.workspaceId}
          AND p.campaign_id=${campaignId} AND p.source_record_id=${this.parent(s)}`;
    if (rows.length !== 1) throw missing(); return rows[0];
  }
  private output(p: Stored): CampaignPublication {
    if (!safePublicationTemplate(p.template) || publicationTemplateHash(p.template) !== p.template_hash) throw unavailable();
    return { id: p.id, enterpriseId: p.enterprise_id, campaignId: p.campaign_id, campaignRevision: p.campaign_revision,
      taskId: p.source_record_id,generationId: p.generation_id,sourceTaskRevision: p.source_task_revision,resultRevision: p.result_revision,
      reviewId: p.review_id, publicationMode: p.publication_mode ?? "reviewed", publicSlug: p.public_slug, template: { heading: p.template.heading, body: p.template.body, ctaText: p.template.ctaText },
      synthetic: p.synthetic, status: p.status, revision: p.revision, publishedAt: new Date(p.published_at).toISOString(),
      withdrawnAt: p.withdrawn_at ? new Date(p.withdrawn_at).toISOString() : null };
  }
}
