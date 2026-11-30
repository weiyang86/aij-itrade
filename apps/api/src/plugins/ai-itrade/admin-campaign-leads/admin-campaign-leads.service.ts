import { HttpException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { ITRADE_ADMIN_BUSINESS_ACCESS, ITRADE_ADMIN_PUBLICATION_VALIDITY, PUBLICATION_VALIDITY_REASONS,
  type AdminBusinessAccess, type AdminBusinessScope, type AdminPublicationValidity } from "./access.port";
import { CAMPAIGN_LEADS_PERMISSION, type AuditMetadata, type CampaignDetail, type CampaignSummary, type CurrentValidity,
  type EnterpriseDirectory, type LeadDetail, type LeadSummary, type LedgerKind, type Page } from "./contracts";
import { auditKind, campaignQuery, directoryKind, enterpriseQuery, leadQuery, pageQuery, recordId, type PageQuery } from "./dto";
import { auditRows, campaignRows, existence, leadRows, paged } from "./queries";
import { auditMetadata, campaignDetail, campaignSummary, leadSummary, unavailable, UNKNOWN_VALIDITY,
  type AuditRow, type CampaignDetailRow, type CampaignRow, type LeadRow } from "./serializers";

/** Business-only read projection. SysUser/session/explicit grants/permissions/audit/tx remain original owners. */
@Injectable()
export class AdminCampaignLeadsService {
  constructor(@Inject(ITRADE_ADMIN_BUSINESS_ACCESS) private readonly access: AdminBusinessAccess,
    @Optional() @Inject(ITRADE_ADMIN_PUBLICATION_VALIDITY) private readonly publicationValidity?: AdminPublicationValidity) {}

  directory(request: AdminRequest, input: unknown): Promise<EnterpriseDirectory> {
    const kind = directoryKind(input);
    return this.safe(() => this.access.directory(request, CAMPAIGN_LEADS_PERMISSION[kind]));
  }
  campaigns(request: AdminRequest, input: unknown): Promise<Page<CampaignSummary>> {
    const q = campaignQuery(input);
    return this.run(request, "campaign", q.enterpriseId, "list", undefined, async s => {
      const result = await this.page<CampaignRow>(s, campaignRows(s, q), q);
      const items: CampaignSummary[] = [];
      for (const row of result.items) {
        this.enterprise(s, row); items.push(campaignSummary(row, await this.validity(s, row)));
      }
      return { ...result, items };
    });
  }
  campaign(request: AdminRequest, id: string, input: unknown): Promise<CampaignDetail> {
    recordId(id); const q = enterpriseQuery(input);
    return this.run(request, "campaign", q.enterpriseId, "detail", id, async s => {
      const rows = await s.tx.$queryRaw<CampaignDetailRow[]>(Prisma.sql`${campaignRows(s, {}, true)} AND c.id=${id}`);
      if (rows.length !== 1) throw new NotFoundException();
      const row = rows[0]; this.enterprise(s, row); if (row.id !== id) throw unavailable();
      return campaignDetail(row, await this.validity(s, row));
    });
  }
  leads(request: AdminRequest, input: unknown): Promise<Page<LeadSummary>> {
    const q = leadQuery(input);
    return this.run(request, "lead", q.enterpriseId, "list", undefined, async s => {
      const result = await this.page<LeadRow>(s, leadRows(s, q), q);
      return { ...result, items: result.items.map(row => { this.enterprise(s, row); return leadSummary(row); }) };
    });
  }
  lead(request: AdminRequest, id: string, input: unknown): Promise<LeadDetail> {
    recordId(id); const q = enterpriseQuery(input);
    return this.run(request, "lead", q.enterpriseId, "detail", id, async s => {
      const rows = await s.tx.$queryRaw<LeadRow[]>(Prisma.sql`${leadRows(s)} AND l.id=${id}`);
      if (rows.length !== 1) throw new NotFoundException();
      const row = rows[0]; this.enterprise(s, row); if (row.id !== id) throw unavailable();
      return { lead: leadSummary(row) };
    });
  }
  audit(request: AdminRequest, inputKind: string, id: string, input: unknown): Promise<Page<AuditMetadata>> {
    const kind = auditKind(inputKind); recordId(id); const q = pageQuery(input);
    return this.run(request, kind, q.enterpriseId, "audit-read", id, async s => {
      const rows = await s.tx.$queryRaw<{ marketingTaskId: string }[]>(existence(s, kind, id));
      if (rows.length !== 1) throw new NotFoundException();
      const parent = recordId(rows[0].marketingTaskId);
      const result = await this.page<AuditRow>(s, auditRows(s, kind, id, parent), q);
      return { ...result, items: result.items.map(auditMetadata) };
    });
  }
  private run<T>(request: AdminRequest, kind: LedgerKind, enterpriseId: string, action: string, id: string | undefined,
    operation: (scope: AdminBusinessScope) => Promise<T>): Promise<T> {
    return this.safe(() => this.access.run(request, { enterpriseId, permission: CAMPAIGN_LEADS_PERMISSION[kind], action,
      ...(id === undefined ? {} : { recordId: id }) }, operation));
  }
  private async safe<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error: unknown) {
      if (error instanceof HttpException && [400, 401, 403, 404, 409].includes(error.getStatus())) throw error;
      throw unavailable();
    }
  }
  private enterprise(s: AdminBusinessScope, row: { enterpriseId: string }) { if (row.enterpriseId !== s.enterpriseId) throw unavailable(); }
  private async validity(s: AdminBusinessScope, row: CampaignRow): Promise<CurrentValidity> {
    if (!row.publication || !this.publicationValidity) return { ...UNKNOWN_VALIDITY };
    // At most one original-owner call per visible page item. No parent lock is taken by this module.
    const value = await this.publicationValidity.current(s, { campaignId: recordId(row.id), publicationId: recordId(row.publication.id) });
    if (!value || !["valid", "invalid"].includes(value.currentValidity) || !PUBLICATION_VALIDITY_REASONS.includes(value.reason)
      || (value.currentValidity === "valid" && (value.reason !== "current" || row.publication.historicalState !== "published"))) throw unavailable();
    return { currentValidity: value.currentValidity, reason: value.reason };
  }
  private async page<T>(s: AdminBusinessScope, rows: Prisma.Sql, q: PageQuery): Promise<Page<T>> {
    const pages = await s.tx.$queryRaw<{ total: number; items: T[] }[]>(paged(rows, q));
    const result = pages[0];
    if (pages.length !== 1 || !result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.items)
      || result.items.length !== Math.min(q.pageSize, Math.max(0, result.total - (q.page - 1) * q.pageSize))) throw unavailable();
    return { items: result.items, total: result.total, page: q.page, pageSize: q.pageSize };
  }
}
