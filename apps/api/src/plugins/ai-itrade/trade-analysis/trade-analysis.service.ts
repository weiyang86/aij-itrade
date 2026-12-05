import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { TRADE_ANALYSIS_FIELDS_BYTES, TRADE_ANALYSIS_INPUT_BYTES, validTradeModelText } from "../trade-documents/text-limits";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type BusinessScope, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { enterpriseSelection, identifier, parseDraft } from "../trade-documents/dto";
import type { TradeDraft } from "../trade-documents/types";
import { analysisDocumentType, assertReviewIdentity, parseAnalysisOutput, parseAnalysisReview, savedSuggestion } from "./analysis-output";
import { parseAnalysisQuery, parseReview, parseReviewRevision, parseSubmit, revision } from "./analysis.dto";
import { ITRADE_TRADE_ANALYSIS_MODEL, TRADE_ANALYSIS_PROMPT_VERSION, TRADE_ANALYSIS_V2_PROMPT_VERSION, type AnalysisModelContext, type AnalysisModelInput, type AnalysisModelResult, type TradeAnalysisModelPort } from "./model.port";
import type { AnalysisDetail, AnalysisPage, AnalysisReviewPage, AnalysisSuggestion, AnalysisSummary, ConfirmedAnalysisProjection, ReviewVersion } from "./types";

type Stored = Omit<AnalysisSummary, "createdAt" | "updatedAt" | "requestedByCurrentMember"> & {
  workspaceId: string; requesterMemberId: string; idempotencyKey: string; suggestion: unknown;
  traceId: string | null; traceValid: boolean; createdAt: Date | string; updatedAt: Date | string;
};
type Source = { revision: number; currentRevision: number; draft: TradeDraft };
type ReviewRow = { revision: number; content: unknown; confirmedBy: string; confirmedAt: Date | string };
type Prepared = { context: AnalysisModelContext; row: Stored; source: Source; input: AnalysisModelInput };
const unavailable = () => new ServiceUnavailableException({ code: "TRADE_ANALYSIS_UNAVAILABLE" });
const conflict = () => new ConflictException({ code: "VERSION_CONFLICT", message: "Analysis binding or review revision changed; keep your input and reload" });
const notReady = () => new ConflictException({ code: "ANALYSIS_NOT_READY" });
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const iso = (value: Date | string) => new Date(value).toISOString();
const columns = Prisma.sql`g.id, g.record_id AS "recordId", g.enterprise_id AS "enterpriseId", g.workspace_id AS "workspaceId",
  g.source_revision AS "sourceRevision", (d.revision = g.source_revision) AS "sourceIsCurrent",
  g.requester_member_id AS "requesterMemberId", g.idempotency_key AS "idempotencyKey", g.ai_run_id AS "runId",
  ar.status, g.prompt_version AS "promptVersion", g.suggestion, g.parse_error_code AS "parseErrorCode",
  g.review_revision AS "reviewRevision", g.trace_id AS "traceId", (t.id IS NOT NULL) AS "traceValid",
  g.created_at AS "createdAt", g.updated_at AS "updatedAt"`;
function visible(scope: BusinessScope) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id = ${scope.memberId}
      OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.project_id = r.project_id
        AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;
}
const joins = Prisma.sql`FROM ai_itrade_trade_analysis g
  JOIN ai_itrade_scoped_record r ON r.id = g.record_id AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id
  JOIN ai_itrade_trade_document d ON d.record_id = r.id
  LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id AND ar.workspace_id = g.workspace_id
    AND ar.member_id = g.requester_member_id AND ((g.prompt_version = 'itrade-trade-analysis/v1' AND ar.agent_code = 'itrade-trade-analysis-v1')
      OR (g.prompt_version = 'itrade-trade-analysis/v2' AND ar.agent_code = 'itrade-trade-analysis-v2'))
  LEFT JOIN ai_execution_trace t ON t.id = g.trace_id AND t.job_id = ar.job_id AND t.project_id = g.project_id
    AND t.capability_code = 'text.generate' AND t.status = 'succeeded'`;

/** Existing BusinessAccess owns authorization/audit. Model I/O is outside its short transactions. */
@Injectable()
export class TradeAnalysisService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess,
    @Inject(ITRADE_TRADE_ANALYSIS_MODEL) private readonly model: TradeAnalysisModelPort) {}

  private selection(input: unknown, recordId: string, event: string) {
    return { enterpriseId: enterpriseSelection(input), recordId, kind: "trade-document" as const, event: "trade-document.analysis-" + event };
  }
  async submit(request: ClientRequest, recordId: string, input: unknown): Promise<AnalysisDetail> {
    identifier(recordId);
    const prepared = await this.access.run(request, "operate", this.selection(input, recordId, "request"), async scope => {
      const body = parseSubmit(input);
      // expectedRevision selects an actually saved immutable source, including a historical revision.
      const source = await this.source(scope, recordId, body.expectedRevision);
      this.modelInput(source);
      const key = createHash("sha256").update(JSON.stringify([scope.projectId, scope.enterpriseId, scope.workspaceId, recordId, scope.memberId, body.idempotencyKey])).digest("hex");
      const count = await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_analysis
        (id, project_id, enterprise_id, workspace_id, record_id, source_revision, requester_member_id, idempotency_key, prompt_version, created_at, updated_at)
        VALUES (${randomUUID()}, ${scope.projectId}, ${scope.enterpriseId}, ${scope.workspaceId}, ${recordId}, ${source.revision},
          ${scope.memberId}, ${key}, ${TRADE_ANALYSIS_V2_PROMPT_VERSION}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT (idempotency_key) DO NOTHING`;
      if (count !== 0 && count !== 1) throw unavailable();
      const rows = await scope.tx.$queryRaw<{ id: string }[]>`SELECT id FROM ai_itrade_trade_analysis
        WHERE idempotency_key = ${key} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${recordId}`;
      if (rows.length !== 1) throw unavailable();
      const row = await this.row(scope, recordId, rows[0].id);
      if (row.idempotencyKey !== key || row.sourceRevision !== source.revision) throw conflict();
      return this.prepare(request, scope, row, source);
    });
    return this.reconcile(request, prepared);
  }
  async refresh(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<AnalysisDetail> {
    identifier(recordId); identifier(id);
    const prepared = await this.access.run(request, "operate", this.selection(input, recordId, "refresh"), async scope => {
      parseAnalysisQuery(input);
      const row = await this.row(scope, recordId, id);
      if (row.requesterMemberId !== scope.memberId) throw new ForbiddenException();
      return this.prepare(request, scope, row, await this.source(scope, recordId, row.sourceRevision));
    });
    return this.reconcile(request, prepared);
  }
  list(request: ClientRequest, recordId: string, input: unknown): Promise<AnalysisPage> {
    identifier(recordId);
    return this.access.run(request, "view", this.selection(input, recordId, "list"), async scope => {
      const { page, pageSize } = parseAnalysisQuery(input, true);
      await this.source(scope, recordId);
      const counts = await scope.tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT count(*) AS total ${joins}
        WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId}`);
      const rows = await scope.tx.$queryRaw<Stored[]>(Prisma.sql`SELECT ${columns} ${joins}
        WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId}
        ORDER BY g.created_at DESC, g.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
      return { items: rows.map(row => this.summary(row, scope)), total: Number(counts[0]?.total ?? 0), page, pageSize };
    });
  }
  detail(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<AnalysisDetail> {
    identifier(recordId); identifier(id);
    return this.access.run(request, "view", this.selection(input, recordId, "read"), async scope => {
      parseAnalysisQuery(input);
      return this.detailInScope(scope, recordId, id);
    });
  }
  review(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<AnalysisDetail> {
    identifier(recordId); identifier(id);
    return this.access.run(request, "operate", this.selection(input, recordId, "review"), async scope => {
      const body = parseReview(input), row = await this.row(scope, recordId, id);
      const source = await this.source(scope, recordId, row.sourceRevision), suggestion = this.suggestion(row, source);
      if (!row.runId || row.status !== "succeeded" || !row.traceId || !row.traceValid || !suggestion || row.parseErrorCode) throw notReady();
      if (row.reviewRevision !== body.expectedReviewRevision || row.reviewRevision >= 2147483646) throw conflict();
      try { assertReviewIdentity(body.review, suggestion); } catch { throw new BadRequestException({ code: "ANALYSIS_REVIEW_IDENTITY_INVALID" }); }
      const next = body.expectedReviewRevision + 1;
      // Parent CAS serializes appends; a failed insert/audit rolls this update back in the same original transaction.
      const count = await scope.tx.$executeRaw`UPDATE ai_itrade_trade_analysis SET review_revision = ${next}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${recordId}
          AND workspace_id = ${scope.workspaceId} AND review_revision = ${body.expectedReviewRevision}
          AND ai_run_id = ${row.runId} AND suggestion IS NOT NULL AND parse_error_code IS NULL`;
      if (count !== 1) throw conflict();
      const inserted = await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_analysis_review
        (analysis_id, revision, content, confirmed_by, confirmed_at)
        VALUES (${id}, ${next}, ${JSON.stringify(body.review)}::jsonb, ${scope.memberId}, CURRENT_TIMESTAMP)`;
      if (inserted !== 1) throw unavailable();
      return this.detailInScope(scope, recordId, id);
    });
  }
  reviews(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<AnalysisReviewPage> {
    identifier(recordId); identifier(id);
    return this.access.run(request, "view", this.selection(input, recordId, "reviews"), async scope => {
      const { page, pageSize } = parseAnalysisQuery(input, true), row = await this.row(scope, recordId, id);
      const source = await this.source(scope, recordId, row.sourceRevision), suggestion = this.suggestion(row, source);
      const counts = await scope.tx.$queryRaw<{ total: bigint }[]>`SELECT count(*) AS total FROM ai_itrade_trade_analysis_review WHERE analysis_id = ${id}`;
      const rows = await scope.tx.$queryRaw<ReviewRow[]>`SELECT revision, content, confirmed_by AS "confirmedBy", confirmed_at AS "confirmedAt"
        FROM ai_itrade_trade_analysis_review WHERE analysis_id = ${id} ORDER BY revision DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
      return { items: rows.map(item => this.reviewVersion(item, suggestion)), total: Number(counts[0]?.total ?? 0), page, pageSize };
    });
  }
  reviewVersionRead(request: ClientRequest, recordId: string, id: string, selectedRevision: string, input: unknown): Promise<ReviewVersion> {
    identifier(recordId); identifier(id);
    return this.access.run(request, "view", this.selection(input, recordId, "review-read"), async scope => {
      parseAnalysisQuery(input);
      const number = parseReviewRevision(selectedRevision), row = await this.row(scope, recordId, id);
      const source = await this.source(scope, recordId, row.sourceRevision);
      return this.savedReview(scope, id, number, this.suggestion(row, source));
    });
  }
  /** Caller is the original Report owner inside its existing authorized transaction; never open another gate/transaction. */
  async readConfirmedInScope(scope: BusinessScope, recordId: string, analysisId: string, reviewRevision: number): Promise<ConfirmedAnalysisProjection> {
    identifier(recordId); identifier(analysisId); revision(reviewRevision);
    const row = await this.row(scope, recordId, analysisId), source = await this.source(scope, recordId, row.sourceRevision);
    const suggestion = this.suggestion(row, source);
    if (!row.runId || row.status !== "succeeded" || !row.traceId || !row.traceValid || !suggestion || row.parseErrorCode || reviewRevision > row.reviewRevision) throw notReady();
    const review = await this.savedReview(scope, analysisId, reviewRevision, suggestion);
    return { id: row.id, sourceRevision: source.revision, runId: row.runId, traceId: row.traceId, promptVersion: row.promptVersion,
      source: { revision: source.revision, draft: source.draft }, suggestion, review };
  }
  private async source(scope: BusinessScope, recordId: string, selectedRevision?: number): Promise<Source> {
    const rows = await scope.tx.$queryRaw<Source[]>(Prisma.sql`SELECT v.revision, d.revision AS "currentRevision", v.draft
      FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id = d.record_id
      JOIN ai_itrade_trade_document_version v ON v.record_id = d.record_id
        AND v.revision = ${selectedRevision === undefined ? Prisma.sql`d.revision` : Prisma.sql`${selectedRevision}`}
      WHERE ${visible(scope)} AND r.id = ${recordId} FOR SHARE OF v`);
    if (rows.length !== 1) throw new NotFoundException();
    try { return { ...rows[0], draft: parseDraft(rows[0].draft) }; } catch { throw unavailable(); }
  }
  private modelInput(source: Source): AnalysisModelInput["input"] {
    let documentType: AnalysisModelInput["input"]["documentType"];
    try { documentType = analysisDocumentType(source.draft.documentType); } catch { throw new BadRequestException({ code: "ANALYSIS_TYPE_UNSUPPORTED" }); }
    const text = source.draft.text, fieldsJson = JSON.stringify(source.draft.fields);
    if (!text.trim()) throw new BadRequestException({ code: "ANALYSIS_SOURCE_TEXT_REQUIRED" });
    if (!validTradeModelText(text) || fieldsJson.length > TRADE_ANALYSIS_FIELDS_BYTES || Buffer.byteLength(fieldsJson, "utf8") > TRADE_ANALYSIS_FIELDS_BYTES
      || Buffer.byteLength(text, "utf8") + Buffer.byteLength(fieldsJson, "utf8") + Buffer.byteLength(documentType, "utf8") > TRADE_ANALYSIS_INPUT_BYTES) {
      throw new BadRequestException({ code: "ANALYSIS_SOURCE_TOO_LONG", message: "Saved source exceeds the model input limits; no source was truncated" });
    }
    return Object.freeze({ documentType, text, fieldsJson });
  }
  private prepare(request: ClientRequest, scope: BusinessScope, row: Stored, source: Source): Prepared {
    if (![TRADE_ANALYSIS_PROMPT_VERSION, TRADE_ANALYSIS_V2_PROMPT_VERSION].includes(row.promptVersion) || row.workspaceId !== scope.workspaceId || row.requesterMemberId !== scope.memberId) throw conflict();
    const context = Object.freeze({ projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId,
      ...(validId(request.correlationId) ? { correlationId: request.correlationId } : {}) });
    return { context, row, source, input: Object.freeze({ idempotencyKey: row.idempotencyKey, input: this.modelInput(source) }) };
  }
  private async row(scope: BusinessScope, recordId: string, id: string): Promise<Stored> {
    const rows = await scope.tx.$queryRaw<Stored[]>(Prisma.sql`SELECT ${columns} ${joins}
      WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId} AND g.id = ${id}`);
    if (rows.length !== 1) throw new NotFoundException();
    this.summary(rows[0], scope);
    return rows[0];
  }
  private summary(row: Stored, scope: BusinessScope): AnalysisSummary {
    if (![TRADE_ANALYSIS_PROMPT_VERSION, TRADE_ANALYSIS_V2_PROMPT_VERSION].includes(row.promptVersion) || (row.runId && !["queued", "running", "succeeded", "failed", "unknown"].includes(row.status ?? ""))
      || !Number.isSafeInteger(row.reviewRevision) || row.reviewRevision < 0 || (row.parseErrorCode !== null && row.parseErrorCode !== "ANALYSIS_OUTPUT_INVALID")) throw unavailable();
    return { id: row.id, recordId: row.recordId, enterpriseId: row.enterpriseId, sourceRevision: row.sourceRevision,
      sourceIsCurrent: row.sourceIsCurrent, requestedByCurrentMember: row.requesterMemberId === scope.memberId, runId: row.runId,
      status: row.status, promptVersion: row.promptVersion, parseErrorCode: row.parseErrorCode, reviewRevision: row.reviewRevision,
      createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
  }
  private suggestion(row: Stored, source: Source): AnalysisSuggestion | null {
    if (row.suggestion === null) return null;
    try {
      if (!row.runId || row.parseErrorCode) throw unavailable();
      return savedSuggestion(row.suggestion, source.draft.text, analysisDocumentType(source.draft.documentType), row.promptVersion);
    } catch { throw unavailable(); }
  }
  private reviewVersion(row: ReviewRow, suggestion: AnalysisSuggestion | null): ReviewVersion {
    try {
      if (!suggestion || !validId(row.confirmedBy)) throw unavailable();
      revision(row.revision);
      const review = parseAnalysisReview(row.content); assertReviewIdentity(review, suggestion);
      return { ...review, revision: row.revision, confirmedBy: row.confirmedBy, confirmedAt: iso(row.confirmedAt) };
    } catch { throw unavailable(); }
  }
  private async savedReview(scope: BusinessScope, id: string, number: number, suggestion: AnalysisSuggestion | null): Promise<ReviewVersion> {
    const rows = await scope.tx.$queryRaw<ReviewRow[]>`SELECT revision, content, confirmed_by AS "confirmedBy", confirmed_at AS "confirmedAt"
      FROM ai_itrade_trade_analysis_review WHERE analysis_id = ${id} AND revision = ${number}`;
    if (rows.length !== 1) throw new NotFoundException();
    return this.reviewVersion(rows[0], suggestion);
  }
  private async detailInScope(scope: BusinessScope, recordId: string, id: string): Promise<AnalysisDetail> {
    const row = await this.row(scope, recordId, id), source = await this.source(scope, recordId, row.sourceRevision), suggestion = this.suggestion(row, source);
    const review = row.reviewRevision ? await this.savedReview(scope, id, row.reviewRevision, suggestion) : null;
    return { analysis: this.summary(row, scope), source: { revision: source.revision, draft: source.draft }, suggestion, review,
      ...(row.traceId ? { traceId: row.traceId } : {}) };
  }
  private async reconcile(request: ClientRequest, prepared: Prepared): Promise<AnalysisDetail> {
    const { row, context, source } = prepared;
    let result: AnalysisModelResult;
    try { result = row.runId ? await this.model.read(context, row.runId, row.promptVersion) : await this.model.submit(context, prepared.input, row.promptVersion); }
    catch (error) {
      if (error instanceof HttpException && [401, 403, 404, 409, 410, 429].includes(error.getStatus())) throw new HttpException({ code: "TRADE_MODEL_REJECTED" }, error.getStatus());
      throw unavailable();
    }
    if (!result || !validId(result.runId) || !["queued", "running", "succeeded", "failed"].includes(result.status)
      || result.promptVersion !== row.promptVersion || (row.runId !== null && result.runId !== row.runId)
      || (result.traceId !== undefined && !validId(result.traceId))) throw unavailable();
    result = Object.freeze({ runId: result.runId, status: result.status, promptVersion: result.promptVersion, text: result.text, traceId: result.traceId });
    let suggestion: AnalysisSuggestion | null = null, parseError: "ANALYSIS_OUTPUT_INVALID" | null = null;
    if (result.status === "succeeded") {
      try { suggestion = parseAnalysisOutput(result.text!, source.draft.text, analysisDocumentType(source.draft.documentType), row.promptVersion); }
      catch { parseError = "ANALYSIS_OUTPUT_INVALID"; }
    }
    return this.access.run(request, "operate", this.selection({ enterpriseId: row.enterpriseId }, row.recordId, "settle"), async scope => {
      if (scope.projectId !== context.projectId || scope.workspaceId !== context.workspaceId || scope.memberId !== context.memberId) throw conflict();
      const current = await this.row(scope, row.recordId, row.id);
      if (current.idempotencyKey !== row.idempotencyKey || current.sourceRevision !== row.sourceRevision || current.requesterMemberId !== scope.memberId
        || current.workspaceId !== context.workspaceId || (current.runId !== null && current.runId !== result.runId)) throw conflict();
      const savedSource = await this.source(scope, row.recordId, row.sourceRevision);
      if (JSON.stringify(savedSource.draft) !== JSON.stringify(source.draft)) throw conflict();
      if (current.suggestion !== null || current.parseErrorCode) {
        // The original owner may expose its terminal Trace after the first successful read.
        // Bind that exact Trace once without ever replacing saved output or human versions.
        if (!current.traceId && result.traceId && (result.status === "succeeded" || result.status === "failed")) {
          const bound = await scope.tx.$executeRaw`UPDATE ai_itrade_trade_analysis SET trace_id = ${result.traceId}, updated_at = CURRENT_TIMESTAMP
            WHERE id = ${row.id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}
              AND record_id = ${row.recordId} AND ai_run_id = ${result.runId} AND trace_id IS NULL`;
          if (bound !== 0 && bound !== 1) throw unavailable();
        }
        return this.detailInScope(scope, row.recordId, row.id);
      }
      const count = await scope.tx.$executeRaw`UPDATE ai_itrade_trade_analysis SET ai_run_id = ${result.runId},
        trace_id = COALESCE(trace_id, ${result.status === "succeeded" || result.status === "failed" ? result.traceId ?? null : null}),
        suggestion = COALESCE(suggestion, ${suggestion ? JSON.stringify(suggestion) : null}::jsonb),
        parse_error_code = COALESCE(parse_error_code, ${parseError}), updated_at = CURRENT_TIMESTAMP
        WHERE id = ${row.id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${row.recordId}
          AND requester_member_id = ${scope.memberId} AND source_revision = ${row.sourceRevision}
          AND (ai_run_id IS NULL OR ai_run_id = ${result.runId}) AND suggestion IS NULL AND parse_error_code IS NULL`;
      // A simultaneous refresh can have settled first. Re-read only the identical binding; never overwrite it.
      if (count !== 0 && count !== 1) throw unavailable();
      const settled = await this.row(scope, row.recordId, row.id);
      if (settled.runId !== result.runId) throw conflict();
      return this.detailInScope(scope, row.recordId, row.id);
    });
  }
}
