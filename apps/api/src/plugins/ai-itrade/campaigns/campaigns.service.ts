import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { marketingRecordId, MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { ITRADE_BUSINESS_ACCESS, type CampaignBusinessAccess, type CampaignScope, type CampaignEvent } from "./business-access.port";
import { campaignInput, CampaignListDto, CreateCampaignDto, EnsureGenerationCampaignDto, UpdateCampaignDto, type Campaign, type CampaignDetail, type CampaignPage, type CampaignTemplate, type CampaignVersion, type CampaignVersionPage } from "./campaigns.dto";

type Stored = Omit<Campaign, "createdAt" | "updatedAt"> & { createdAt: Date | string; updatedAt: Date | string; template: CampaignTemplate; sourceText: string; requestHash: string };
type Source = { text: string; sourceTaskRevision: number };
const wide = (s: CampaignScope) => s.role !== "user" && s.recordVisibility === "enterprise";
const unavailable = () => new ServiceUnavailableException("Campaign drafts unavailable");
const missing = () => new NotFoundException("Campaign draft unavailable");
const conflict = () => new ConflictException({ code: "CAMPAIGN_CHANGED", message: "Draft changed; reload the server version and retain your input" });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const normalized = (t: CampaignTemplate): CampaignTemplate => ({ heading: t.heading, body: t.body, ctaText: t.ctaText });
const one = (n: number) => { if (n !== 1) throw unavailable(); };

/** Draft-only child records. The shared gate owns identity, parent ACL, transaction and AuditLog. */
@Injectable()
export class CampaignsService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: CampaignBusinessAccess) {}

  ensureForGeneration(request: ClientRequest,input: unknown): Promise<CampaignDetail> {
    const body = campaignInput(EnsureGenerationCampaignDto,input);
    return this.access.run(request,"operate",this.selection(body.enterpriseId,"campaign-ensure",{ recordId: body.taskId }),
      scope => this.ensureForGenerationInTransaction(scope,body));
  }

  async ensureForGenerationInTransaction(scope: CampaignScope, input: { taskId: string; generationId: string; resultRevision: number }): Promise<CampaignDetail> {
    if (scope.recordId !== input.taskId) throw missing();
    const source = await this.source(scope, input.taskId, input.generationId, input.resultRevision);
    await scope.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${hash([scope.projectId, scope.enterpriseId, input.generationId])},0))`;
    const existing = await scope.tx.$queryRaw<{ id: string }[]>`SELECT id FROM ai_itrade_campaign
      WHERE project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND source_record_id=${input.taskId}
        AND generation_id=${input.generationId} AND result_revision=${input.resultRevision} ORDER BY created_at,id LIMIT 1`;
    if (existing.length) return this.read(scope, existing[0].id, input.taskId);
    const template = { heading: source.text.split(/\r?\n/).find(line => line.trim())!.trim().slice(0, 160), body: source.text, ctaText: "联系我们" };
    const campaignId = randomUUID();
    one(await scope.tx.$executeRaw`INSERT INTO ai_itrade_campaign
      (id,project_id,enterprise_id,source_record_id,generation_id,result_revision,source_task_revision,source_text,
        created_by_member_id,synthetic,status,revision,idempotency_key,request_hash,created_at,updated_at)
      VALUES (${campaignId},${scope.projectId},${scope.enterpriseId},${input.taskId},${input.generationId},${input.resultRevision},
        ${source.sourceTaskRevision},${source.text},${scope.memberId},${scope.synthetic},'draft',1,
        ${hash(["generation-activity",scope.projectId,scope.enterpriseId,input.generationId,input.resultRevision])},
        ${hash([input.taskId,input.generationId,input.resultRevision,source.text])},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`);
    await this.append(scope, campaignId, 1, template);
    await scope.tx.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.activity-ensure", status: "success",
      userId: scope.memberId, workspaceId: scope.workspaceId, resourceType: "campaign", resourceId: campaignId,
      requestSummary: { projectId: scope.projectId, enterpriseId: scope.enterpriseId, taskId: input.taskId, generationId: input.generationId },
      afterData: { revision: 1, resultRevision: input.resultRevision } } });
    return this.read(scope, campaignId, input.taskId);
  }

  create(request: ClientRequest, input: unknown): Promise<CampaignDetail> {
    const b = campaignInput(CreateCampaignDto, input), template = normalized(b.template);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-create", { recordId: b.taskId }), async s => {
      const source = await this.source(s, b.taskId, b.generationId, b.resultRevision);
      const key = hash([s.projectId, s.enterpriseId, s.memberId, b.idempotencyKey]);
      const payload = hash([s.projectId, s.enterpriseId, s.memberId, b.taskId, b.generationId, b.resultRevision, template]);
      const id = randomUUID();
      const inserted = await s.tx.$executeRaw`
        INSERT INTO ai_itrade_campaign (id, project_id, enterprise_id, source_record_id, generation_id, result_revision,
          source_task_revision, source_text, created_by_member_id, synthetic, status, revision, idempotency_key, request_hash, created_at, updated_at)
        VALUES (${id}, ${s.projectId}, ${s.enterpriseId}, ${b.taskId}, ${b.generationId}, ${b.resultRevision},
          ${source.sourceTaskRevision}, ${source.text}, ${s.memberId}, ${s.synthetic}, 'draft', 1, ${key}, ${payload}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT (project_id, enterprise_id, created_by_member_id, idempotency_key) DO NOTHING`;
      if (inserted !== 0 && inserted !== 1) throw unavailable();
      if (inserted === 1) await this.append(s, id, 1, template);
      const rows = await s.tx.$queryRaw<{ id: string; requestHash: string; taskId: string }[]>`
        SELECT id, request_hash AS "requestHash", source_record_id AS "taskId" FROM ai_itrade_campaign
        WHERE project_id = ${s.projectId} AND enterprise_id = ${s.enterpriseId}
          AND created_by_member_id = ${s.memberId} AND idempotency_key = ${key}`;
      if (rows.length !== 1) throw unavailable();
      if (rows[0].requestHash !== payload || rows[0].taskId !== b.taskId) {
        throw new ConflictException({ code: "CAMPAIGN_IDEMPOTENCY_CONFLICT", message: "This request key is already bound to different input" });
      }
      return this.read(s, rows[0].id, b.taskId);
    });
  }

  list(request: ClientRequest, input: unknown): Promise<CampaignPage> {
    const q = campaignInput(CampaignListDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-list"), async s => {
      const [page] = await s.tx.$queryRaw<{ total: number; items: Stored[] }[]>`
        WITH visible AS (
          SELECT c.id, c.enterprise_id AS "enterpriseId", c.source_record_id AS "taskId", c.generation_id AS "generationId",
            c.result_revision AS "resultRevision", c.source_task_revision AS "sourceTaskRevision", c.revision, c.status,
            v.template->>'heading' AS heading, c.synthetic, c.created_by_member_id AS "createdByMemberId", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
          FROM ai_itrade_campaign c JOIN ai_itrade_scoped_record r ON r.id = c.source_record_id
            JOIN ai_itrade_campaign_version v ON v.campaign_id = c.id AND v.revision = c.revision
          WHERE c.project_id = ${s.projectId} AND c.enterprise_id = ${s.enterpriseId} AND c.status = 'draft'
            AND r.project_id = c.project_id AND r.enterprise_id = c.enterprise_id AND r.kind = 'marketing-task' AND r.status = 'active'
            AND (${wide(s)}::boolean OR r.owner_member_id = ${s.memberId} OR EXISTS (
              SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
                AND a.enterprise_id = r.enterprise_id AND a.member_id = ${s.memberId})))
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id DESC), '[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY "createdAt" DESC, id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;
      if (!page) throw unavailable();
      return { ...page, items: page.items.map(row => this.summary(row)), page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<CampaignDetail> {
    marketingRecordId(id); const q = campaignInput(MarketingEnterpriseQueryDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-read", { campaignId: id }), s => this.read(s, id, this.parent(s)));
  }

  update(request: ClientRequest, id: string, input: unknown): Promise<CampaignDetail> {
    marketingRecordId(id); const b = campaignInput(UpdateCampaignDto, input);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, "campaign-update", { campaignId: id }), async s => {
      const parent = this.parent(s), current = await this.read(s, id, parent);
      if (current.campaign.revision !== b.expectedRevision) throw conflict();
      const changed = await s.tx.$executeRaw`
        UPDATE ai_itrade_campaign SET revision = revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND project_id = ${s.projectId} AND enterprise_id = ${s.enterpriseId}
          AND source_record_id = ${parent} AND status = 'draft' AND revision = ${b.expectedRevision}`;
      if (changed === 0) throw conflict(); one(changed);
      await this.append(s, id, b.expectedRevision + 1, normalized(b.template));
      return this.read(s, id, parent);
    });
  }

  versions(request: ClientRequest, id: string, input: unknown): Promise<CampaignVersionPage> {
    marketingRecordId(id); const q = campaignInput(CampaignListDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "campaign-versions", { campaignId: id }), async s => {
      const current = await this.read(s, id, this.parent(s));
      const rows = await s.tx.$queryRaw<(Omit<CampaignVersion, "createdAt"> & { createdAt: Date | string })[]>`
        SELECT v.revision, v.template, v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt"
        FROM ai_itrade_campaign_version v JOIN ai_itrade_campaign c ON c.id = v.campaign_id
        WHERE c.id = ${id} AND c.project_id = ${s.projectId} AND c.enterprise_id = ${s.enterpriseId}
          AND c.source_record_id = ${this.parent(s)} AND c.status = 'draft'
        ORDER BY v.revision DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
      return { campaignId: id, items: rows.map(row => ({ ...row, createdAt: new Date(row.createdAt).toISOString() })),
        total: current.campaign.revision, page: q.page, pageSize: q.pageSize };
    });
  }

  private selection(enterpriseId: string, event: CampaignEvent, ids: { recordId?: string; campaignId?: string } = {}) {
    return { enterpriseId, kind: "marketing-task" as const, event: `marketing-task.${event}` as const, ...ids };
  }
  private parent(s: CampaignScope) { if (!s.recordId) throw unavailable(); return s.recordId; }
  private async source(s: CampaignScope, taskId: string, generationId: string, revision: number): Promise<Source> {
    const rows = await s.tx.$queryRaw<Source[]>`
      SELECT v.text, g.source_revision AS "sourceTaskRevision" FROM ai_itrade_marketing_generation g
        JOIN ai_itrade_marketing_result_version v ON v.generation_id = g.id AND v.revision = ${revision}
          AND v.ai_run_id = g.ai_run_id AND v.prompt_version = g.prompt_version
        JOIN ai_itrade_marketing_task_version tv ON tv.record_id = g.record_id AND tv.revision = g.source_revision
        JOIN ai_itrade_scoped_record r ON r.id = g.record_id
      WHERE g.id = ${generationId} AND g.record_id = ${taskId} AND g.project_id = ${s.projectId}
        AND g.enterprise_id = ${s.enterpriseId} AND g.workspace_id = ${s.workspaceId} AND g.status = 'succeeded'
        AND g.ai_run_id IS NOT NULL AND g.result_revision >= v.revision
        AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id AND r.kind = 'marketing-task' AND r.status = 'active'
        AND (${wide(s)}::boolean OR r.owner_member_id = ${s.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
            AND a.enterprise_id = r.enterprise_id AND a.member_id = ${s.memberId}))`;
    if (rows.length !== 1) throw missing();
    if (!rows[0].text?.trim() || rows[0].text.length > 20000) throw unavailable();
    return rows[0];
  }
  private async read(s: CampaignScope, id: string, taskId: string): Promise<CampaignDetail> {
    const rows = await s.tx.$queryRaw<Stored[]>`
      SELECT c.id, c.enterprise_id AS "enterpriseId", c.source_record_id AS "taskId", c.generation_id AS "generationId",
        c.result_revision AS "resultRevision", c.source_task_revision AS "sourceTaskRevision", c.revision, c.status,
        v.template, v.template->>'heading' AS heading, c.source_text AS "sourceText", c.synthetic,
        c.created_by_member_id AS "createdByMemberId", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
      FROM ai_itrade_campaign c JOIN ai_itrade_scoped_record r ON r.id = c.source_record_id
        JOIN ai_itrade_campaign_version v ON v.campaign_id = c.id AND v.revision = c.revision
      WHERE c.id = ${id} AND c.source_record_id = ${taskId} AND c.project_id = ${s.projectId} AND c.enterprise_id = ${s.enterpriseId}
        AND c.status = 'draft' AND r.project_id = c.project_id AND r.enterprise_id = c.enterprise_id
        AND r.kind = 'marketing-task' AND r.status = 'active'
        AND (${wide(s)}::boolean OR r.owner_member_id = ${s.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
            AND a.enterprise_id = r.enterprise_id AND a.member_id = ${s.memberId}))`;
    if (rows.length !== 1) throw missing();
    return { campaign: this.summary(rows[0]), template: rows[0].template, sourceText: rows[0].sourceText };
  }
  private summary(r: Stored): Campaign {
    return { id: r.id, enterpriseId: r.enterpriseId, taskId: r.taskId, generationId: r.generationId, resultRevision: r.resultRevision,
      sourceTaskRevision: r.sourceTaskRevision, revision: r.revision, status: r.status, heading: r.heading, synthetic: r.synthetic,
      createdByMemberId: r.createdByMemberId, createdAt: new Date(r.createdAt).toISOString(), updatedAt: new Date(r.updatedAt).toISOString() };
  }
  private async append(s: CampaignScope, id: string, revision: number, template: CampaignTemplate) {
    one(await s.tx.$executeRaw`INSERT INTO ai_itrade_campaign_version (campaign_id, revision, template, actor_member_id, created_at)
      VALUES (${id}, ${revision}, ${JSON.stringify(template)}::jsonb, ${s.memberId}, CURRENT_TIMESTAMP)`);
  }
}
