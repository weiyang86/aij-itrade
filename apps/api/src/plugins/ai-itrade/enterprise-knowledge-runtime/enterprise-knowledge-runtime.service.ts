import { Inject, Injectable } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { MarketingModelContext } from "../model-execution/types";
import { exactKeys, knowledgeFailure, parseKnowledgeAnswer, projectKnowledgeInput, record, type KnowledgeProjectionScope } from "./projection";
import { ENTERPRISE_KNOWLEDGE_PROMPT_VERSION } from "./prompt";
import { ITRADE_KNOWLEDGE_RUNTIME_ACCESS, ITRADE_KNOWLEDGE_RUNTIME_MODEL, ITRADE_KNOWLEDGE_RUNTIME_OWNER,
  type KnowledgeModelResult, type KnowledgeOwnerContext, type KnowledgeQuestion, type KnowledgeRuntimeAccess, type KnowledgeRuntimeEvent,
  type KnowledgeRuntimeModel, type KnowledgeRuntimeOwner, type KnowledgeRuntimeQuestion, type PreparedKnowledgeQuestion, type SettleKnowledgeQuestion } from "./types";

type Identity = Readonly<{ request: ClientRequest; claims: ClientClaims; correlationId?: string }>;
type State = Readonly<{ question: KnowledgeQuestion; prepared?: PreparedKnowledgeQuestion; scope: KnowledgeProjectionScope }>;
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value);
const terminal = (q: KnowledgeQuestion) => ["answered", "refused", "failed"].includes(q.status);
function requestInput(raw: unknown, submit = false) {
  const v = record(raw);
  if (!v || !exactKeys(v, submit ? ["enterpriseId", "query", "idempotencyKey"] : ["enterpriseId"]) || !id(v.enterpriseId)) knowledgeFailure(400, "KNOWLEDGE_REQUEST_INVALID");
  if (submit && (typeof v.query !== "string" || !v.query.trim() || v.query.length > 500 || Buffer.byteLength(v.query) > 2000 || v.query.includes("\0") ||
      typeof v.idempotencyKey !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/.test(v.idempotencyKey))) knowledgeFailure(400, "KNOWLEDGE_REQUEST_INVALID");
  return { enterpriseId: v.enterpriseId, query: v.query as string, idempotencyKey: v.idempotencyKey as string };
}
function questionId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9]{20,32}$(?![\s\S])/.test(value)) knowledgeFailure(400, "KNOWLEDGE_QUESTION_INVALID");
  return value;
}

/** Composition only: no persistence, no nested business transaction, no provider or accounting owner. */
@Injectable()
export class EnterpriseKnowledgeRuntimeService {
  constructor(@Inject(ITRADE_KNOWLEDGE_RUNTIME_ACCESS) private readonly access: KnowledgeRuntimeAccess,
    @Inject(ITRADE_KNOWLEDGE_RUNTIME_OWNER) private readonly owner: KnowledgeRuntimeOwner,
    @Inject(ITRADE_KNOWLEDGE_RUNTIME_MODEL) private readonly model: KnowledgeRuntimeModel) {}

  async submit(request: ClientRequest, raw: unknown): Promise<KnowledgeRuntimeQuestion> {
    const input = requestInput(raw, true), identity = this.identity(request);
    const state = await this.run(identity, input.enterpriseId, "question-submit", async c => {
      const question = await this.owner.submitQuestion(c, { query: input.query, idempotencyKey: input.idempotencyKey });
      return this.state(c, question);
    });
    return this.advance(identity, state, true, "question-refresh");
  }
  submitQuestion(request: ClientRequest, raw: unknown) { return this.submit(request, raw); }
  async submitUnified(request: ClientRequest, raw: unknown,
    resolve: (c: KnowledgeOwnerContext) => Promise<import("../../aij-ai/knowledge-application").KnowledgePublishedSource[]>): Promise<KnowledgeRuntimeQuestion> {
    const input = requestInput(raw, true), identity = this.identity(request);
    if (!this.owner.submitUnifiedQuestion) knowledgeFailure(503, "KNOWLEDGE_UNIFIED_UNAVAILABLE");
    const state = await this.run(identity, input.enterpriseId, "question-submit", async c => {
      const publications = await resolve(c);
      const question = await this.owner.submitUnifiedQuestion!(c, { query: input.query, idempotencyKey: input.idempotencyKey, publications });
      return this.state(c, question);
    });
    return this.advance(identity, state, true, "question-refresh");
  }
  /** Trusted retrieval preparation remains in the same original authorization transaction. */
  async submitIndexed(request: ClientRequest, raw: { enterpriseId: string; query: string; idempotencyKey: string },
    resolve: (c: KnowledgeOwnerContext) => Promise<import("../../aij-ai/knowledge-application").KnowledgeIndexedSource>): Promise<KnowledgeRuntimeQuestion> {
    const input = requestInput(raw, true), identity = this.identity(request);
    if (!this.owner.submitIndexedQuestion) knowledgeFailure(503, "KNOWLEDGE_INDEXED_SOURCE_UNAVAILABLE");
    const state = await this.run(identity, input.enterpriseId, "question-submit", async c => {
      const source = await resolve(c);
      const question = await this.owner.submitIndexedQuestion!(c, { query: input.query, idempotencyKey: input.idempotencyKey, source });
      return this.state(c, question);
    });
    return this.advance(identity, state, true, "question-refresh");
  }

  /** Internal business composition. Original runtime/controller still keep their frozen wire contract. */
  async submitSelected(request: ClientRequest, raw: {
    enterpriseId: string; query: string; idempotencyKey: string; documentId: string; revision: number;
  }): Promise<KnowledgeRuntimeQuestion> {
    if (!raw || !exactKeys(record(raw) ?? {}, ["enterpriseId", "query", "idempotencyKey", "documentId", "revision"]) ||
        typeof raw.documentId !== "string" || !/^[a-z0-9]{20,32}$(?![\s\S])/.test(raw.documentId) || !Number.isSafeInteger(raw.revision) || raw.revision < 1)
      knowledgeFailure(400, "KNOWLEDGE_REQUEST_INVALID");
    const input = requestInput({ enterpriseId: raw.enterpriseId, query: raw.query, idempotencyKey: raw.idempotencyKey }, true);
    const identity = this.identity(request);
    if (!this.owner.submitSelectedQuestion) knowledgeFailure(503, "KNOWLEDGE_SELECTED_SOURCE_UNAVAILABLE");
    const state = await this.run(identity, input.enterpriseId, "question-submit", async c => {
      const question = await this.owner.submitSelectedQuestion!(c, { query: input.query, idempotencyKey: input.idempotencyKey,
        documentId: raw.documentId, revision: raw.revision });
      return this.state(c, question);
    });
    return this.advance(identity, state, true, "question-refresh");
  }

  async read(request: ClientRequest, rawId: string, raw: unknown): Promise<KnowledgeRuntimeQuestion> {
    const input = requestInput(raw), qid = questionId(rawId), identity = this.identity(request);
    const state = await this.load(identity, input.enterpriseId, qid, "question-read");
    return this.advance(identity, state, false, "question-read");
  }
  readQuestion(request: ClientRequest, rawId: string, raw: unknown) { return this.read(request, rawId, raw); }

  async refresh(request: ClientRequest, rawId: string, raw: unknown): Promise<KnowledgeRuntimeQuestion> {
    const input = requestInput(raw), qid = questionId(rawId), identity = this.identity(request);
    const state = await this.load(identity, input.enterpriseId, qid, "question-refresh");
    // Only an explicit POST reaches this allowSubmit path. GET never creates a missing Run.
    return this.advance(identity, state, true, "question-refresh");
  }
  private identity(request: ClientRequest): Identity {
    const c = request.clientClaims;
    if (!c || c.sub !== request.client?.id || !id(c.sub) || !id(c.sessionId) || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0) knowledgeFailure(401, "KNOWLEDGE_SESSION_REQUIRED");
    return { request, claims: Object.freeze({ sub: c.sub, sessionId: c.sessionId, tokenVersion: c.tokenVersion }), correlationId: request.correlationId };
  }
  private assertIdentity(i: Identity) {
    if (i.request.client?.id !== i.claims.sub || !isDeepStrictEqual(i.request.clientClaims, i.claims)) knowledgeFailure(401, "KNOWLEDGE_SESSION_CHANGED");
  }
  private async run<T>(i: Identity, enterpriseId: string, event: KnowledgeRuntimeEvent,
    operation: (c: KnowledgeOwnerContext) => Promise<T>, expected?: KnowledgeProjectionScope): Promise<T> {
    this.assertIdentity(i);
    const result = await this.access.run(i.request, event === "question-read" ? "view" : "operate",
      { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.${event}` }, scope => {
        this.assertIdentity(i);
        if (!scope.tx || scope.enterpriseId !== enterpriseId || scope.memberId !== i.claims.sub ||
            !id(scope.projectId) || !id(scope.workspaceId) || (expected && !isDeepStrictEqual(this.scope(scope), expected))) knowledgeFailure(403, "KNOWLEDGE_SCOPE_CHANGED");
        return operation({ ...scope, claims: i.claims, correlationId: i.correlationId, visibility: "own" });
      });
    this.assertIdentity(i);
    return result;
  }
  private scope(c: KnowledgeProjectionScope): KnowledgeProjectionScope {
    return { projectId: c.projectId, enterpriseId: c.enterpriseId, workspaceId: c.workspaceId, memberId: c.memberId };
  }
  private async state(c: KnowledgeOwnerContext, question: KnowledgeQuestion): Promise<State> {
    questionId(question.id);
    const prepared = terminal(question) ? undefined : await this.owner.prepareQuestion(c, question.id);
    if (prepared) this.assertPrepared(question.id, prepared);
    // No transaction object escapes the Gate callback.
    return structuredClone({ question, prepared, scope: this.scope(c) });
  }
  private load(i: Identity, enterpriseId: string, qid: string, event: KnowledgeRuntimeEvent) {
    return this.run(i, enterpriseId, event, async c => this.state(c, await this.owner.readQuestion(c, qid)));
  }
  private assertPrepared(qid: string, p: PreparedKnowledgeQuestion) {
    if (p.questionId !== qid || (p.aiRunId === null ? p.runtimeJobId !== null || p.promptVersion !== null :
      !id(p.aiRunId) || !id(p.runtimeJobId) || p.promptVersion !== ENTERPRISE_KNOWLEDGE_PROMPT_VERSION)) knowledgeFailure(409, "KNOWLEDGE_BINDING_INVALID");
  }
  private assertEvidence(original: PreparedKnowledgeQuestion, current: PreparedKnowledgeQuestion) {
    this.assertPrepared(original.questionId, current);
    if (current.query !== original.query || !isDeepStrictEqual(current.evidence, original.evidence) || !isDeepStrictEqual(current.sources, original.sources)) knowledgeFailure(409, "KNOWLEDGE_SOURCE_CHANGED");
  }
  private assertRun(p: PreparedKnowledgeQuestion, r: KnowledgeModelResult) {
    if (!id(r.runId) || !id(r.jobId) || r.promptVersion !== ENTERPRISE_KNOWLEDGE_PROMPT_VERSION ||
        !["queued", "running", "succeeded", "failed"].includes(r.status) || (r.traceId !== undefined && !id(r.traceId)) ||
        (p.aiRunId !== null && (p.aiRunId !== r.runId || p.runtimeJobId !== r.jobId))) knowledgeFailure(409, "KNOWLEDGE_RUN_CONFLICT");
  }
  private runtime(question: KnowledgeQuestion, r: KnowledgeModelResult): KnowledgeRuntimeQuestion {
    return { ...question, runtime: { runId: r.runId, status: r.status, promptVersion: r.promptVersion,
      ...(r.traceId ? { traceId: r.traceId } : {}),
      ...(r.errorCode === "MODEL_OUTCOME_UNKNOWN" || r.errorCode === "MODEL_EXECUTION_FAILED" ? { errorCode: r.errorCode } :
        ["succeeded", "failed"].includes(r.status) && !r.traceId ? { errorCode: "KNOWLEDGE_MODEL_TRACE_UNAVAILABLE" } : {}) } };
  }
  private async advance(i: Identity, state: State, allowSubmit: boolean, readEvent: KnowledgeRuntimeEvent): Promise<KnowledgeRuntimeQuestion> {
    if (!state.prepared || terminal(state.question)) return state.question;
    const original = state.prepared;
    if (original.aiRunId === null && !allowSubmit) return state.question;
    const input = projectKnowledgeInput(state.scope, original);
    const context: MarketingModelContext = { projectId: state.scope.projectId, workspaceId: state.scope.workspaceId, memberId: state.scope.memberId,
      ...(i.correlationId === undefined ? {} : { correlationId: i.correlationId }) };
    this.assertIdentity(i);
    // This await runs only AFTER the Gate has committed. Original AiCenter owns its transactions.
    const result = original.aiRunId === null ? await this.model.submit(context, input) : await this.model.read(context, original.aiRunId, input);
    this.assertRun(original, result);
    if (original.aiRunId === null) {
      const bound = await this.run(i, state.scope.enterpriseId, "question-refresh", async c => {
        const fresh = await this.owner.prepareQuestion(c, original.questionId);
        this.assertEvidence(original, fresh); this.assertRun(fresh, result);
        return this.owner.bindRun(c, original.questionId, { runId: result.runId, jobId: result.jobId, promptVersion: result.promptVersion });
      }, state.scope);
      // Concurrent accepted results are read from the owner; late failures never replace them.
      if (terminal(bound)) return bound;
    }
    let settlement: SettleKnowledgeQuestion | undefined;
    if (result.traceId && result.status === "succeeded") {
      try { settlement = { runId: result.runId, traceId: result.traceId, status: "answered", answer: parseKnowledgeAnswer(result.text, input) }; }
      catch { settlement = { runId: result.runId, traceId: result.traceId, status: "failed", failureCode: "KNOWLEDGE_MODEL_FORMAT_INVALID" }; }
    } else if (result.traceId && result.status === "failed") {
      settlement = { runId: result.runId, traceId: result.traceId, status: "failed",
        failureCode: result.errorCode === "MODEL_OUTCOME_UNKNOWN" ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED" };
    }
    return this.run(i, state.scope.enterpriseId, settlement ? "question-settle" : readEvent, async c => {
      const question = await this.owner.readQuestion(c, original.questionId);
      const fresh = await this.owner.prepareQuestion(c, original.questionId);
      this.assertEvidence(original, fresh); this.assertRun(fresh, result);
      if (!fresh.aiRunId) knowledgeFailure(409, "KNOWLEDGE_BINDING_INVALID");
      if (terminal(question)) return question;
      return settlement ? this.owner.settleQuestion(c, original.questionId, settlement) : this.runtime(question, result);
    }, state.scope);
  }
}
