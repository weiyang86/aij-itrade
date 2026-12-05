import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type BusinessScope, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { enterpriseSelection, identifier } from "../trade-documents/dto";
import type { TradeDraft, TradeStep } from "../trade-documents/types";
import { validTradeModelText } from "../trade-documents/text-limits";
import { ITRADE_TRADE_DOCUMENT_WRITER, type TradeDocumentWriter } from "./documents.port";
import { ITRADE_TRADE_MODEL, TRADE_RECOGNITION_PROMPT_VERSION, TRADE_RECOGNITION_V2_PROMPT_VERSION, type TradeModelContext, type TradeModelInput, type TradeModelPort, type TradeModelResult } from "./model.port";
import { parseRecognitionQuery, parseReview, parseSubmit, type RecognitionDetail, type RecognitionPage, type RecognitionSummary } from "./recognition.dto";
import { parseRecognitionOutput, recognitionType, type RecognitionReview, type RecognitionSuggestion } from "./recognition-output";

type Stored = Omit<RecognitionSummary, "createdAt" | "updatedAt" | "requestedByCurrentMember"> & {
  workspaceId: string; requesterMemberId: string; idempotencyKey: string;
  suggestion: RecognitionSuggestion | null; review: RecognitionReview | null; reviewerMemberId: string | null;
  traceId: string | null; createdAt: Date | string; updatedAt: Date | string;
};
type Source = { revision: number; currentRevision: number; draft: TradeDraft; step: TradeStep };
type Prepared = { context: TradeModelContext; row: Stored; source: Source; input: TradeModelInput };
const unavailable = () => new ServiceUnavailableException({ code: "TRADE_RECOGNITION_UNAVAILABLE" });
const conflict = () => new ConflictException({ code: "VERSION_CONFLICT", message: "Source revision or recognition binding changed; keep your input and reload" });
const one = (count: number) => { if (count !== 1) throw unavailable(); };
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const iso = (value: Date | string) => new Date(value).toISOString();
const columns = Prisma.sql`g.id, g.record_id AS "recordId", g.enterprise_id AS "enterpriseId", g.workspace_id AS "workspaceId",
  g.source_revision AS "sourceRevision", (d.revision = g.source_revision) AS "sourceIsCurrent",
  g.requester_member_id AS "requesterMemberId", g.idempotency_key AS "idempotencyKey", g.ai_run_id AS "runId",
  ar.status, g.prompt_version AS "promptVersion", g.suggestion, g.parse_error_code AS "parseErrorCode",
  g.review, g.reviewed_revision AS "reviewedRevision", g.reviewer_member_id AS "reviewerMemberId", g.trace_id AS "traceId",
  g.created_at AS "createdAt", g.updated_at AS "updatedAt"`;
function visible(scope: BusinessScope) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id = ${scope.memberId}
      OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.project_id = r.project_id
        AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;
}
const joins = Prisma.sql`FROM ai_itrade_trade_recognition g
  JOIN ai_itrade_scoped_record r ON r.id = g.record_id AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id
  JOIN ai_itrade_trade_document d ON d.record_id = r.id
  LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
    AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id
    AND ((g.prompt_version = 'itrade-trade-recognition/v1' AND ar.agent_code = 'itrade-trade-recognition-v1')
      OR (g.prompt_version = 'itrade-trade-recognition/v2' AND ar.agent_code = 'itrade-trade-recognition-v2'))`;

/** Short BusinessAccess transactions surround the original model owner; no model I/O under record locks. */
@Injectable()
export class TradeRecognitionService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess,
    @Inject(ITRADE_TRADE_MODEL) private readonly model: TradeModelPort,
    @Inject(ITRADE_TRADE_DOCUMENT_WRITER) private readonly documents: TradeDocumentWriter,
    @Optional() @Inject("ITRADE_RECOGNITION_NOTIFIER") private readonly notifier?: {
      request(scope: BusinessScope, recognitionId: string, correlationId?: string): Promise<void>;
    }) {}

  private selection(input: unknown, recordId: string, event: string) {
    return { enterpriseId: enterpriseSelection(input), recordId, kind: "trade-document" as const, event: "trade-document.recognition-" + event };
  }
  async submit(request: ClientRequest, recordId: string, input: unknown): Promise<RecognitionDetail> {
    identifier(recordId);
    const prepared = await this.access.run(request, "operate", this.selection(input, recordId, "request"), async scope => {
      const body = parseSubmit(input), source = await this.source(scope, recordId);
      if (source.revision !== body.expectedRevision) throw conflict();
      this.assertSource(source);
      // Scope the client key independently of source revision, then reject source changes on reuse.
      const key = createHash("sha256").update(JSON.stringify([scope.projectId, scope.enterpriseId, scope.workspaceId, recordId, scope.memberId, body.idempotencyKey])).digest("hex");
      const count = await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_recognition
        (id, project_id, enterprise_id, workspace_id, record_id, source_revision, requester_member_id, idempotency_key, prompt_version, created_at, updated_at)
        VALUES (${randomUUID()}, ${scope.projectId}, ${scope.enterpriseId}, ${scope.workspaceId}, ${recordId}, ${source.revision},
          ${scope.memberId}, ${key}, ${TRADE_RECOGNITION_V2_PROMPT_VERSION}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT (idempotency_key) DO NOTHING`;
      if (count !== 0 && count !== 1) throw unavailable();
      const rows = await scope.tx.$queryRaw<{ id: string }[]>`SELECT id FROM ai_itrade_trade_recognition
        WHERE idempotency_key = ${key} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${recordId}`;
      if (rows.length !== 1) throw unavailable();
      const row = await this.row(scope, recordId, rows[0].id);
      if (row.idempotencyKey !== key || row.sourceRevision !== source.revision || row.requesterMemberId !== scope.memberId || row.workspaceId !== scope.workspaceId) throw conflict();
      return this.prepare(request, scope, row, source);
    });
    return this.reconcile(request, prepared);
  }

  async refresh(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<RecognitionDetail> {
    identifier(recordId); identifier(id);
    const prepared = await this.access.run(request, "operate", this.selection(input, recordId, "refresh"), async scope => {
      parseRecognitionQuery(input);
      const row = await this.row(scope, recordId, id);
      if (row.requesterMemberId !== scope.memberId || row.workspaceId !== scope.workspaceId) throw new ForbiddenException();
      const source = await this.source(scope, recordId, row.sourceRevision);
      // A stale bound Run may still be read, but an unbound stale request cannot admit model work.
      if (!row.runId && source.currentRevision !== source.revision) throw conflict();
      return this.prepare(request, scope, row, source);
    });
    return this.reconcile(request, prepared);
  }

  list(request: ClientRequest, recordId: string, input: unknown): Promise<RecognitionPage> {
    identifier(recordId);
    return this.access.run(request, "view", this.selection(input, recordId, "list"), async scope => {
      const { page, pageSize } = parseRecognitionQuery(input, true);
      await this.source(scope, recordId);
      const counts = await scope.tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT count(*) AS total ${joins}
        WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId}`);
      const rows = await scope.tx.$queryRaw<Stored[]>(Prisma.sql`SELECT ${columns} ${joins}
        WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId}
        ORDER BY g.created_at DESC, g.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
      return { items: rows.map(row => this.summary(row, scope)), total: Number(counts[0]?.total ?? 0), page, pageSize };
    });
  }

  detail(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<RecognitionDetail> {
    identifier(recordId); identifier(id);
    return this.access.run(request, "view", this.selection(input, recordId, "read"), async scope => {
      parseRecognitionQuery(input);
      return this.detailInScope(scope, recordId, id);
    });
  }

  review(request: ClientRequest, recordId: string, id: string, input: unknown) {
    identifier(recordId); identifier(id);
    return this.access.run(request, "operate", this.selection(input, recordId, "review"), async scope => {
      const body = parseReview(input), row = await this.row(scope, recordId, id);
      const source = await this.source(scope, recordId, row.sourceRevision);
      if (body.expectedRevision !== source.currentRevision || source.revision !== source.currentRevision || row.reviewedRevision !== null) throw conflict();
      if (!row.runId || row.status !== "succeeded" || !row.suggestion || row.parseErrorCode) throw new ConflictException({ code: "RECOGNITION_NOT_READY" });
      // The original owner validates and appends the version in THIS transaction; audit and binding commit together.
      const document = await this.documents.appendReviewedVersion(scope, recordId, { expectedRevision: body.expectedRevision,
        draft: { documentType: body.review.documentType, text: source.draft.text,
          fields: body.review.fields.map(field => ({ ...field, provenance: "manual" as const })) }, step: source.step });
      if (document.id !== recordId || document.enterpriseId !== scope.enterpriseId || document.revision !== source.revision + 1) throw unavailable();
      one(await scope.tx.$executeRaw`UPDATE ai_itrade_trade_recognition SET review = ${JSON.stringify(body.review)}::jsonb,
        reviewed_revision = ${document.revision}, reviewer_member_id = ${scope.memberId}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${recordId}
          AND source_revision = ${source.revision} AND reviewed_revision IS NULL AND ai_run_id = ${row.runId}`);
      // The existing notification owner commits its intent in this same business transaction.
      // It owns outbox/job/delivery; no message is inserted here and no delivery success is claimed.
      await this.notifier?.request(scope, id, request.correlationId);
      return { ...await this.detailInScope(scope, recordId, id), document };
    });
  }

  private async source(scope: BusinessScope, recordId: string, revision?: number): Promise<Source> {
    const rows = await scope.tx.$queryRaw<Source[]>(Prisma.sql`SELECT v.revision, d.revision AS "currentRevision", v.draft, v.step
      FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id = d.record_id
      JOIN ai_itrade_trade_document_version v ON v.record_id = d.record_id AND v.revision = ${revision === undefined ? Prisma.sql`d.revision` : Prisma.sql`${revision}`}
      WHERE ${visible(scope)} AND r.id = ${recordId}`);
    if (rows.length !== 1) throw new NotFoundException();
    return rows[0];
  }
  private assertSource(source: Source) {
    try { recognitionType(source.draft.documentType); } catch { throw new BadRequestException({ code: "RECOGNITION_TYPE_UNSUPPORTED" }); }
    if (typeof source.draft.text !== "string" || !source.draft.text.trim()) {
      throw new BadRequestException({ code: "RECOGNITION_SOURCE_TEXT_REQUIRED", message: "Save source text first; file attachment does not perform OCR" });
    }
    if (!validTradeModelText(source.draft.text)) {
      throw new BadRequestException({ code: "RECOGNITION_SOURCE_TEXT_TOO_LONG", message: "Saved text exceeds 60000 UTF-16 units or 180000 UTF-8 bytes, or is malformed; no source was truncated" });
    }
  }
  private prepare(request: ClientRequest, scope: BusinessScope, row: Stored, source: Source): Prepared {
    this.assertSource(source);
    if (![TRADE_RECOGNITION_PROMPT_VERSION, TRADE_RECOGNITION_V2_PROMPT_VERSION].includes(row.promptVersion) || row.workspaceId !== scope.workspaceId || row.requesterMemberId !== scope.memberId) throw conflict();
    const context = Object.freeze({ projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId,
      ...(typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId) ? { correlationId: request.correlationId } : {}) });
    return { context, row, source, input: Object.freeze({ idempotencyKey: row.idempotencyKey,
      input: Object.freeze({ documentType: recognitionType(source.draft.documentType), text: source.draft.text }) }) };
  }
  private async row(scope: BusinessScope, recordId: string, id: string): Promise<Stored> {
    const rows = await scope.tx.$queryRaw<Stored[]>(Prisma.sql`SELECT ${columns} ${joins}
      WHERE ${visible(scope)} AND g.workspace_id = ${scope.workspaceId} AND g.record_id = ${recordId} AND g.id = ${id}`);
    if (rows.length !== 1) throw new NotFoundException();
    this.summary(rows[0], scope);
    return rows[0];
  }
  private summary(row: Stored, scope: BusinessScope): RecognitionSummary {
    if (![TRADE_RECOGNITION_PROMPT_VERSION, TRADE_RECOGNITION_V2_PROMPT_VERSION].includes(row.promptVersion) || (row.runId && !["queued", "running", "succeeded", "failed", "unknown"].includes(row.status ?? ""))) throw unavailable();
    return { id: row.id, recordId: row.recordId, enterpriseId: row.enterpriseId, sourceRevision: row.sourceRevision,
      sourceIsCurrent: row.sourceIsCurrent, requestedByCurrentMember: row.requesterMemberId === scope.memberId,
      runId: row.runId, status: row.status, promptVersion: row.promptVersion, parseErrorCode: row.parseErrorCode,
      reviewedRevision: row.reviewedRevision, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
  }
  private async detailInScope(scope: BusinessScope, recordId: string, id: string): Promise<RecognitionDetail> {
    const row = await this.row(scope, recordId, id);
    return { recognition: this.summary(row, scope), suggestion: row.suggestion, review: row.review, reviewerMemberId: row.reviewerMemberId,
      ...(row.traceId ? { traceId: row.traceId } : {}) };
  }
  private async reconcile(request: ClientRequest, prepared: Prepared): Promise<RecognitionDetail> {
    const { row, context, source } = prepared;
    // Even failed/unknown runs are read by their existing ID; never auto-create a new paid request.
    let result: TradeModelResult;
    try { result = row.runId ? await this.model.read(context, row.runId, row.promptVersion) : await this.model.submit(context, prepared.input, row.promptVersion); }
    catch (error) {
      if (error instanceof HttpException) {
        const response = error.getResponse();
        const code = typeof response === "object" && response !== null && "code" in response ? response.code : undefined;
        // Only the frozen adapter codes cross this business boundary. Keep the
        // owner's HTTP status, never its arbitrary message/body or provider data.
        if (code === "MODEL_CONTEXT_LIMIT" || code === "MODEL_BUDGET_EXHAUSTED" || code === "MODEL_REQUEST_LIMIT_REACHED") {
          throw new HttpException({ code: code === "MODEL_CONTEXT_LIMIT" ? "TRADE_RECOGNITION_CONTEXT_LIMIT" : code === "MODEL_REQUEST_LIMIT_REACHED" ? "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED" : "TRADE_RECOGNITION_LIMIT_REACHED" }, error.getStatus());
        }
      }
      if (error instanceof HttpException && [401, 403, 404, 409, 410, 429].includes(error.getStatus())) {
        throw new HttpException({ code: "TRADE_MODEL_REJECTED" }, error.getStatus());
      }
      throw unavailable();
    }
    // Retain a bounded business snapshot only, never a mutable provider object or cost ledger.
    if (!result || !validId(result.runId) || !["queued", "running", "succeeded", "failed"].includes(result.status)
      || result.promptVersion !== row.promptVersion || (row.runId !== null && result.runId !== row.runId)
      || (result.traceId !== undefined && !validId(result.traceId))) throw unavailable();
    result = Object.freeze({ runId: result.runId, status: result.status, promptVersion: result.promptVersion, text: result.text, traceId: result.traceId });
    let suggestion: RecognitionSuggestion | null = null, parseError: "RECOGNITION_OUTPUT_INVALID" | null = null;
    if (result.status === "succeeded") {
      try { suggestion = parseRecognitionOutput(result.text!, source.draft.text, recognitionType(source.draft.documentType)); }
      catch { parseError = "RECOGNITION_OUTPUT_INVALID"; }
    }
    return this.access.run(request, "operate", this.selection({ enterpriseId: row.enterpriseId }, row.recordId, "settle"), async scope => {
      if (scope.projectId !== context.projectId || scope.workspaceId !== context.workspaceId || scope.memberId !== context.memberId) throw conflict();
      const current = await this.row(scope, row.recordId, row.id);
      if (current.idempotencyKey !== row.idempotencyKey || current.sourceRevision !== row.sourceRevision
        || current.requesterMemberId !== scope.memberId || current.workspaceId !== context.workspaceId
        || (current.runId !== null && current.runId !== result.runId)) throw conflict();
      // Original source stays immutable. Late output never changes the current document or human review.
      const savedSource = await this.source(scope, row.recordId, row.sourceRevision);
      if (savedSource.draft.text !== source.draft.text || savedSource.draft.documentType !== source.draft.documentType) throw conflict();
      if (current.suggestion || current.parseErrorCode) return this.detailInScope(scope, row.recordId, row.id);
      one(await scope.tx.$executeRaw`UPDATE ai_itrade_trade_recognition SET ai_run_id = ${result.runId},
        trace_id = COALESCE(trace_id, ${result.status === "succeeded" || result.status === "failed" ? result.traceId ?? null : null}),
        suggestion = COALESCE(suggestion, ${suggestion ? JSON.stringify(suggestion) : null}::jsonb),
        parse_error_code = COALESCE(parse_error_code, ${parseError}), updated_at = CURRENT_TIMESTAMP
        WHERE id = ${row.id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${row.recordId}
          AND requester_member_id = ${scope.memberId} AND source_revision = ${row.sourceRevision}
          AND (ai_run_id IS NULL OR ai_run_id = ${result.runId}) AND suggestion IS NULL AND parse_error_code IS NULL`);
      return this.detailInScope(scope, row.recordId, row.id);
    });
  }
}
