import { ConflictException, HttpException, Inject, Injectable, Optional, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { MarketingModelContext } from "../marketing-generation/model.port";
import { CreateQuestionDto, QuestionEnterpriseDto, questionInput, QuestionListDto, questionRecordId } from "./business-questions.dto";
import { ITRADE_BUSINESS_ACCESS, ITRADE_BUSINESS_QUESTION_MODEL, ITRADE_QUESTION_SNAPSHOT, QUESTION_AGENT_CODE, QUESTION_PROMPT_VERSION,
  type BusinessScope, type QuestionBusinessAccessPort, type QuestionEvent, type QuestionModelInput, type QuestionModelPort,
  type QuestionModelResult, type QuestionSelection, type QuestionSnapshotPort } from "./ports";
import { decisionAnswer, decisionSnapshot, questionAnswer, questionModelProjection, questionSnapshot } from "./question-validation";
import { QUESTIONS, QUESTION_IDS, type QuestionSnapshot, type QuestionDetail, type QuestionPage, type QuestionStatus } from "./types";
import { DECISIONS, DECISION_IDS, isDecisionId, type DecisionDetail, type DecisionId, type DecisionPage, type DecisionSnapshot, type SavedAnswer, type SavedDetail, type SavedQuestionId, type SavedSnapshot, type SavedSummary } from "./decision-types";
import { DECISION_AGENT_CODE, DECISION_PROMPT_VERSION, ITRADE_ANALYSIS_DECISION_MODEL, type DecisionModelInput, type DecisionModelPort } from "./ports";
import { decisionInput } from "../analysis-decisions/analysis-decisions.dto";
import { renderDecisionWord } from "../analysis-decisions/word-renderer";

const definitions = { ...QUESTIONS, ...DECISIONS };
const binding = (id: SavedQuestionId) => isDecisionId(id)
  ? { agent: DECISION_AGENT_CODE, prompt: DECISION_PROMPT_VERSION } : { agent: QUESTION_AGENT_CODE, prompt: QUESTION_PROMPT_VERSION };
type Stored = Omit<SavedSummary, "title" | "days" | "createdAt" | "updatedAt"> & {
  projectId: string; workspaceId: string; memberId: string; idempotencyKey: string; promptVersion: string;
  snapshot: unknown; answer: unknown; createdAt: Date | string; updatedAt: Date | string;
};
type Prepared = { id: string; row: Stored; snapshot: SavedSnapshot; context: MarketingModelContext;
  input: Readonly<{ idempotencyKey: string; input: Readonly<{ questionId: SavedQuestionId; questionText: string; snapshotJson: string }> }> };
const unavailable = () => new ServiceUnavailableException({ code: "QUESTION_UNAVAILABLE" });
const conflict = () => new ConflictException({ code: "QUESTION_REQUEST_CONFLICT", message: "Request key or original Run binding differs; keep your input and use another key" });
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const one = (count: number) => { if (count !== 1) throw unavailable(); };
const columns = Prisma.sql`q.record_id AS id, q.project_id AS "projectId", q.enterprise_id AS "enterpriseId", q.workspace_id AS "workspaceId",
  q.member_id AS "memberId", q.question_id AS "questionId", q.idempotency_key AS "idempotencyKey", q.prompt_version AS "promptVersion",
  q.status, q.ai_run_id AS "runId", q.trace_id AS "traceId", q.error_code AS "errorCode", q.snapshot, q.answer,
  q.created_at AS "createdAt", q.updated_at AS "updatedAt"`;
const joins = Prisma.sql`FROM ai_itrade_business_question q JOIN ai_itrade_scoped_record r ON r.id = q.record_id
  AND r.project_id = q.project_id AND r.enterprise_id = q.enterprise_id
  JOIN ai_itrade_enterprise e ON e.id = q.enterprise_id AND e.project_id = q.project_id AND e.workspace_id = q.workspace_id`;
function own(scope: BusinessScope) {
  // No role-wide branch and no Assignment branch: even another administrator cannot read this answer.
  return Prisma.sql`q.project_id = ${scope.projectId} AND q.enterprise_id = ${scope.enterpriseId} AND q.workspace_id = ${scope.workspaceId}
    AND q.member_id = ${scope.memberId} AND r.owner_member_id = ${scope.memberId}
    AND r.kind = 'business-question' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND e.status = 'active' AND e.synthetic = ${scope.synthetic}`;
}

/** Business snapshots only. Gate, overview and original AI owners retain authorization/metrics/execution/cost truth. */
@Injectable()
export class BusinessQuestionsService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: QuestionBusinessAccessPort,
    @Inject(ITRADE_QUESTION_SNAPSHOT) private readonly snapshots: QuestionSnapshotPort,
    @Inject(ITRADE_BUSINESS_QUESTION_MODEL) private readonly model: QuestionModelPort,
    @Optional() @Inject(ITRADE_ANALYSIS_DECISION_MODEL) private readonly decisionModel?: DecisionModelPort) {}

  private selection(enterpriseId: string, event: QuestionEvent, recordId?: string): QuestionSelection {
    return { enterpriseId, kind: "business-question", event: `business-question.${event}`,
      ...(recordId ? { recordId } : {}), ...(event === "create" ? { create: true } : {}) };
  }

  async create(request: ClientRequest, input: unknown): Promise<QuestionDetail> {
    return this.createSaved(request, questionInput(CreateQuestionDto, input), false) as Promise<QuestionDetail>;
  }

  createDecision(request: ClientRequest, input: unknown): Promise<DecisionDetail> {
    const body = decisionInput(input);
    return this.createSaved(request, { enterpriseId: body.enterpriseId, requestKey: body.requestKey, questionId: `d${body.days}` as DecisionId }, true) as Promise<DecisionDetail>;
  }

  private async createSaved(request: ClientRequest, body: { enterpriseId: string; requestKey: string; questionId: SavedQuestionId }, decision: boolean): Promise<SavedDetail> {
    const prepared = await this.access.run(request, "operate", this.selection(body.enterpriseId, "create"), async scope => {
      // Deliberately excludes asOf and questionId: same key binds the first snapshot, and a changed question conflicts.
      const key = createHash("sha256").update(JSON.stringify([scope.projectId, scope.enterpriseId, scope.memberId, body.requestKey])).digest("hex");
      await scope.tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended(${"business-question:" + key}, 0))`;
      const existing = await scope.tx.$queryRaw<{ id: string }[]>`SELECT record_id AS id FROM ai_itrade_business_question
        WHERE idempotency_key = ${key} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}
          AND workspace_id = ${scope.workspaceId} AND member_id = ${scope.memberId}`;
      if (existing.length > 1) throw unavailable();
      let row: Stored;
      if (existing.length) {
        row = await this.row(scope, existing[0].id);
        if (row.questionId !== body.questionId || row.idempotencyKey !== key) throw conflict();
      } else {
        const snapshot = await this.readSnapshot(scope, body.questionId);
        if (snapshot.synthetic !== scope.synthetic || snapshot.recordVisibility !== scope.recordVisibility) throw unavailable();
        await this.assertSnapshot(scope, body.questionId, snapshot);
        questionModelProjection(snapshot); // Reject oversized facts before persisting or invoking a paid model.
        const id = randomUUID(), title = definitions[body.questionId].title;
        one(await scope.tx.$executeRaw`INSERT INTO ai_itrade_scoped_record
          (id, project_id, enterprise_id, source_key, kind, title, source_ref, owner_member_id, synthetic, status, created_at, updated_at)
          VALUES (${id}, ${scope.projectId}, ${scope.enterpriseId}, ${"business-question:" + id}, 'business-question', ${title},
            ${"urn:ai-itrade:business-question:" + id}, ${scope.memberId}, ${scope.synthetic}, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
        const status = snapshot.metrics.every(m => m.value === 0) ? "empty" : "queued";
        one(await scope.tx.$executeRaw`INSERT INTO ai_itrade_business_question
          (record_id, project_id, enterprise_id, workspace_id, member_id, question_id, idempotency_key, prompt_version, snapshot, status, created_at, updated_at)
          VALUES (${id}, ${scope.projectId}, ${scope.enterpriseId}, ${scope.workspaceId}, ${scope.memberId}, ${body.questionId},
            ${key}, ${binding(body.questionId).prompt}, ${JSON.stringify(snapshot)}::jsonb, ${status}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
        row = await this.row(scope, id, decision);
      }
      return this.prepare(request, scope, row);
    });
    // Top-level prepared.id above satisfies the original Gate's self-owned parent post-check.
    // This await begins only AFTER the original transaction/audit committed and released every lock.
    const recover = decision && prepared.row.status === "failed" && ["MODEL_OUTCOME_UNCERTAIN", "QUESTION_OUTPUT_INVALID"].includes(prepared.row.errorCode ?? "");
    if (["empty", "succeeded", "failed"].includes(prepared.row.status) && !recover) return this.detailSaved(request, prepared.id, { enterpriseId: body.enterpriseId }, decision);
    return this.reconcile(request, prepared);
  }

  async list(request: ClientRequest, input: unknown): Promise<QuestionPage> {
    return this.listSaved(request, input, false) as Promise<QuestionPage>;
  }

  listDecisions(request: ClientRequest, input: unknown): Promise<DecisionPage> {
    return this.listSaved(request, input, true) as Promise<DecisionPage>;
  }

  private async listSaved(request: ClientRequest, input: unknown, decision: boolean) {
    const q = questionInput(QuestionListDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "list"), async scope => {
      const [page] = await scope.tx.$queryRaw<{ total: number; ids: string[] }[]>(Prisma.sql`
        WITH visible AS (SELECT q.record_id AS id, q.created_at ${joins} WHERE ${own(scope)} AND q.question_id IN (${Prisma.join(decision ? DECISION_IDS : QUESTION_IDS)}))
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p.id ORDER BY p.created_at DESC, p.id DESC), '[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY created_at DESC, id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS ids`);
      if (!page || !Number.isSafeInteger(page.total) || page.total < 0 || !Array.isArray(page.ids) || page.ids.length > q.pageSize) throw unavailable();
      const items: SavedSummary[] = [];
      for (const id of page.ids) {
        const row = await this.row(scope, id, decision);
        await this.saved(scope, row); // A single revoked saved source rejects the entire page, preserving the real total.
        items.push(this.summary(row));
      }
      return { items, total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<QuestionDetail> {
    return this.detailSaved(request, id, input, false) as Promise<QuestionDetail>;
  }

  decisionDetail(request: ClientRequest, id: string, input: unknown): Promise<DecisionDetail> {
    return this.detailSaved(request, id, input, true) as Promise<DecisionDetail>;
  }

  private detailSaved(request: ClientRequest, id: string, input: unknown, decision: boolean): Promise<SavedDetail> {
    questionRecordId(id);
    const q = questionInput(QuestionEnterpriseDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, "read", id), async scope => this.detailInScope(scope, await this.row(scope, id, decision)));
  }

  refresh(request: ClientRequest, id: string, input: unknown): Promise<QuestionDetail> {
    return this.refreshSaved(request, id, input, false) as Promise<QuestionDetail>;
  }

  refreshDecision(request: ClientRequest, id: string, input: unknown): Promise<DecisionDetail> {
    return this.refreshSaved(request, id, input, true) as Promise<DecisionDetail>;
  }

  private async refreshSaved(request: ClientRequest, id: string, input: unknown, decision: boolean): Promise<SavedDetail> {
    questionRecordId(id);
    const q = questionInput(QuestionEnterpriseDto, input);
    const prepared = await this.access.run(request, "operate", this.selection(q.enterpriseId, "refresh", id), async scope =>
      this.prepare(request, scope, await this.row(scope, id, decision)));
    if (prepared.row.status === "empty") return this.detailSaved(request, id, q, decision);
    return this.reconcile(request, prepared);
  }

  export(request: ClientRequest, id: string, input: unknown): Promise<{ bytes: Buffer; originalName: string }> {
    questionRecordId(id);
    const q = questionInput(QuestionEnterpriseDto, input);
    return this.access.run(request, "export", this.selection(q.enterpriseId, "export", id), async scope => {
      const detail = await this.detailInScope(scope, await this.row(scope, id, false));
      return { originalName: "business-question.json", bytes: Buffer.from(JSON.stringify({
        format: "ai-itrade-business-question/v1", exportedAt: new Date().toISOString(), ...detail,
      }), "utf8") };
    });
  }

  wordDecision(request: ClientRequest, id: string, input: unknown): Promise<{ bytes: Buffer; originalName: string }> {
    questionRecordId(id);
    const q = questionInput(QuestionEnterpriseDto, input);
    return this.access.run(request, "export", this.selection(q.enterpriseId, "export", id), async scope => {
      const detail = await this.detailInScope(scope, await this.row(scope, id, true)) as DecisionDetail;
      if (!["succeeded", "empty"].includes(detail.question.status)) throw new ConflictException({ code: "DECISION_REPORT_NOT_READY" });
      const bytes = await renderDecisionWord(detail);
      await this.assertSnapshot(scope, detail.question.questionId, detail.snapshot);
      return { bytes, originalName: `analysis-decision-${id}.docx` };
    });
  }

  private async row(scope: BusinessScope, id: string, decision?: boolean): Promise<Stored> {
    const rows = await scope.tx.$queryRaw<Stored[]>(Prisma.sql`SELECT ${columns} ${joins}
      WHERE q.record_id = ${id} AND ${own(scope)} FOR UPDATE OF r, q`);
    if (rows.length !== 1) throw new NotFoundException("Business question unavailable");
    const row = rows[0];
    if (decision !== undefined && isDecisionId(row.questionId) !== decision) throw new NotFoundException("Business question unavailable");
    if (!Object.hasOwn(definitions, row.questionId) || row.promptVersion !== binding(row.questionId).prompt
      || row.projectId !== scope.projectId || row.enterpriseId !== scope.enterpriseId || row.workspaceId !== scope.workspaceId || row.memberId !== scope.memberId
      || !/^[a-f0-9]{64}$(?![\s\S])/.test(row.idempotencyKey)
      || !["queued", "running", "succeeded", "failed", "empty"].includes(row.status)
      || (row.runId !== null && !validId(row.runId)) || (row.traceId !== null && (!validId(row.traceId) || row.runId === null))
      || (row.errorCode !== null && !["MODEL_FAILED", "MODEL_OUTCOME_UNCERTAIN", "QUESTION_OUTPUT_INVALID"].includes(row.errorCode))) throw unavailable();
    return row;
  }

  private async saved(scope: BusinessScope, row: Stored): Promise<{ snapshot: SavedSnapshot; answer: SavedAnswer | null }> {
    const snapshot = isDecisionId(row.questionId) ? decisionSnapshot(row.snapshot, row.questionId, scope.enterpriseId)
      : questionSnapshot(row.snapshot, row.questionId, scope.enterpriseId);
    if (snapshot.synthetic !== scope.synthetic) throw unavailable();
    await this.assertSnapshot(scope, row.questionId, snapshot);
    let answer: SavedAnswer | null = null;
    if (row.answer !== null) {
      try { answer = this.answer(row.answer, row.questionId, snapshot); } catch { throw unavailable(); }
    }
    if ((row.status === "succeeded") !== (answer !== null) || (row.status === "succeeded" && (!row.runId || row.errorCode))
      || (row.status === "empty" && (row.runId !== null || row.traceId !== null || snapshot.metrics.some(m => m.value !== 0)))
      || (["queued", "running", "empty"].includes(row.status) && row.errorCode !== null)
      || (row.status === "failed" && (!row.runId || !row.errorCode))) throw unavailable();
    return { snapshot, answer };
  }

  private summary(row: Stored): SavedSummary {
    const def = definitions[row.questionId];
    return { id: row.id, enterpriseId: row.enterpriseId, questionId: row.questionId, title: def.title, days: def.days, status: row.status,
      runId: row.runId, traceId: row.traceId, errorCode: row.errorCode, createdAt: new Date(row.createdAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString() };
  }

  private async detailInScope(scope: BusinessScope, row: Stored): Promise<SavedDetail> {
    const saved = await this.saved(scope, row);
    return { question: this.summary(row), ...saved } as SavedDetail;
  }

  private async readSnapshot(scope: BusinessScope, id: SavedQuestionId): Promise<SavedSnapshot> {
    if (isDecisionId(id)) {
      if (!this.snapshots.readDecision) throw unavailable();
      return decisionSnapshot(await this.snapshots.readDecision(scope, id), id, scope.enterpriseId);
    }
    return questionSnapshot(await this.snapshots.read(scope, id), id, scope.enterpriseId);
  }

  private assertSnapshot(scope: BusinessScope, id: SavedQuestionId, snapshot: SavedSnapshot): Promise<void> {
    if (isDecisionId(id)) {
      if (!this.snapshots.assertDecision) throw unavailable();
      return this.snapshots.assertDecision(scope, snapshot as DecisionSnapshot);
    }
    return this.snapshots.assert(scope, snapshot as QuestionSnapshot);
  }

  private answer(value: unknown, id: SavedQuestionId, snapshot: SavedSnapshot): SavedAnswer {
    return isDecisionId(id) ? decisionAnswer(value, snapshot as DecisionSnapshot) : questionAnswer(value, snapshot as QuestionSnapshot);
  }

  private async prepare(request: ClientRequest, scope: BusinessScope, row: Stored): Promise<Prepared> {
    const { snapshot } = await this.saved(scope, row);
    const context: MarketingModelContext = Object.freeze({ projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId,
      ...(validId(request.correlationId) ? { correlationId: request.correlationId } : {}) });
    return { id: row.id, row, snapshot, context, input: Object.freeze({ idempotencyKey: row.idempotencyKey, input: Object.freeze({
      questionId: row.questionId, questionText: definitions[row.questionId].title, snapshotJson: questionModelProjection(snapshot),
    }) }) };
  }

  private async reconcile(request: ClientRequest, prepared: Prepared): Promise<SavedDetail> {
    const { context, row, snapshot } = prepared;
    let result: QuestionModelResult;
    try {
      if (isDecisionId(row.questionId)) {
        if (!this.decisionModel) throw unavailable();
        result = row.runId ? await this.decisionModel.read(context, row.runId) : await this.decisionModel.submit(context, prepared.input as DecisionModelInput);
      } else result = row.runId ? await this.model.read(context, row.runId) : await this.model.submit(context, prepared.input as QuestionModelInput);
    }
    catch (error) {
      if (error instanceof HttpException && [401, 403, 404, 409, 410, 429].includes(error.getStatus())) {
        throw new HttpException({ code: "MODEL_UNAVAILABLE" }, error.getStatus());
      }
      // Admission survives an uncertain transport; a retry uses the original key and immutable snapshot.
      throw new ServiceUnavailableException({ code: "MODEL_UNAVAILABLE" });
    }
    if (!result || !validId(result.runId) || !["queued", "running", "succeeded", "failed", "unknown"].includes(result.status)
      || result.promptVersion !== binding(row.questionId).prompt || (row.runId !== null && row.runId !== result.runId)
      || (result.traceId !== undefined && !validId(result.traceId))) throw unavailable();
    result = Object.freeze({ runId: result.runId, status: result.status, promptVersion: result.promptVersion,
      text: result.text, traceId: result.traceId, outcomeUncertain: result.outcomeUncertain === true || result.errorCode === "MODEL_OUTCOME_UNKNOWN" });
    // An in-flight/unknown Run can expose an earlier attempt Trace. Bind only the original terminal attempt.
    const traceToBind = !result.outcomeUncertain && ["succeeded", "failed"].includes(result.status) ? result.traceId ?? null : null;
    let answer: SavedAnswer | null = null, errorCode: string | null = null;
    let status: QuestionStatus = result.status === "unknown" || result.outcomeUncertain ? "failed" : result.status;
    if (result.status === "unknown" || result.outcomeUncertain) errorCode = "MODEL_OUTCOME_UNCERTAIN";
    else if (result.status === "failed") errorCode = "MODEL_FAILED";
    else if (result.status === "succeeded") {
      try { answer = this.answer(result.text, row.questionId, snapshot); } catch { status = "failed"; errorCode = "QUESTION_OUTPUT_INVALID"; }
    }
    return this.access.run(request, "operate", this.selection(row.enterpriseId, "settle", row.id), async scope => {
      if (scope.projectId !== context.projectId || scope.workspaceId !== context.workspaceId || scope.memberId !== context.memberId) throw conflict();
      const current = await this.row(scope, row.id, isDecisionId(row.questionId));
      const saved = await this.saved(scope, current);
      if (current.idempotencyKey !== row.idempotencyKey || current.questionId !== row.questionId
        || JSON.stringify(saved.snapshot) !== JSON.stringify(snapshot) || (current.runId !== null && current.runId !== result.runId)
        || (current.traceId !== null && traceToBind !== null && current.traceId !== traceToBind)) throw conflict();
      // Validate original Run/Trace under the original tx; never create or modify AI accounting here.
      const runs = await scope.tx.$queryRaw<{ id: string; status: string }[]>`SELECT ar.id, ar.status FROM ai_agent_run ar
        WHERE ar.id = ${result.runId} AND ar.project_id = ${scope.projectId} AND ar.workspace_id = ${scope.workspaceId}
          AND ar.member_id = ${scope.memberId} AND ar.agent_code = ${binding(row.questionId).agent} FOR SHARE OF ar`;
      if (runs.length !== 1 || (result.status === "succeeded" && runs[0].status !== "succeeded")
        || (result.status === "failed" && !result.outcomeUncertain && runs[0].status !== "failed")) throw conflict();
      if (result.traceId) {
        const traces = await scope.tx.$queryRaw<{ id: string; status: string }[]>`SELECT t.id, t.status FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
          WHERE t.id = ${result.traceId} AND ar.id = ${result.runId} AND ar.project_id = ${scope.projectId}
            AND ar.workspace_id = ${scope.workspaceId} AND ar.member_id = ${scope.memberId} AND ar.agent_code = ${binding(row.questionId).agent}
            AND t.project_id = ${scope.projectId} AND t.capability_code = 'text.generate' FOR SHARE OF ar, t`;
        if (traces.length !== 1 || (result.status === "succeeded" && traces[0].status !== "succeeded")) throw conflict();
      }
      const terminal = current.status === "succeeded" || (current.status === "failed"
        && current.errorCode !== "MODEL_OUTCOME_UNCERTAIN" && current.errorCode !== "QUESTION_OUTPUT_INVALID");
      if (terminal) { answer = saved.answer; status = current.status; errorCode = current.errorCode; }
      else if (current.status === "running" && status === "queued") status = "running";
      one(await scope.tx.$executeRaw`UPDATE ai_itrade_business_question SET ai_run_id = ${result.runId},
        trace_id = COALESCE(trace_id, ${traceToBind}), status = ${status}, answer = ${answer ? JSON.stringify(answer) : null}::jsonb,
        error_code = ${errorCode}, updated_at = CURRENT_TIMESTAMP
        WHERE record_id = ${row.id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}
          AND workspace_id = ${scope.workspaceId} AND member_id = ${scope.memberId}
          AND (ai_run_id IS NULL OR ai_run_id = ${result.runId})`);
      await this.assertSnapshot(scope, row.questionId, saved.snapshot);
      return this.detailInScope(scope, await this.row(scope, row.id, isDecisionId(row.questionId)));
    });
  }
}
