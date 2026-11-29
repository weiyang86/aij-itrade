import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";
import { marketingRecordId } from "../marketing-tasks/marketing-tasks.dto";
import { ITRADE_BUSINESS_ACCESS, type CampaignReviewBusinessAccess, type CampaignReviewEvent, type CampaignReviewScope } from "./business-access.port";
import { campaignReviewInput, CampaignReviewListDto, CampaignReviewQueryDto, DecideCampaignReviewDto, SubmitCampaignReviewDto, type CampaignReview, type CampaignReviewPage } from "./campaign-review.dto";

type RawDecision = { decision: "approved" | "returned"; reason: string; reviewer_member_id: string; decided_at: Date | string; idempotency_key: string; request_hash: string };
type RawReview = {
  id: string; enterprise_id: string; campaign_id: string; campaign_revision: number; source_record_id: string; generation_id: string;
  source_task_revision: number; result_revision: number; template_hash: string; template: CampaignTemplate; synthetic: boolean;
  created_by_member_id: string; submitted_by_member_id: string; submitted_at: Date | string; idempotency_key: string; request_hash: string;
  decision: RawDecision | null; current: boolean;
};
type Current = {
  campaignId: string; revision: number; taskId: string; generationId: string; sourceTaskRevision: number; resultRevision: number;
  taskRevision: number; latestResultRevision: number; template: CampaignTemplate; createdByMemberId: string; synthetic: boolean;
};
const wide = (s: CampaignReviewScope) => s.role !== "user" && s.recordVisibility === "enterprise";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
/** Stable fixed-field JSON hash, shared with publication; no HTML/URL/template execution. */
export const campaignTemplateHash = (t: CampaignTemplate) => hash({ heading: t.heading, body: t.body, ctaText: t.ctaText });
const missing = () => new NotFoundException("Campaign review unavailable");
const unavailable = () => new ServiceUnavailableException("Campaign review unavailable");
const changed = () => new ConflictException({ code: "CAMPAIGN_REVIEW_CHANGED", message: "Campaign, source or decision changed; reload and retain your input" });
const keyConflict = () => new ConflictException({ code: "CAMPAIGN_REVIEW_IDEMPOTENCY_CONFLICT", message: "Request key or campaign version already has a different application or decision" });

/** Only campaign review business state. Original gate owns auth, tx, locks and AuditLog. */
@Injectable()
export class CampaignReviewService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: CampaignReviewBusinessAccess) {}

  submit(request: ClientRequest, input: unknown): Promise<CampaignReview> {
    const b = campaignReviewInput(SubmitCampaignReviewDto, input);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-review-submit", b.campaignId), async s => {
      const c = await this.current(s, b.campaignId);
      this.assertCurrent(c, b.expectedRevision);
      const key = hash([s.projectId, s.enterpriseId, s.memberId, b.idempotencyKey]);
      const payload = hash([s.projectId, s.enterpriseId, s.memberId, b.campaignId, b.expectedRevision, c.taskId, c.generationId,
        c.sourceTaskRevision, c.resultRevision, campaignTemplateHash(c.template)]);
      const inserted = await s.tx.$executeRaw`
        INSERT INTO ai_itrade_campaign_review (id,project_id,enterprise_id,campaign_id,campaign_revision,source_record_id,generation_id,
          source_task_revision,result_revision,template_hash,template,synthetic,created_by_member_id,submitted_by_member_id,idempotency_key,request_hash)
        VALUES (${randomUUID()},${s.projectId},${s.enterpriseId},${b.campaignId},${c.revision},${c.taskId},${c.generationId},
          ${c.sourceTaskRevision},${c.resultRevision},${campaignTemplateHash(c.template)},${JSON.stringify(c.template)}::jsonb,
          ${c.synthetic},${c.createdByMemberId},${s.memberId},${key},${payload}) ON CONFLICT DO NOTHING`;
      this.count(inserted);
      const bindings = await s.tx.$queryRaw<{ id: string; requestHash: string; campaignId: string; revision: number }[]>`
        SELECT id,request_hash AS "requestHash",campaign_id AS "campaignId",campaign_revision AS revision FROM ai_itrade_campaign_review
        WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND submitted_by_member_id=${s.memberId} AND idempotency_key=${key}`;
      if (bindings.length !== 1 || bindings[0].requestHash !== payload || bindings[0].campaignId !== b.campaignId || bindings[0].revision !== b.expectedRevision) throw keyConflict();
      return this.output(await this.read(s, bindings[0].id, b.campaignId));
    });
  }

  list(request: ClientRequest, input: unknown): Promise<CampaignReviewPage> {
    const q = campaignReviewInput(CampaignReviewListDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-review-list"), async s => {
      const [page] = await s.tx.$queryRaw<{ total: number; items: RawReview[] }[]>`
        WITH visible AS (
          SELECT a.*,to_jsonb(d) AS decision,
            (c.revision=a.campaign_revision AND c.source_record_id=a.source_record_id AND c.generation_id=a.generation_id
              AND c.source_task_revision=a.source_task_revision AND c.result_revision=a.result_revision
              AND c.synthetic=a.synthetic AND c.created_by_member_id=a.created_by_member_id
              AND t.revision=a.source_task_revision AND g.result_revision=a.result_revision
              AND g.status='succeeded' AND g.source_revision=a.source_task_revision AND v.template=a.template) AS current
          FROM ai_itrade_campaign_review a JOIN ai_itrade_campaign c ON c.id=a.campaign_id
            JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
            JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id
            JOIN ai_itrade_marketing_task t ON t.record_id=r.id JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id
            LEFT JOIN ai_itrade_campaign_review_decision d ON d.review_id=a.id
          WHERE a.project_id=${s.projectId} AND a.enterprise_id=${s.enterpriseId}
            AND c.project_id=a.project_id AND c.enterprise_id=a.enterprise_id AND c.status='draft'
            AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id AND r.kind='marketing-task' AND r.status='active'
            AND (${wide(s)}::boolean OR r.owner_member_id=${s.memberId} OR EXISTS (
              SELECT 1 FROM ai_itrade_record_assignment x WHERE x.record_id=r.id AND x.project_id=r.project_id
                AND x.enterprise_id=r.enterprise_id AND x.member_id=${s.memberId})))
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p.submitted_at DESC,p.id DESC),'[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY submitted_at DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;
      if (!page || !Array.isArray(page.items)) throw unavailable();
      return { items: page.items.map(a => this.output(a)), total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<CampaignReview> {
    marketingRecordId(id); const q = campaignReviewInput(CampaignReviewQueryDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-review-read", q.campaignId), async s => this.output(await this.read(s, id, q.campaignId)));
  }

  decide(request: ClientRequest, id: string, input: unknown): Promise<CampaignReview> {
    marketingRecordId(id); const b = campaignReviewInput(DecideCampaignReviewDto, input);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-review-decide", b.campaignId), async s => {
      const c = await this.current(s, b.campaignId);
      this.assertCurrent(c, b.expectedRevision);
      const a = await this.read(s, id, b.campaignId);
      if (!this.matches(a, c) || a.campaign_revision !== b.expectedRevision) throw changed();
      if (s.memberId === a.created_by_member_id || s.memberId === a.submitted_by_member_id) throw new ForbiddenException("Campaign creators and submitters cannot review their own application");
      const key = hash([s.projectId, s.enterpriseId, s.memberId, b.idempotencyKey]);
      const payload = hash([id, b.campaignId, b.expectedRevision, b.expectedDecisionRevision, b.decision, b.reason, s.memberId]);
      const replay = (d: RawDecision | null) => d?.idempotency_key === key && d.request_hash === payload && d.reviewer_member_id === s.memberId;
      if (a.decision) { if (replay(a.decision)) return this.output(a); throw changed(); }
      if (b.expectedDecisionRevision !== 0) throw changed();
      const inserted = await s.tx.$executeRaw`
        INSERT INTO ai_itrade_campaign_review_decision (review_id,project_id,enterprise_id,decision_revision,decision,reason,reviewer_member_id,idempotency_key,request_hash)
        VALUES (${id},${s.projectId},${s.enterpriseId},1,${b.decision},${b.reason},${s.memberId},${key},${payload}) ON CONFLICT DO NOTHING`;
      this.count(inserted);
      const saved = await this.read(s, id, b.campaignId);
      if (!replay(saved.decision)) { if (inserted === 0) throw keyConflict(); throw unavailable(); }
      return this.output(saved);
    });
  }

  /** Internal B port: call ONLY inside original BusinessAccess.run for this campaign/parent.
   * Returns an exact current approved safe snapshot, holding source/campaign locks to commit.
   * Never use an HTTP detail response or a caller-provided current flag for publication.
   */
  async requireApprovedSnapshot(s: CampaignReviewScope, id: string, campaignId: string, expectedRevision: number): Promise<CampaignReview> {
    marketingRecordId(id); marketingRecordId(campaignId);
    const c = await this.current(s, campaignId); this.assertCurrent(c, expectedRevision);
    const a = await this.read(s, id, campaignId);
    if (!this.matches(a, c) || a.campaign_revision !== expectedRevision || a.decision?.decision !== "approved") throw changed();
    return this.output(a);
  }

  private selection(enterpriseId: string, event: CampaignReviewEvent, campaignId?: string) {
    return { enterpriseId, kind: "marketing-task" as const, event: `marketing-task.${event}` as const, ...(campaignId ? { campaignId } : {}) };
  }
  private parent(s: CampaignReviewScope) { if (!s.recordId) throw unavailable(); return s.recordId; }
  private count(n: number) { if (n !== 0 && n !== 1) throw unavailable(); }
  private assertCurrent(c: Current, revision: number) {
    if (c.revision !== revision || c.taskRevision !== c.sourceTaskRevision || c.latestResultRevision !== c.resultRevision) throw changed();
  }
  private matches(a: RawReview, c: Current) {
    return a.current && a.campaign_id === c.campaignId && a.campaign_revision === c.revision && a.source_record_id === c.taskId
      && a.generation_id === c.generationId && a.source_task_revision === c.sourceTaskRevision && a.result_revision === c.resultRevision
      && a.synthetic === c.synthetic && a.created_by_member_id === c.createdByMemberId && a.template_hash === campaignTemplateHash(c.template);
  }
  private async current(s: CampaignReviewScope, campaignId: string): Promise<Current> {
    const rows = await s.tx.$queryRaw<Current[]>`
      SELECT c.id AS "campaignId",c.revision,c.source_record_id AS "taskId",c.generation_id AS "generationId",
        c.source_task_revision AS "sourceTaskRevision",c.result_revision AS "resultRevision",t.revision AS "taskRevision",
        g.result_revision AS "latestResultRevision",v.template,c.created_by_member_id AS "createdByMemberId",c.synthetic
      FROM ai_itrade_campaign c JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
        JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id JOIN ai_itrade_marketing_task t ON t.record_id=r.id
        JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id AND g.record_id=r.id
        JOIN ai_itrade_marketing_result_version rv ON rv.generation_id=g.id AND rv.revision=c.result_revision
          AND rv.ai_run_id=g.ai_run_id AND rv.prompt_version=g.prompt_version
      WHERE c.id=${campaignId} AND c.project_id=${s.projectId} AND c.enterprise_id=${s.enterpriseId} AND c.source_record_id=${this.parent(s)}
        AND c.status='draft' AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id AND r.kind='marketing-task' AND r.status='active'
        AND g.project_id=c.project_id AND g.enterprise_id=c.enterprise_id AND g.workspace_id=${s.workspaceId}
        AND g.source_revision=c.source_task_revision AND g.status='succeeded' AND rv.text=c.source_text
        AND (${wide(s)}::boolean OR r.owner_member_id=${s.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment x WHERE x.record_id=r.id AND x.project_id=r.project_id
            AND x.enterprise_id=r.enterprise_id AND x.member_id=${s.memberId})) FOR SHARE OF c,t,g`;
    if (rows.length !== 1) throw missing(); return rows[0];
  }
  private async read(s: CampaignReviewScope, id: string, campaignId: string): Promise<RawReview> {
    const rows = await s.tx.$queryRaw<RawReview[]>`
      SELECT a.*,to_jsonb(d) AS decision,
        (c.revision=a.campaign_revision AND c.source_record_id=a.source_record_id AND c.generation_id=a.generation_id
          AND c.source_task_revision=a.source_task_revision AND c.result_revision=a.result_revision
          AND c.synthetic=a.synthetic AND c.created_by_member_id=a.created_by_member_id
          AND t.revision=a.source_task_revision AND g.result_revision=a.result_revision
          AND g.status='succeeded' AND g.source_revision=a.source_task_revision AND v.template=a.template) AS current
      FROM ai_itrade_campaign_review a JOIN ai_itrade_campaign c ON c.id=a.campaign_id
        JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
        JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id
        JOIN ai_itrade_marketing_task t ON t.record_id=r.id JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id
        LEFT JOIN ai_itrade_campaign_review_decision d ON d.review_id=a.id
      WHERE a.id=${id} AND a.campaign_id=${campaignId} AND a.project_id=${s.projectId} AND a.enterprise_id=${s.enterpriseId}
        AND c.project_id=a.project_id AND c.enterprise_id=a.enterprise_id AND c.source_record_id=${this.parent(s)} AND c.status='draft'
        AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id AND r.kind='marketing-task' AND r.status='active'
        AND (${wide(s)}::boolean OR r.owner_member_id=${s.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment x WHERE x.record_id=r.id AND x.project_id=r.project_id
            AND x.enterprise_id=r.enterprise_id AND x.member_id=${s.memberId}))`;
    if (rows.length !== 1) throw missing(); return rows[0];
  }
  private output(a: RawReview): CampaignReview {
    if (campaignTemplateHash(a.template) !== a.template_hash) throw unavailable();
    const d = a.decision;
    return { id: a.id, enterpriseId: a.enterprise_id, campaignId: a.campaign_id, campaignRevision: a.campaign_revision,
      taskId: a.source_record_id, generationId: a.generation_id, sourceTaskRevision: a.source_task_revision, resultRevision: a.result_revision,
      templateHash: a.template_hash, template: a.template, synthetic: a.synthetic, createdByMemberId: a.created_by_member_id,
      submittedByMemberId: a.submitted_by_member_id, submittedAt: new Date(a.submitted_at).toISOString(), status: d?.decision ?? "pending",
      decisionRevision: d ? 1 : 0, current: a.current,
      decision: d ? { decision: d.decision, reason: d.reason, reviewerMemberId: d.reviewer_member_id, decidedAt: new Date(d.decided_at).toISOString() } : null };
  }
}
