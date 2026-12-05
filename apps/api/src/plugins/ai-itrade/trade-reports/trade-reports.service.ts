import { randomUUID } from "node:crypto";
import { ForbiddenException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccess, BusinessScope, TradeDraft, TradeStep } from "../trade-documents/types";
import { parseDraft } from "../trade-documents/dto";
import { enterpriseSelection, identifier, parseCreateReport, parseReportQuery } from "./dto";
import { AI_REPORT_TITLE, REPORT_TITLE, type TradeReportDto, type TradeReportSnapshot, type TradeReportSummary } from "./types";
import { acceptedRecognition, invalidReport, projectRecognition, type RecognitionSourceRow } from "./recognition-source";
import { ANALYSIS_REPORT_TITLE, buildAnalysisReportSnapshot } from "./analysis-snapshot";
import type { TradeAnalysisService } from "../trade-analysis/trade-analysis.service";
import { renderTradeReportWord } from "./word-renderer";

type Source = { recordId: string; enterpriseId: string; enterpriseName: string; synthetic: boolean; filename?: string | null;
  sourceMode: "text" | "file"; draft: TradeDraft; step: TradeStep; revision: number; actorMemberId: string; createdAt: Date };
type ReportRow = { id: string; recordId: string; sourceRevision: number; formatVersion: number; snapshot: TradeReportSnapshot;
  analysisId?: string | null; analysisRevision?: number | null; createdBy: string; createdAt: Date };
const projection = Prisma.sql`p.id, p.record_id AS "recordId", p.source_revision AS "sourceRevision", p.format_version AS "formatVersion", p.snapshot,
  p.created_by AS "createdBy", p.created_at AS "createdAt", p.analysis_id AS "analysisId", p.analysis_revision AS "analysisRevision"`;
/** B6 SQL visibility defense, in addition to the original gate's live authorization. */
function visibility(scope: BusinessScope) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id = ${scope.memberId}
      OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.project_id = r.project_id
        AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;
}
function summary(row: ReportRow, scope: BusinessScope): TradeReportSummary {
  validateSnapshot(row, scope);
  return { id: row.id, recordId: row.recordId, enterpriseId: scope.enterpriseId, sourceRevision: row.sourceRevision,
    format: "json", formatVersion: row.snapshot.formatVersion, title: row.snapshot.title, synthetic: row.snapshot.enterprise.synthetic,
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString(),
    ...(row.snapshot.formatVersion === 3 ? { analysisId: row.snapshot.analysis.id, analysisRevision: row.snapshot.analysis.review.revision } : {}) };
}
function validateSnapshot(row: ReportRow, scope: BusinessScope) {
  const s = row.snapshot;
  if (!s || ![1, 2, 3].includes(row.formatVersion) || s.formatVersion !== row.formatVersion || s.format !== "json"
    || s.enterprise?.id !== scope.enterpriseId || s.source?.recordId !== row.recordId || s.source.sourceRevision !== row.sourceRevision
    || s.createdBy !== row.createdBy || s.createdAt !== row.createdAt.toISOString()
    || (s.source.sourceMode !== "text" && s.source.sourceMode !== "file")) return invalidReport();
  if (s.formatVersion !== 3 && (row.analysisId != null || row.analysisRevision != null || "analysis" in s)) return invalidReport();
  if (s.source.filename !== undefined && (typeof s.source.filename !== "string" || !s.source.filename.trim() || s.source.filename.length > 1024 || s.source.filename.includes("\0"))) return invalidReport();
  if (s.formatVersion === 3) {
    if (s.title !== ANALYSIS_REPORT_TITLE || row.analysisId !== s.analysis?.id || row.analysisRevision !== s.analysis?.review.revision) return invalidReport();
    buildAnalysisReportSnapshot(s, s.analysis);
  } else if (s.formatVersion === 1) {
    if (s.title !== REPORT_TITLE || s.recognition !== undefined) return invalidReport();
  } else {
    if (s.title !== AI_REPORT_TITLE) return invalidReport();
    projectRecognition(s.recognition, row.sourceRevision);
  }
}
/** Fixed nested projection: stored JSON never becomes an arbitrary response/body spread. */
function detail(row: ReportRow, scope: BusinessScope): TradeReportDto {
  const s = row.snapshot;
  const head = summary(row, scope);
  const content = {
    enterprise: { id: s.enterprise.id, name: s.enterprise.name, synthetic: s.enterprise.synthetic },
    source: { recordId: row.recordId, sourceRevision: row.sourceRevision, sourceMode: s.source.sourceMode,
      ...(s.source.filename !== undefined ? { filename: s.source.filename } : {}),
      versionActorMemberId: s.source.versionActorMemberId, versionCreatedAt: s.source.versionCreatedAt,
      step: s.source.step, draft: parseDraft(s.source.draft),
      originalFile: s.source.sourceMode === "file" ? { recordId: row.recordId, access: "original-document-file-endpoint" as const, status: "requires-original-file-authorization" as const } : null },
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString(),
  };
  // Preserve the original v1 insertion order exactly, including nested source keys.
  const snapshot: TradeReportSnapshot = s.formatVersion === 3 ? buildAnalysisReportSnapshot({ format: "json", ...content,
    ...(s.recognition ? { recognition: s.recognition } : {}) }, s.analysis) : s.formatVersion === 1
    ? { title: s.title, format: "json", formatVersion: 1, ...content }
    : { title: s.title, format: "json", formatVersion: 2, ...content, recognition: projectRecognition(s.recognition, row.sourceRevision) };
  return { ...head, snapshot };
}

@Injectable()
export class TradeReportsService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccess, private readonly config: ConfigService,
    @Optional() @Inject("ITRADE_ANALYSIS_REPORT_READER") private readonly analyses?: Pick<TradeAnalysisService, "readConfirmedInScope">) {}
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
        AND p.format = 'json'`);
    if (rows.length !== 1) throw new NotFoundException();
    return rows[0];
  }
  create(request: ClientRequest, recordId: string, input: unknown): Promise<TradeReportDto> {
    return this.access.run(request, "operate", this.selection(input, recordId, "report-create"), async scope => {
      if (request.headers.origin !== this.config.getOrThrow<string>("webUrl") || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException();
      const body = parseCreateReport(input);
      await this.lockDocument(scope, recordId, true);
      // Never substitute the current revision. Only the selected persisted version supplies content.
      const sources = await scope.tx.$queryRaw<Source[]>`SELECT r.id AS "recordId", r.enterprise_id AS "enterpriseId",
        e.name AS "enterpriseName", r.synthetic, f.original_name AS filename, d.source_mode AS "sourceMode", v.draft, v.step, v.revision,
        v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt"
        FROM ai_itrade_trade_document_version v JOIN ai_itrade_trade_document d ON d.record_id = v.record_id
        JOIN ai_itrade_scoped_record r ON r.id = d.record_id JOIN ai_itrade_enterprise e ON e.id = r.enterprise_id AND e.project_id = r.project_id
        LEFT JOIN file_asset f ON f.id = d.file_asset_id AND f.project_id = ${this.config.getOrThrow<string>("projectId")} AND f.owner_type = 'user'
          AND f.owner_id = r.owner_member_id AND f.uploader_id = r.owner_member_id AND f.workspace_id IS NULL AND f.plugin_code IS NULL AND f.deleted_at IS NULL
        WHERE v.record_id = ${recordId} AND v.revision = ${body.sourceRevision}
          AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId} AND ${visibility(scope)} FOR SHARE OF v,e`;
      if (sources.length !== 1) throw new NotFoundException();
      // Select the nearest accepted source first. LEFT joins preserve an invalid accepted row so it fails closed,
      // rather than silently falling back to an older source or a fabricated v1 report.
      const recognitions = await scope.tx.$queryRaw<RecognitionSourceRow[]>`SELECT g.id, g.ai_run_id AS "runId",
        g.trace_id AS "traceId", g.prompt_version AS "promptVersion", g.source_revision AS "sourceRevision",
        g.reviewed_revision AS "reviewedRevision", g.suggestion, g.review, g.parse_error_code AS "parseErrorCode",
        g.reviewer_member_id AS "reviewerMemberId", rv.actor_member_id AS "reviewedActorMemberId",
        sv.draft AS "sourceDraft", rv.draft AS "reviewedDraft",
        (g.workspace_id = ${scope.workspaceId} AND ar.id IS NOT NULL AND ar.status = 'succeeded' AND t.id IS NOT NULL AND t.status = 'succeeded'
          AND sv.record_id IS NOT NULL AND rv.record_id IS NOT NULL) AS "bindingValid"
        FROM ai_itrade_trade_recognition g
        JOIN ai_itrade_scoped_record r ON r.id = g.record_id AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id
        LEFT JOIN ai_itrade_trade_document_version sv ON sv.record_id = g.record_id AND sv.revision = g.source_revision
        LEFT JOIN ai_itrade_trade_document_version rv ON rv.record_id = g.record_id AND rv.revision = g.reviewed_revision
        LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
          AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id
          AND ((g.prompt_version = 'itrade-trade-recognition/v1' AND ar.agent_code = 'itrade-trade-recognition-v1')
            OR (g.prompt_version = 'itrade-trade-recognition/v2' AND ar.agent_code = 'itrade-trade-recognition-v2'))
        LEFT JOIN ai_execution_trace t ON t.id = g.trace_id AND t.job_id = ar.job_id AND t.project_id = g.project_id AND t.capability_code = 'text.generate'
        WHERE g.project_id = ${scope.projectId} AND g.enterprise_id = ${scope.enterpriseId} AND g.record_id = ${recordId}
          AND g.review IS NOT NULL AND (g.reviewed_revision IS NULL OR g.reviewed_revision <= ${body.sourceRevision})
        ORDER BY g.reviewed_revision DESC, g.created_at DESC, g.id DESC LIMIT 1`;
      const recognition = recognitions[0] ? acceptedRecognition(recognitions[0], body.sourceRevision) : null;
      const selectedAnalysis = body.analysisId !== undefined
        ? await this.confirmedAnalysis(scope, recordId, body.analysisId, body.analysisRevision!, sources[0]) : null;
      const formatVersion = selectedAnalysis ? 3 : recognition ? 2 : 1;
      const existing = await scope.tx.$queryRaw<ReportRow[]>(Prisma.sql`SELECT ${projection}
        FROM ai_itrade_trade_document_report p WHERE p.record_id = ${recordId}
          AND p.source_revision = ${body.sourceRevision} AND p.format_version = ${formatVersion} AND p.format = 'json'
          AND (${selectedAnalysis === null}::boolean OR (p.analysis_id = ${selectedAnalysis?.id ?? null}
            AND p.analysis_revision = ${selectedAnalysis?.review.revision ?? null}))`);
      if (existing[0]) return detail(existing[0], scope);
      const source = sources[0], createdAt = new Date(), id = randomUUID();
      const content = {
        format: "json" as const,
        enterprise: { id: source.enterpriseId, name: source.enterpriseName, synthetic: source.synthetic },
        source: { recordId, sourceRevision: source.revision, sourceMode: source.sourceMode,
          filename: source.sourceMode === "file" ? source.filename || "原文件名称不可用" : "粘贴文本",
          versionActorMemberId: source.actorMemberId, versionCreatedAt: source.createdAt.toISOString(),
          draft: parseDraft(source.draft), step: source.step,
          originalFile: source.sourceMode === "file" ? { recordId, access: "original-document-file-endpoint" as const, status: "requires-original-file-authorization" as const } : null },
        createdBy: scope.memberId, createdAt: createdAt.toISOString(),
      };
      const snapshot: TradeReportSnapshot = selectedAnalysis ? buildAnalysisReportSnapshot({ ...content, ...(recognition ? { recognition } : {}) }, selectedAnalysis) : recognition
        ? { title: AI_REPORT_TITLE, formatVersion: 2, ...content, recognition }
        : { title: REPORT_TITLE, formatVersion: 1, ...content };
      await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_document_report
        (id, record_id, source_revision, format_version, format, snapshot, created_by, created_at, analysis_id, analysis_revision)
        VALUES (${id}, ${recordId}, ${source.revision}, ${formatVersion}, 'json', ${JSON.stringify(snapshot)}::jsonb, ${scope.memberId}, ${createdAt},
          ${selectedAnalysis?.id ?? null}, ${selectedAnalysis?.review.revision ?? null})`;
      return detail(await this.report(scope, recordId, id), scope);
    });
  }
  private async confirmedAnalysis(scope: BusinessScope, recordId: string, analysisId: string, reviewRevision: number, source: Source) {
    if (!this.analyses) throw new ServiceUnavailableException({ code: "TRADE_REPORT_ANALYSIS_UNAVAILABLE" });
    const { source: boundSource, ...projection } = await this.analyses.readConfirmedInScope(scope, recordId, analysisId, reviewRevision);
    if (boundSource.revision !== source.revision || projection.sourceRevision !== source.revision
      || JSON.stringify(parseDraft(boundSource.draft)) !== JSON.stringify(parseDraft(source.draft))) return invalidReport();
    return projection;
  }
  list(request: ClientRequest, recordId: string, query: unknown) {
    return this.access.run(request, "view", this.selection(query, recordId, "report-list"), async scope => {
      const { page, pageSize } = parseReportQuery(query, true);
      await this.lockDocument(scope, recordId);
      const where = Prisma.sql`${visibility(scope)} AND p.record_id = ${recordId} AND p.format = 'json'`;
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
      parseReportQuery(query); return this.readInScope(scope, recordId, reportId);
    });
  }
  /** Composition in the caller's original BusinessAccess transaction. The caller owns
   * current view/export admission and the commit-before-response audit fence. */
  async readInScope(scope: BusinessScope, recordId: string, reportId: string): Promise<TradeReportDto> {
    identifier(recordId); identifier(reportId);
    await this.lockDocument(scope, recordId);
    return detail(await this.report(scope, recordId, reportId), scope);
  }
  /** The same original recognition binding used to produce v2 reports, selected
   * by its immutable ID rather than substituting the latest accepted result. */
  async recognitionSourceInScope(scope: BusinessScope, recordId: string, recognitionId: string): Promise<RecognitionSourceRow> {
    identifier(recognitionId); await this.lockDocument(scope, recordId);
    const rows = await scope.tx.$queryRaw<RecognitionSourceRow[]>`SELECT g.id, g.ai_run_id AS "runId",
      g.trace_id AS "traceId", g.prompt_version AS "promptVersion", g.source_revision AS "sourceRevision",
      g.reviewed_revision AS "reviewedRevision", g.suggestion, g.review, g.parse_error_code AS "parseErrorCode",
      g.reviewer_member_id AS "reviewerMemberId", rv.actor_member_id AS "reviewedActorMemberId",
      sv.draft AS "sourceDraft", rv.draft AS "reviewedDraft",
      (g.workspace_id = ${scope.workspaceId} AND ar.id IS NOT NULL AND ar.status = 'succeeded' AND t.id IS NOT NULL AND t.status = 'succeeded'
        AND sv.record_id IS NOT NULL AND rv.record_id IS NOT NULL) AS "bindingValid"
      FROM ai_itrade_trade_recognition g
      JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
      LEFT JOIN ai_itrade_trade_document_version sv ON sv.record_id=g.record_id AND sv.revision=g.source_revision
      LEFT JOIN ai_itrade_trade_document_version rv ON rv.record_id=g.record_id AND rv.revision=g.reviewed_revision
      LEFT JOIN ai_agent_run ar ON ar.id=g.ai_run_id AND ar.project_id=g.project_id
        AND ar.workspace_id=g.workspace_id AND ar.member_id=g.requester_member_id
        AND ((g.prompt_version='itrade-trade-recognition/v1' AND ar.agent_code='itrade-trade-recognition-v1')
          OR (g.prompt_version='itrade-trade-recognition/v2' AND ar.agent_code='itrade-trade-recognition-v2'))
      LEFT JOIN ai_execution_trace t ON t.id=g.trace_id AND t.job_id=ar.job_id AND t.project_id=g.project_id AND t.capability_code='text.generate'
      WHERE g.project_id=${scope.projectId} AND g.enterprise_id=${scope.enterpriseId} AND g.record_id=${recordId} AND g.id=${recognitionId}`;
    if (rows.length !== 1) throw new NotFoundException();
    acceptedRecognition(rows[0], rows[0].reviewedRevision);
    return rows[0];
  }
  export(request: ClientRequest, recordId: string, reportId: string, query: unknown) {
    return this.access.run(request, "export", this.selection(query, recordId, "report-export"), async scope => {
      parseReportQuery(query);
      const report = await this.readInScope(scope, recordId, reportId);
      return { bytes: Buffer.from(JSON.stringify(report, null, 2) + "\n", "utf8"), originalName: `trade-review-${report.id}.json` };
    });
  }
  async word(request: ClientRequest, recordId: string, reportId: string, query: unknown) {
    const report = await this.access.run(request, "export", this.selection(query, recordId, "report-export"), async scope => {
      parseReportQuery(query);
      return this.readInScope(scope, recordId, reportId);
    });
    return { bytes: await renderTradeReportWord(report.snapshot), originalName: `trade-review-${report.id}.docx` };
  }
}
