import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { MarketingEnterpriseQueryDto, marketingRecordId } from "../marketing-tasks/marketing-tasks.dto";
import { ITRADE_BUSINESS_ACCESS, ITRADE_LEAD_RATE_LIMIT, ITRADE_PUBLISHED_CAMPAIGN, type LeadBusinessAccess, type LeadRateLimitPort, type LeadScope, type PublicLeadRequest, type PublishedCampaignPort } from "./leads.ports";
import { CreateManualLeadDto, LeadActivityQueryDto, LeadListDto, SubmitLeadDto, UpdateLeadDto, leadInput, normalizeLeadEmailV1, type Lead, type LeadChange, type LeadDetail, type LeadExport, type LeadPage, type LeadStatus } from "./leads.dto";
import { leadCsv } from "./leads-csv";

type StoredLead = { id: string; enterprise_id: string; publication_id: string | null; campaign_id: string; source_record_id: string;
  source?: "manual" | "landing-form"; recorded_by_member_id?: string | null; recorded_by_name?: string | null; request_hash?: string;
  contact_name: string; email: string; company: string; phone: string; message: string; consent: true | null;
  consent_at: Date | string | null; status: LeadStatus; note: string; revision: number; synthetic: boolean; created_at: Date | string; updated_at: Date | string };
const unavailable = () => new ServiceUnavailableException("Leads unavailable");
const conflict = () => new ConflictException({ code: "LEAD_CHANGED", message: "Lead changed; reload the server revision and retain your input" });
const cid = (request: PublicLeadRequest) => typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId) ? request.correlationId : null;
const one = (count: number) => { if (count !== 1) throw unavailable(); };
const date = (value: Date | string) => new Date(value).toISOString();
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

@Injectable()
export class LeadsService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: LeadBusinessAccess,
    @Inject(ITRADE_PUBLISHED_CAMPAIGN) private readonly published: PublishedCampaignPort,
    @Inject(ITRADE_LEAD_RATE_LIMIT) private readonly limiter: LeadRateLimitPort) {}

  createManual(request: ClientRequest, input: unknown): Promise<LeadDetail> {
    const body = leadInput(CreateManualLeadDto, input);
    return this.access.run(request, "operate", { enterpriseId: body.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-create", campaignId: body.campaignId }, async scope => {
      const parent = this.parent(scope);
      const campaigns = await scope.tx.$queryRaw<{ id: string }[]>`SELECT c.id FROM ai_itrade_campaign c
        JOIN ai_itrade_enterprise e ON e.id=c.enterprise_id AND e.project_id=c.project_id
        WHERE c.id=${body.campaignId} AND c.project_id=${scope.projectId} AND c.enterprise_id=${scope.enterpriseId}
          AND c.source_record_id=${parent} AND c.status='draft' AND c.synthetic=${scope.synthetic}
          AND e.workspace_id=${scope.workspaceId} AND e.status='active' FOR SHARE OF c,e`;
      if (campaigns.length !== 1) throw new NotFoundException("Activity unavailable");
      const requestKey = hash([scope.projectId,scope.enterpriseId,scope.memberId,body.idempotencyKey]);
      const payload = hash([body.campaignId,body.contactName,body.email,body.company ?? "",body.phone ?? "",body.message ?? ""]);
      const inserted = await scope.tx.$executeRaw`INSERT INTO ai_itrade_lead
        (id,project_id,enterprise_id,workspace_id,publication_id,campaign_id,source_record_id,normalization_version,normalized_email,
          contact_name,email,company,phone,message,consent,consent_at,source,recorded_by_member_id,idempotency_key,request_hash,synthetic,correlation_id)
        VALUES (${randomUUID()},${scope.projectId},${scope.enterpriseId},${scope.workspaceId},NULL,${body.campaignId},${parent},1,${normalizeLeadEmailV1(body.email)},
          ${body.contactName},${body.email},${body.company ?? ""},${body.phone ?? ""},${body.message ?? ""},NULL,NULL,'manual',${scope.memberId},
          ${requestKey},${payload},${scope.synthetic},${cid(request)}) ON CONFLICT DO NOTHING`;
      if (inserted !== 0 && inserted !== 1) throw unavailable();
      const saved = await scope.tx.$queryRaw<StoredLead[]>`SELECT * FROM ai_itrade_lead WHERE project_id=${scope.projectId}
        AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId} AND recorded_by_member_id=${scope.memberId} AND idempotency_key=${requestKey}`;
      if (saved.length !== 1 || saved[0].request_hash !== payload || saved[0].campaign_id !== body.campaignId || saved[0].source !== "manual") {
        throw new ConflictException({ code: "LEAD_IDEMPOTENCY_CONFLICT", message: "Request key is bound to different input" });
      }
      if (inserted) await scope.tx.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.lead-manual-record", status: "success",
        userId: scope.memberId, workspaceId: scope.workspaceId, resourceType: "marketing-task-lead", resourceId: saved[0].id,
        requestSummary: { projectId: scope.projectId, enterpriseId: scope.enterpriseId, campaignId: body.campaignId, correlationId: cid(request) },
        afterData: { source: "manual", recordedByMemberId: scope.memberId, revision: 1 } } });
      return this.read(scope, saved[0].id);
    });
  }

  async submit(request: PublicLeadRequest, slug: string, input: unknown): Promise<{ received: true }> {
    await this.limiter.assertAllowed(request);
    const b = leadInput(SubmitLeadDto, input);
    return this.published.withPublished(request, slug, async s => {
      // First payload wins, even when a duplicate has different contacts/message/consent timestamp.
      // Never return id/contact/existence or update an existing follow-up from a public request.
      const inserted = await s.tx.$executeRaw`INSERT INTO ai_itrade_lead
        (id,project_id,enterprise_id,workspace_id,publication_id,campaign_id,source_record_id,normalization_version,normalized_email,
          contact_name,email,company,phone,message,consent,source,synthetic,correlation_id)
        VALUES (${randomUUID()},${s.projectId},${s.enterpriseId},${s.workspaceId},${s.publicationId},${s.campaignId},${s.sourceRecordId},1,${normalizeLeadEmailV1(b.email)},
          ${b.contactName},${b.email},${b.company ?? ""},${b.phone ?? ""},${b.message ?? ""},true,'landing-form',${s.synthetic},${cid(request)})
        ON CONFLICT (project_id,publication_id,normalized_email) DO NOTHING`;
      if (inserted !== 0 && inserted !== 1) throw unavailable();
      await s.tx.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.lead-submit", status: "success",
        workspaceId: s.workspaceId, method: "POST", path: "/api/public/plugins/ai-itrade/campaigns/:slug/leads",
        resourceType: "campaign-publication", resourceId: s.publicationId,
        requestSummary: { projectId: s.projectId, enterpriseId: s.enterpriseId, correlationId: cid(request) }, afterData: { received: true } } });
      return { received: true };
    });
  }

  list(request: ClientRequest, input: unknown): Promise<LeadPage> {
    const q = leadInput(LeadListDto, input);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-list", ...(q.campaignId ? { campaignId: q.campaignId } : {}) }, async s => {
      const [page] = await s.tx.$queryRaw<{ total: number; items: StoredLead[] }[]>(Prisma.sql`
        WITH visible AS (${this.visible(s, q.status, q.campaignId)})
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p.created_at DESC,p.id DESC),'[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY created_at DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`);
      if (!page) throw unavailable();
      return { items: page.items.map(row => this.output(row)), total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<LeadDetail> {
    marketingRecordId(id); const q = leadInput(MarketingEnterpriseQueryDto, input);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-read", leadId: id }, s => this.read(s, id));
  }

  /** Same lead visibility and audit as the list, with equality applied before the result cap. */
  findByContactName(request: ClientRequest, enterpriseId: string, name: string) {
    const scope = leadInput(MarketingEnterpriseQueryDto, { enterpriseId });
    return this.access.run(request, "view", { enterpriseId: scope.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-list" }, async s => {
      const rows = await s.tx.$queryRaw<Array<Pick<StoredLead, "id" | "contact_name" | "campaign_id" | "source" | "updated_at" | "revision" | "synthetic"> & { total: number }>>(Prisma.sql`
        SELECT id, contact_name, campaign_id, source, updated_at, revision, synthetic, count(*) OVER ()::int AS total
        FROM (${this.visible(s)}) AS visible
        WHERE lower(normalize(btrim(contact_name), NFKC)) = lower(${name.normalize("NFKC").trim()})
        ORDER BY created_at DESC, id DESC LIMIT 12`);
      return { total: rows[0]?.total ?? 0, items: rows.map(row => ({ id: row.id, contactName: row.contact_name, campaignId: row.campaign_id,
        source: row.source ?? "landing-form", savedAt: date(row.updated_at), revision: row.revision, synthetic: row.synthetic })) };
    });
  }

  update(request: ClientRequest, id: string, input: unknown): Promise<LeadDetail> {
    marketingRecordId(id); const b = leadInput(UpdateLeadDto, input);
    return this.access.run(request, "operate", { enterpriseId: b.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-update", leadId: id }, async s => {
      const current = await this.read(s, id);
      if (current.lead.revision !== b.expectedRevision) throw conflict();
      const count = await s.tx.$executeRaw`UPDATE ai_itrade_lead SET status=${b.status},note=${b.note},revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=${id} AND project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND workspace_id=${s.workspaceId}
          AND source_record_id=${this.parent(s)} AND revision=${b.expectedRevision}`;
      if (count === 0) throw conflict(); one(count);
      one(await s.tx.$executeRaw`INSERT INTO ai_itrade_lead_change (id,project_id,enterprise_id,lead_id,revision,status,note,actor_member_id)
        VALUES (${randomUUID()},${s.projectId},${s.enterpriseId},${id},${b.expectedRevision + 1},${b.status},${b.note},${s.memberId})`);
      await s.tx.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.lead-follow-up", status: "success",
        userId: s.memberId, workspaceId: s.workspaceId, method: "PATCH", path: "/api/client/plugins/ai-itrade/leads/:id",
        resourceType: "marketing-task-lead", resourceId: id,
        requestSummary: { projectId: s.projectId, enterpriseId: s.enterpriseId, correlationId: cid(request) },
        beforeData: { revision: b.expectedRevision, status: current.lead.status }, afterData: { revision: b.expectedRevision + 1, status: b.status } } });
      return this.read(s, id);
    });
  }

  export(request: ClientRequest, input: unknown): Promise<LeadExport> {
    const q = leadInput(LeadActivityQueryDto, input);
    return this.access.run(request, "export", { enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.lead-export", ...(q.campaignId ? { campaignId: q.campaignId } : {}) }, async s => {
      // Bounded, complete export. Never silently truncate or return file headers before authorization/audit commit.
      const rows = await s.tx.$queryRaw<StoredLead[]>(Prisma.sql`${this.visible(s, undefined, q.campaignId)} ORDER BY l.created_at DESC,l.id DESC LIMIT 2001`);
      if (rows.length > 2000) throw new BadRequestException("Lead export exceeds 2000 rows");
      const items = rows.map(row => this.output(row));
      const csv = leadCsv([["线索编号", "活动发布编号", "联系人", "邮箱", "公司", "电话", "留言", "跟进状态", "跟进备注", "版本", "授权时间", "创建时间", "更新时间", "合成数据", "来源", "录入人"],
        ...items.map(lead => [lead.id, lead.publicationId ?? "", lead.contactName, lead.email, lead.company, lead.phone, lead.message, lead.status, lead.note, lead.revision,
          lead.consentAt ?? "", lead.createdAt, lead.updatedAt, lead.synthetic ? "是" : "否", lead.source, lead.recordedByName ?? lead.recordedByMemberId ?? ""])]);
      return { filename: `leads-${s.enterpriseId}.csv`, contentType: "text/csv;charset=utf-8", csv, total: rows.length, enterpriseId: s.enterpriseId };
    });
  }

  private parent(s: LeadScope) { if (!s.recordId) throw unavailable(); return s.recordId; }
  /** Original CURRENT record ownership/assignment, never stored submission-time owner or browser parent. Withdrawn links are deliberately included. */
  private visible(s: LeadScope, status?: LeadStatus, campaignId?: string) {
    return Prisma.sql`SELECT l.*,recorder.nickname AS recorded_by_name FROM ai_itrade_lead l
      JOIN ai_itrade_campaign c ON c.id=l.campaign_id AND c.project_id=l.project_id AND c.enterprise_id=l.enterprise_id
        AND c.source_record_id=l.source_record_id AND c.status='draft'
      LEFT JOIN member_user recorder ON recorder.id=l.recorded_by_member_id
      LEFT JOIN ai_itrade_campaign_publication p ON p.id=l.publication_id
      AND p.project_id=l.project_id AND p.enterprise_id=l.enterprise_id AND p.workspace_id=l.workspace_id
      AND p.campaign_id=l.campaign_id AND p.source_record_id=l.source_record_id
      JOIN ai_itrade_scoped_record r ON r.id=l.source_record_id AND r.project_id=l.project_id AND r.enterprise_id=l.enterprise_id
      WHERE l.project_id=${s.projectId} AND l.enterprise_id=${s.enterpriseId} AND l.workspace_id=${s.workspaceId}
        AND r.kind='marketing-task' AND r.status='active' AND (${status ?? null}::text IS NULL OR l.status=${status ?? null})
        AND (${campaignId ?? null}::text IS NULL OR l.campaign_id=${campaignId ?? null})
        AND ((l.source='manual' AND l.publication_id IS NULL) OR (l.source='landing-form' AND p.id IS NOT NULL))
        AND (${s.role !== "user" && s.recordVisibility === "enterprise"}::boolean OR r.owner_member_id=${s.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id=r.id AND a.project_id=r.project_id
            AND a.enterprise_id=r.enterprise_id AND a.member_id=${s.memberId}))`;
  }
  private async read(s: LeadScope, id: string): Promise<LeadDetail> {
    const parent = this.parent(s);
    const rows = await s.tx.$queryRaw<StoredLead[]>(Prisma.sql`${this.visible(s)} AND l.id=${id} AND l.source_record_id=${parent}`);
    if (rows.length !== 1) throw new NotFoundException("Lead unavailable");
    const changes = await s.tx.$queryRaw<(Omit<LeadChange, "createdAt"> & { createdAt: Date | string })[]>`
      SELECT revision,status,note,actor_member_id AS "actorMemberId",created_at AS "createdAt" FROM ai_itrade_lead_change
      WHERE project_id=${s.projectId} AND enterprise_id=${s.enterpriseId} AND lead_id=${id} ORDER BY revision DESC LIMIT 100`;
    return { lead: this.output(rows[0]), changes: changes.map(c => ({ ...c, createdAt: date(c.createdAt) })) };
  }
  private output(l: StoredLead): Lead {
    return { id: l.id, enterpriseId: l.enterprise_id, publicationId: l.publication_id, campaignId: l.campaign_id, sourceRecordId: l.source_record_id,
      source: l.source ?? "landing-form", recordedByMemberId: l.recorded_by_member_id ?? null, recordedByName: l.recorded_by_name ?? null,
      contactName: l.contact_name, email: l.email, company: l.company, phone: l.phone, message: l.message, consent: l.consent,
      consentAt: l.consent_at ? date(l.consent_at) : null, status: l.status, note: l.note, revision: l.revision, synthetic: l.synthetic,
      createdAt: date(l.created_at), updatedAt: date(l.updated_at) };
  }
}
