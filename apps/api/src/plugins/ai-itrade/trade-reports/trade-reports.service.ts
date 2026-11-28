import { randomUUID } from "node:crypto";
import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccess, BusinessScope, TradeDraft, TradeStep } from "../trade-documents/types";
import { parseDraft } from "../trade-documents/dto";
import { enterpriseSelection, identifier, parseCreateReport, parseReportQuery } from "./dto";
import { REPORT_FORMAT_VERSION, REPORT_TITLE, type TradeReportDto, type TradeReportSnapshot, type TradeReportSummary } from "./types";

type Source = { recordId: string; enterpriseId: string; enterpriseName: string; synthetic: boolean;
  sourceMode: "text" | "file"; draft: TradeDraft; step: TradeStep; revision: number; actorMemberId: string; createdAt: Date };
type ReportRow = { id: string; recordId: string; sourceRevision: number; snapshot: TradeReportSnapshot; createdBy: string; createdAt: Date };
const projection = Prisma.sql`p.id, p.record_id AS "recordId", p.source_revision AS "sourceRevision", p.snapshot,
  p.created_by AS "createdBy", p.created_at AS "createdAt"`;
/** B6 SQL visibility defense, in addition to the original gate's live authorization. */
function visibility(scope: BusinessScope) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id = ${scope.memberId}
      OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.project_id = r.project_id
        AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;
}
function summary(row: ReportRow, scope: BusinessScope): TradeReportSummary {
  return { id: row.id, recordId: row.recordId, enterpriseId: scope.enterpriseId, sourceRevision: row.sourceRevision,
    format: "json", formatVersion: REPORT_FORMAT_VERSION, title: REPORT_TITLE, synthetic: row.snapshot.enterprise.synthetic,
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString() };
}
/** Fixed nested projection: stored JSON never becomes an arbitrary response/body spread. */
function detail(row: ReportRow, scope: BusinessScope): TradeReportDto {
  const s = row.snapshot;
  return { ...summary(row, scope), snapshot: {
    title: REPORT_TITLE, format: "json", formatVersion: REPORT_FORMAT_VERSION,
    enterprise: { id: s.enterprise.id, name: s.enterprise.name, synthetic: s.enterprise.synthetic },
    source: { recordId: row.recordId, sourceRevision: row.sourceRevision, sourceMode: s.source.sourceMode,
      versionActorMemberId: s.source.versionActorMemberId, versionCreatedAt: s.source.versionCreatedAt,
      step: s.source.step, draft: parseDraft(s.source.draft),
      originalFile: s.source.sourceMode === "file" ? { recordId: row.recordId, access: "original-document-file-endpoint", status: "requires-original-file-authorization" } : null },
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString(),
  } };
}

@Injectable()
export class TradeReportsService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccess, private readonly config: ConfigService) {}
  private selection(input: unknown, recordId: string, event: "report-create" | "report-list" | "report-read" | "report-export") {
    return { enterpriseId: enterpriseSelection(input), kind: "trade-document" as const, recordId, event: "trade-document." + event };
  }
  private async lockDocument(scope: BusinessScope, recordId: string, write = false) {
    identifier(recordId);
    // Matches B6 lock order; write lock serializes idempotent creates with document updates.
    const rows = await scope.tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT r.id FROM ai_itrade_scoped_record r
      WHERE ${visibility(scope)} AND r.id = ${recordId} ${write ? Prisma.sql`FOR UPDATE OF r` : Prisma.sql`FOR SHARE OF r`}`);
    if (rows.length !== 1) throw new NotFoundException();
    const documents = await scope.tx.$queryRaw<{ recordId: string }[]>(Prisma.sql`SELECT d.record_id AS "recordId"
      FROM ai_itrade_trade_document d WHERE d.record_id = ${recordId} ${write ? Prisma.sql`FOR UPDATE OF d` : Prisma.sql`FOR SHARE OF d`}`);
    if (documents.length !== 1) throw new NotFoundException();
  }
  private async report(scope: BusinessScope, recordId: string, reportId: string) {
    identifier(reportId);
    const rows = await scope.tx.$queryRaw<ReportRow[]>(Prisma.sql`SELECT ${projection}
      FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id = p.record_id
      WHERE ${visibility(scope)} AND p.record_id = ${recordId} AND p.id = ${reportId}
        AND p.format = 'json' AND p.format_version = ${REPORT_FORMAT_VERSION}`);
    if (rows.length !== 1) throw new NotFoundException();
    return rows[0];
  }
  create(request: ClientRequest, recordId: string, input: unknown): Promise<TradeReportDto> {
    return this.access.run(request, "operate", this.selection(input, recordId, "report-create"), async scope => {
      if (request.headers.origin !== this.config.getOrThrow<string>("webUrl") || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException();
      const body = parseCreateReport(input);
      await this.lockDocument(scope, recordId, true);
      const existing = await scope.tx.$queryRaw<ReportRow[]>(Prisma.sql`SELECT ${projection}
        FROM ai_itrade_trade_document_report p WHERE p.record_id = ${recordId}
          AND p.source_revision = ${body.sourceRevision} AND p.format_version = ${REPORT_FORMAT_VERSION} AND p.format = 'json'`);
      if (existing[0]) return detail(existing[0], scope);
      // Never substitute the current revision. Only the selected persisted version supplies content.
      const sources = await scope.tx.$queryRaw<Source[]>`SELECT r.id AS "recordId", r.enterprise_id AS "enterpriseId",
        e.name AS "enterpriseName", r.synthetic, d.source_mode AS "sourceMode", v.draft, v.step, v.revision,
        v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt"
        FROM ai_itrade_trade_document_version v JOIN ai_itrade_trade_document d ON d.record_id = v.record_id
        JOIN ai_itrade_scoped_record r ON r.id = d.record_id JOIN ai_itrade_enterprise e ON e.id = r.enterprise_id AND e.project_id = r.project_id
        WHERE v.record_id = ${recordId} AND v.revision = ${body.sourceRevision}
          AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId} FOR SHARE OF v,e`;
      if (sources.length !== 1) throw new NotFoundException();
      const source = sources[0], createdAt = new Date(), id = randomUUID();
      const snapshot: TradeReportSnapshot = {
        title: REPORT_TITLE, format: "json", formatVersion: REPORT_FORMAT_VERSION,
        enterprise: { id: source.enterpriseId, name: source.enterpriseName, synthetic: source.synthetic },
        source: { recordId, sourceRevision: source.revision, sourceMode: source.sourceMode,
          versionActorMemberId: source.actorMemberId, versionCreatedAt: source.createdAt.toISOString(),
          draft: parseDraft(source.draft), step: source.step,
          originalFile: source.sourceMode === "file" ? { recordId, access: "original-document-file-endpoint", status: "requires-original-file-authorization" } : null },
        createdBy: scope.memberId, createdAt: createdAt.toISOString(),
      };
      await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_document_report
        (id, record_id, source_revision, format_version, format, snapshot, created_by, created_at)
        VALUES (${id}, ${recordId}, ${source.revision}, ${REPORT_FORMAT_VERSION}, 'json', ${JSON.stringify(snapshot)}::jsonb, ${scope.memberId}, ${createdAt})`;
      return detail(await this.report(scope, recordId, id), scope);
    });
  }
  list(request: ClientRequest, recordId: string, query: unknown) {
    return this.access.run(request, "view", this.selection(query, recordId, "report-list"), async scope => {
      const { page, pageSize } = parseReportQuery(query, true);
      await this.lockDocument(scope, recordId);
      const where = Prisma.sql`${visibility(scope)} AND p.record_id = ${recordId} AND p.format = 'json' AND p.format_version = ${REPORT_FORMAT_VERSION}`;
      const counts = await scope.tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS total
        FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id = p.record_id WHERE ${where}`);
      const rows = await scope.tx.$queryRaw<ReportRow[]>(Prisma.sql`SELECT ${projection}
        FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id = p.record_id WHERE ${where}
        ORDER BY p.created_at DESC, p.id ASC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
      return { items: rows.map(row => summary(row, scope)), total: Number(counts[0]?.total ?? 0), page, pageSize };
    });
  }
  read(request: ClientRequest, recordId: string, reportId: string, query: unknown) {
    return this.access.run(request, "view", this.selection(query, recordId, "report-read"), async scope => {
      parseReportQuery(query); await this.lockDocument(scope, recordId);
      return detail(await this.report(scope, recordId, reportId), scope);
    });
  }
  export(request: ClientRequest, recordId: string, reportId: string, query: unknown) {
    return this.access.run(request, "export", this.selection(query, recordId, "report-export"), async scope => {
      parseReportQuery(query); await this.lockDocument(scope, recordId);
      const report = detail(await this.report(scope, recordId, reportId), scope);
      return { bytes: Buffer.from(JSON.stringify(report, null, 2) + "\n", "utf8"), originalName: `trade-review-${report.id}.json` };
    });
  }
}
