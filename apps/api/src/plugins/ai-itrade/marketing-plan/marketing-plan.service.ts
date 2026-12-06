import { BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type BusinessScope, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { MarketingEnterpriseQueryDto, MarketingTaskDraftDto, MarketingTaskListDto, marketingInput, marketingRecordId, requireCompleteMarketingBrief } from "../marketing-tasks/marketing-tasks.dto";
import { SaveMarketingPlanDto, SubmitMarketingPlanDto } from "./marketing-plan.dto";
import { parseMarketingPlanOutput, sha256, validatePlanContent } from "./plan-content";
import { ITRADE_MARKETING_PLAN_MODEL, ITRADE_MARKETING_PLAN_SOURCES, type MarketingPlanModelInput, type MarketingPlanModelPort, type MarketingPlanModelResult, type MarketingPlanSourcePort, type PlanSourceContext } from "./ports";
import { ITRADE_MARKETING_PLAN_STORE, type MarketingPlanStore, type PlanTaskVersion } from "./repository";
import { serializeMarketingPlan, serializeMarketingPlanVersion } from "./serializer";
import { normalizedSelectors, resolvePlanSources, selectorFromBinding, sourceBinding } from "./source-binding";
import { marketingTaskContentUnchanged } from "./task-compatibility";
import { MARKETING_PLAN_PROMPT_VERSION, type MarketingPlanDetail, type MarketingPlanPage, type MarketingPlanSourcePage, type PlanContent, type ResolvedPlanSource, type StoredPlan, type StoredPlanVersion } from "./types";

type Identity = { request: ClientRequest; claims: ClientClaims; correlationId?: string };
type Authorized = { task: PlanTaskVersion; currentTask: PlanTaskVersion; compatibility: { currentRevision: number; contentUnchanged: boolean }; sources: ResolvedPlanSource[] };
type Prepared = Authorized & { row: StoredPlan; context: { projectId: string; workspaceId: string; memberId: string; correlationId?: string }; input: MarketingPlanModelInput };
const unavailable = () => new ServiceUnavailableException({ code: "MARKETING_PLAN_UNAVAILABLE" });
const conflict = (code = "MARKETING_PLAN_BINDING_CONFLICT") => new ConflictException({ code });
const pending = (row: StoredPlan) => row.status === "queued" || row.status === "running" || row.outcomeUncertain;
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value);
const taskDigest = (task: PlanTaskVersion): string => {
  const d = marketingInput(MarketingTaskDraftDto, task.draft);
  const values: unknown[] = [task.revision, d.enterpriseId, d.product, d.markets, d.countries, d.languages, d.goal];
  if (d.outputMode !== undefined || d.brief !== undefined) values.push([d.outputMode ?? null, d.brief ? [d.brief.version,
    d.brief.audience, d.brief.sellingPoints, d.brief.channels, d.brief.conversation.map(answer => [answer.field, answer.text])] : null]);
  return sha256(JSON.stringify(values));
};
function marketingPlanTaskJson(draft: MarketingTaskDraftDto): string {
  const taskJson = JSON.stringify({ product: draft.product, markets: draft.markets, countries: draft.countries, languages: draft.languages, goal: draft.goal,
    ...(draft.outputMode === undefined ? {} : { outputMode: draft.outputMode }),
    ...(draft.brief === undefined ? {} : { brief: { audience: draft.brief.audience, sellingPoints: draft.brief.sellingPoints, channels: draft.brief.channels } }) });
  if (taskJson.length > 4000) throw new BadRequestException("Marketing brief exceeds the original plan input limit");
  return taskJson;
}
const bindingsDigest = (row: Pick<StoredPlan, "projectId" | "enterpriseId" | "workspaceId" | "recordId" | "sourceRevision" | "taskDigest" | "sources">) =>
  // JSONB may reorder object keys: tuples make the digest independent of storage serialization order.
  sha256(JSON.stringify([row.projectId, row.enterpriseId, row.workspaceId, row.recordId, row.sourceRevision, row.taskDigest,
    row.sources.map(s => [s.sourceId, s.kind, s.documentId, s.sourceRevision, s.publicationId, s.title, s.contentSha256,
      s.authorMemberId, s.fileId, s.fileChecksum, s.parserVersion, s.pages.map(p => [p.page, p.start, p.end])]), MARKETING_PLAN_PROMPT_VERSION]));

/** Business orchestration over the original transaction/audit, knowledge and AI execution owners. */
@Injectable()
export class MarketingPlanService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess,
    @Inject(ITRADE_MARKETING_PLAN_SOURCES) private readonly sources: MarketingPlanSourcePort,
    @Inject(ITRADE_MARKETING_PLAN_MODEL) private readonly model: MarketingPlanModelPort,
    @Inject(ITRADE_MARKETING_PLAN_STORE) private readonly store: MarketingPlanStore) {}

  async submit(request: ClientRequest, recordId: string, raw: unknown): Promise<MarketingPlanDetail> {
    marketingRecordId(recordId);
    const body = marketingInput(SubmitMarketingPlanDto, raw), selectors = normalizedSelectors(body.sources), identity = this.identity(request);
    const prepared = await this.run(identity, "operate", body.enterpriseId, recordId, "plan-submit", async scope => {
      const task = await this.store.task(scope, recordId);
      if (task.revision !== body.expectedSourceRevision) throw conflict("MARKETING_PLAN_TASK_CHANGED");
      if (task.draft.enterpriseId !== scope.enterpriseId) throw unavailable();
      const savedDraft = marketingInput(MarketingTaskDraftDto, task.draft);
      requireCompleteMarketingBrief(savedDraft);
      marketingPlanTaskJson(savedDraft);
      const sources = await resolvePlanSources(this.sources, scope, selectors);
      const requestIdentity = sha256(JSON.stringify(["marketing-plan-request/v1", scope.projectId, scope.enterpriseId, scope.workspaceId, recordId, scope.memberId, body.requestKey]));
      const now = new Date();
      const candidate: StoredPlan = { id: randomUUID(), projectId: scope.projectId, enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId,
        recordId, sourceRevision: task.revision, taskDigest: taskDigest(task), sources: sources.map(sourceBinding), requesterMemberId: scope.memberId,
        requestIdentity, bindingDigest: "", idempotencyKey: "", promptVersion: MARKETING_PLAN_PROMPT_VERSION,
        status: "queued", resultRevision: 0, runId: null, traceId: null, failure: null, outcomeUncertain: false, createdAt: now, updatedAt: now };
      candidate.bindingDigest = bindingsDigest(candidate);
      candidate.idempotencyKey = sha256(JSON.stringify(["marketing-plan-run/v1", requestIdentity, candidate.bindingDigest]));
      await this.store.insert(scope, candidate);
      const row = await this.store.byIdentity(scope, recordId, requestIdentity);
      if (row.bindingDigest !== candidate.bindingDigest || row.idempotencyKey !== candidate.idempotencyKey ||
          row.requestIdentity !== requestIdentity || row.requesterMemberId !== scope.memberId) throw conflict("MARKETING_PLAN_REQUEST_CONFLICT");
      return this.prepare(scope, row, { task, currentTask: task, compatibility: { currentRevision: task.revision, contentUnchanged: true }, sources });
    });
    // The durable request AND original audit committed before any network operation.
    return this.reconcile(identity, prepared);
  }

  async refresh(request: ClientRequest, recordId: string, planId: string, raw: unknown): Promise<MarketingPlanDetail> {
    marketingRecordId(recordId); marketingRecordId(planId);
    const q = marketingInput(MarketingEnterpriseQueryDto, raw), identity = this.identity(request);
    const prepared = await this.run(identity, "operate", q.enterpriseId, recordId, "plan-refresh", async scope => {
      const row = await this.store.read(scope, recordId, planId);
      this.assertActor(scope, row);
      return this.prepare(scope, row, await this.authorized(scope, row, true));
    });
    return this.reconcile(identity, prepared);
  }

  async detail(request: ClientRequest, recordId: string, planId: string, raw: unknown): Promise<MarketingPlanDetail> {
    marketingRecordId(recordId); marketingRecordId(planId);
    const q = marketingInput(MarketingEnterpriseQueryDto, raw), identity = this.identity(request);
    return this.run(identity, "view", q.enterpriseId, recordId, "plan-read", async scope => {
      const row = await this.store.read(scope, recordId, planId);
      return this.project(scope, row, await this.authorized(scope, row));
    });
  }

  async list(request: ClientRequest, recordId: string, raw: unknown): Promise<MarketingPlanPage> {
    marketingRecordId(recordId);
    const q = marketingInput(MarketingTaskListDto, raw), identity = this.identity(request);
    return this.run(identity, "view", q.enterpriseId, recordId, "plan-list", async scope => {
      await this.store.task(scope, recordId);
      const page = await this.store.list(scope, recordId, q.page, q.pageSize), grants = await this.sources.capabilities(scope);
      const items: MarketingPlanPage["items"] = [];
      for (const row of page.items) {
        const auth = await this.authorized(scope, row);
        items.push(serializeMarketingPlan(row, scope.memberId, auth.currentTask.revision, grants, auth.compatibility));
      }
      return { items, total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  async sourceCandidates(request: ClientRequest, recordId: string, raw: unknown): Promise<MarketingPlanSourcePage> {
    marketingRecordId(recordId);
    const q = marketingInput(MarketingTaskListDto, raw), identity = this.identity(request);
    return this.run(identity, "view", q.enterpriseId, recordId, "plan-sources", async scope => {
      await this.store.task(scope, recordId);
      const value = await this.sources.list(scope, q.page, q.pageSize);
      if (!value || !Array.isArray(value.items) || value.items.length > q.pageSize || value.page !== q.page || value.pageSize !== q.pageSize ||
          !Number.isSafeInteger(value.total) || value.total < value.items.length) throw unavailable();
      const items = value.items.map(s => {
        normalizedSelectors([selectorFromBinding(s)]);
        if (s.sourceId !== s.documentId) throw unavailable();
        // Explicit projection drops any accidental content/owner internal fields returned by an adapter.
        return sourceBinding({ ...s, publicationId: s.publicationId ?? undefined, content: "" });
      });
      return { items, total: value.total, page: q.page, pageSize: q.pageSize };
    });
  }

  async saveVersion(request: ClientRequest, recordId: string, planId: string, raw: unknown): Promise<MarketingPlanDetail> {
    marketingRecordId(recordId); marketingRecordId(planId);
    const body = marketingInput(SaveMarketingPlanDto, raw), identity = this.identity(request);
    return this.run(identity, "operate", body.enterpriseId, recordId, "plan-version-save", async scope => {
      const row = await this.store.read(scope, recordId, planId);
      this.assertActor(scope, row);
      const auth = await this.authorized(scope, row, true);
      if (row.status !== "succeeded" || !row.runId || row.resultRevision !== body.expectedRevision || row.resultRevision >= 1000) throw conflict("MARKETING_PLAN_REVISION_CONFLICT");
      let content: PlanContent;
      try { content = validatePlanContent(body.content, auth.sources); }
      catch { throw new BadRequestException({ code: "MARKETING_PLAN_CONTENT_INVALID" }); }
      const updated = { ...row, resultRevision: row.resultRevision + 1 };
      await this.store.update(scope, row, updated);
      await this.store.append(scope, updated, this.version(scope, updated, content, "edited"));
      return this.project(scope, await this.store.read(scope, recordId, planId), auth);
    });
  }

  async exportVersion(request: ClientRequest, recordId: string, planId: string, revision: string, raw: unknown) {
    marketingRecordId(recordId); marketingRecordId(planId);
    if (!/^[1-9][0-9]{0,3}$(?![\s\S])/.test(revision) || Number(revision) > 1000) throw new BadRequestException("Invalid plan revision");
    const q = marketingInput(MarketingEnterpriseQueryDto, raw), identity = this.identity(request);
    // The original success audit commits before this value can reach a response writer.
    return this.run(identity, "export", q.enterpriseId, recordId, "plan-export", async scope => {
      const row = await this.store.read(scope, recordId, planId), auth = await this.authorized(scope, row);
      const versions = await this.validatedVersions(scope, row, auth, Number(revision));
      if (versions.length !== 1) throw new NotFoundException("Marketing plan unavailable");
      return { format: "ai-itrade-marketing-plan/v1" as const, exportedAt: new Date().toISOString(),
        plan: serializeMarketingPlan(row, scope.memberId, auth.currentTask.revision, await this.sources.capabilities(scope), auth.compatibility), version: versions[0] };
    });
  }

  private identity(request: ClientRequest): Identity {
    const c = request.clientClaims;
    if (!c || !id(c.sub) || c.sub !== request.client?.id || !id(c.sessionId) || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0) throw new UnauthorizedException();
    return { request, claims: Object.freeze({ sub: c.sub, sessionId: c.sessionId, tokenVersion: c.tokenVersion }),
      ...(typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(request.correlationId) ? { correlationId: request.correlationId } : {}) };
  }
  private assertIdentity(i: Identity) {
    const c = i.request.clientClaims;
    if (!c || i.request.client?.id !== i.claims.sub || c.sub !== i.claims.sub || c.sessionId !== i.claims.sessionId || c.tokenVersion !== i.claims.tokenVersion) throw new UnauthorizedException();
  }
  private async run<T>(i: Identity, action: "view" | "operate" | "export", enterpriseId: string, recordId: string, event: string,
    operation: (scope: PlanSourceContext) => Promise<T>): Promise<T> {
    this.assertIdentity(i);
    const result = await this.access.run(i.request, action, { enterpriseId, recordId, kind: "marketing-task", event: "marketing-task." + event }, async scope => {
      this.assertIdentity(i);
      if (scope.memberId !== i.claims.sub || scope.enterpriseId !== enterpriseId) throw conflict();
      const result = await operation({ ...scope, claims: i.claims, ...(i.correlationId ? { correlationId: i.correlationId } : {}) });
      this.assertIdentity(i);
      return result;
    });
    this.assertIdentity(i);
    return result;
  }
  private assertActor(scope: BusinessScope, row: StoredPlan) {
    if (row.projectId !== scope.projectId || row.enterpriseId !== scope.enterpriseId || row.workspaceId !== scope.workspaceId || row.requesterMemberId !== scope.memberId) throw conflict();
  }
  private async authorized(scope: PlanSourceContext, row: StoredPlan, current = false): Promise<Authorized> {
    if (row.projectId !== scope.projectId || row.enterpriseId !== scope.enterpriseId || row.workspaceId !== scope.workspaceId || row.promptVersion !== MARKETING_PLAN_PROMPT_VERSION) throw conflict();
    const task = await this.store.task(scope, row.recordId, row.sourceRevision);
    if (task.draft.enterpriseId !== scope.enterpriseId || task.revision !== row.sourceRevision || taskDigest(task) !== row.taskDigest) throw conflict("MARKETING_PLAN_TASK_CHANGED");
    const sources = await resolvePlanSources(this.sources, scope, row.sources.map(selectorFromBinding));
    if (!isDeepStrictEqual(sources.map(sourceBinding), row.sources) || bindingsDigest(row) !== row.bindingDigest) throw conflict("MARKETING_PLAN_SOURCE_CHANGED");
    const currentTask = await this.store.task(scope, row.recordId);
    if (currentTask.draft.enterpriseId !== scope.enterpriseId || currentTask.revision !== currentTask.currentRevision ||
        currentTask.revision !== task.currentRevision) throw conflict("MARKETING_PLAN_TASK_CHANGED");
    const compatibility = { currentRevision: currentTask.revision, contentUnchanged: marketingTaskContentUnchanged(task.draft, currentTask.draft) };
    if (current && !compatibility.contentUnchanged) throw conflict("MARKETING_PLAN_TASK_CHANGED");
    return { task, currentTask, compatibility, sources };
  }
  private prepare(scope: PlanSourceContext, row: StoredPlan, auth: Authorized): Prepared {
    this.assertActor(scope, row);
    const d = marketingInput(MarketingTaskDraftDto, auth.task.draft);
    const input: MarketingPlanModelInput = { idempotencyKey: row.idempotencyKey, input: {
      taskJson: marketingPlanTaskJson(d),
      sourcesJson: JSON.stringify(auth.sources.map(s => ({ sourceId: s.documentId, sourceRevision: s.sourceRevision, title: s.title, content: s.content }))) } };
    // No transaction/owner object escapes the committed callback.
    return structuredClone({ row, ...auth, context: { projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId,
      ...(scope.correlationId ? { correlationId: scope.correlationId } : {}) }, input });
  }
  private async project(scope: PlanSourceContext, row: StoredPlan, auth: Authorized): Promise<MarketingPlanDetail> {
    return { plan: serializeMarketingPlan(row, scope.memberId, auth.currentTask.revision, await this.sources.capabilities(scope), auth.compatibility),
      versions: await this.validatedVersions(scope, row, auth) };
  }
  /** Trusted original generation composition inside its existing transaction; not a new HTTP read. */
  async generationSource(scope: PlanSourceContext, recordId: string, planId: string, revision: number, current: boolean, targetRevision?: number) {
    const row = await this.store.read(scope, recordId, planId), auth = await this.authorized(scope, row, current);
    const target = targetRevision ?? row.sourceRevision;
    if (!Number.isSafeInteger(target) || target < 1 || (current && target !== auth.currentTask.revision)) throw conflict("MARKETING_PLAN_TASK_CHANGED");
    const task = target === auth.currentTask.revision ? auth.currentTask : target === row.sourceRevision ? auth.task : await this.store.task(scope, recordId, target);
    if (task.revision !== target || task.draft.enterpriseId !== scope.enterpriseId || !marketingTaskContentUnchanged(auth.task.draft, task.draft)) throw conflict("MARKETING_PLAN_TASK_CHANGED");
    if (row.status !== "succeeded" || !row.runId || !Number.isSafeInteger(revision) || revision < 1) throw conflict("MARKETING_PLAN_NOT_READY");
    const versions = await this.validatedVersions(scope, row, auth, revision);
    if (versions.length !== 1) throw new NotFoundException("Marketing plan version unavailable");
    const [digest] = await scope.tx.$queryRaw<{ digest: string }[]>`SELECT encode(sha256(convert_to(content::text, 'UTF8')), 'hex') AS digest
      FROM public.ai_itrade_marketing_plan_version WHERE plan_id=${row.id} AND revision=${revision}`;
    if (!digest) throw new NotFoundException("Marketing plan version unavailable");
    return { task, plan: row, version: versions[0], versionDigest: digest.digest };
  }
  private async validatedVersions(scope: BusinessScope, row: StoredPlan, auth: Authorized, revision?: number) {
    const values = await this.store.versions(scope, row, revision);
    if (values.length > 1000 || (revision === undefined && values.length !== row.resultRevision)) throw unavailable();
    try {
      const seen = new Set<number>();
      return values.map(v => {
        if (!Number.isSafeInteger(v.revision) || v.revision < 1 || v.revision > row.resultRevision || seen.has(v.revision) ||
            (revision !== undefined && v.revision !== revision) || v.runId !== row.runId || v.traceId !== row.traceId || v.promptVersion !== row.promptVersion ||
            !id(v.actorMemberId) || !["generated", "edited"].includes(v.origin)) throw unavailable();
        seen.add(v.revision);
        return serializeMarketingPlanVersion({ ...v, content: validatePlanContent(v.content, auth.sources) });
      });
    } catch { throw unavailable(); }
  }
  private version(scope: BusinessScope, row: StoredPlan, content: PlanContent, origin: "generated" | "edited"): StoredPlanVersion {
    if (!row.runId) throw unavailable();
    return { revision: row.resultRevision, content, origin, actorMemberId: scope.memberId, runId: row.runId,
      traceId: row.traceId, promptVersion: MARKETING_PLAN_PROMPT_VERSION, createdAt: new Date() };
  }
  private async reconcile(i: Identity, p: Prepared): Promise<MarketingPlanDetail> {
    if (!pending(p.row)) return this.detail(i.request, p.row.recordId, p.row.id, { enterpriseId: p.row.enterpriseId });
    this.assertIdentity(i);
    let result: MarketingPlanModelResult;
    try { result = structuredClone(p.row.runId ? await this.model.read(p.context, p.row.runId, p.input) : await this.model.submit(p.context, p.input)); }
    catch (error) {
      if (error instanceof HttpException) {
        const body = error.getResponse();
        const code = body && typeof body === "object" && "code" in body ? body.code : null;
        if (error.getStatus() === 429 && (code === "MODEL_REQUEST_LIMIT_REACHED" || code === "MODEL_BUDGET_EXHAUSTED")
          || error.getStatus() === 503 && code === "MODEL_CONTEXT_LIMIT") {
          throw new HttpException({ code }, error.getStatus());
        }
      }
      if (error instanceof HttpException && [401, 403, 409, 410, 429].includes(error.getStatus())) throw new HttpException({ code: "MARKETING_PLAN_MODEL_REJECTED" }, error.getStatus());
      throw new ServiceUnavailableException({ code: "MARKETING_PLAN_MODEL_UNAVAILABLE", message: "Refresh this request with its original idempotency binding" });
    }
    this.assertIdentity(i);
    if (!result || !id(result.runId) || (result.traceId !== undefined && !id(result.traceId)) || !["queued", "running", "succeeded", "failed"].includes(result.status) ||
        result.promptVersion !== MARKETING_PLAN_PROMPT_VERSION || (p.row.runId !== null && p.row.runId !== result.runId) || (result.status === "succeeded" && !result.traceId)) throw unavailable();
    return this.run(i, "operate", p.row.enterpriseId, p.row.recordId, "plan-settle", async scope => {
      if (scope.projectId !== p.context.projectId || scope.workspaceId !== p.context.workspaceId || scope.memberId !== p.context.memberId) throw conflict();
      const row = await this.store.read(scope, p.row.recordId, p.row.id);
      this.assertActor(scope, row);
      if (row.bindingDigest !== p.row.bindingDigest || row.idempotencyKey !== p.row.idempotencyKey || (row.runId !== null && row.runId !== result.runId)) throw conflict();
      // Reauthorize exact task and ALL original source versions after network completion, before binding any Run/result.
      const auth = await this.authorized(scope, row, true);
      if (!pending(row)) return this.project(scope, row, auth);
      const unknown = result.errorCode === "MODEL_OUTCOME_UNKNOWN";
      const updated: StoredPlan = { ...row, runId: result.runId, traceId: result.traceId ?? row.traceId,
        status: unknown ? "running" : row.status === "running" && result.status === "queued" ? "running" : result.status,
        outcomeUncertain: unknown, failure: !unknown && result.status === "failed" ? (result.errorCode === "MODEL_REFUSED" ? "MODEL_REFUSED" : "MODEL_FAILED") : null };
      let content: PlanContent | undefined;
      if (!unknown && result.status === "succeeded") {
        try { content = parseMarketingPlanOutput(result.text, auth.sources); updated.resultRevision = 1; }
        catch { updated.status = "failed"; updated.failure = "MODEL_OUTPUT_INVALID"; }
      }
      await this.store.update(scope, row, updated);
      if (content) await this.store.append(scope, updated, this.version(scope, updated, content, "generated"));
      return this.project(scope, await this.store.read(scope, row.recordId, row.id), auth);
    });
  }
}
