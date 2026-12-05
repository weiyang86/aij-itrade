import { BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { ITRADE_GENERATION_PLAN_BINDINGS, type BoundGenerationPlan, type GenerationPlanBindings } from "../marketing-generation-plan.bridge";
import type { PlanGenerationBinding, PlanGenerationDetail, PlanGenerationExport, PlanGenerationPage, PlanGenerationQuery, PlanGenerationListQuery, SavePlanGeneration, SubmitPlanGeneration } from "../marketing-plan-generation/owner.port";
import { createHash, randomUUID } from "node:crypto";
import { CampaignsService } from "../campaigns/campaigns.service";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type BusinessScope, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { MarketingEnterpriseQueryDto, MarketingTaskListDto, MarketingTaskDraftDto, marketingInput, marketingRecordId, requireCompleteMarketingBrief } from "../marketing-tasks/marketing-tasks.dto";
import { SaveMarketingResultDto, SubmitMarketingGenerationDto, type MarketingGenerationDetail, type MarketingGenerationPage, type MarketingGenerationSummary, type MarketingResultVersion } from "./marketing-generation.dto";
import { ITRADE_MARKETING_MODEL, MARKETING_PROMPT_VERSION, type MarketingModelContext, type MarketingModelInput, type MarketingModelPort, type MarketingModelResult } from "./model.port";

type StoredRequest = Omit<MarketingGenerationSummary, "createdAt" | "updatedAt" | "requestedByCurrentMember"> & {
  requesterMemberId: string; workspaceId: string; idempotencyKey: string; createdAt: Date | string; updatedAt: Date | string;
  plan?: BoundGenerationPlan | null;
};
type StoredVersion = Omit<MarketingResultVersion, "createdAt"> & { createdAt: Date | string };
type Source = { revision: number; draft: MarketingTaskDraftDto };
type Prepared = { context: MarketingModelContext; row: StoredRequest; input: MarketingModelInput };
const wide = (scope: BusinessScope) => scope.role !== "user" && scope.recordVisibility === "enterprise";
const iso = (value: Date | string) => new Date(value).toISOString();
const storage = () => new ServiceUnavailableException("Marketing generation unavailable");
const one = (count: number) => { if (count !== 1) throw storage(); };
const sourceConflict = () => new ConflictException({ code: "MARKETING_SOURCE_CHANGED", message: "Source task changed; reload the saved task and start a new generation request" });
const bindingConflict = () => new ConflictException({ code: "MARKETING_REQUEST_CONFLICT", message: "Generation request does not match this member, language, source revision or bound run" });
function marketingCopyGoal(draft: MarketingTaskDraftDto): string {
  const goal = draft.brief ? JSON.stringify({ goal: draft.goal, audience: draft.brief.audience,
    sellingPoints: draft.brief.sellingPoints, channels: draft.brief.channels, outputMode: draft.outputMode ?? "content" }) : draft.goal;
  if (goal.length > 2000) throw new BadRequestException("Marketing brief exceeds the original copy input limit");
  return goal;
}

/** Business orchestration only: gate/auth/audit and AI execution/usage retain their existing owners. */
@Injectable()
export class MarketingGenerationService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess,
    @Inject(ITRADE_MARKETING_MODEL) private readonly model: MarketingModelPort,
    @Optional() @Inject(ITRADE_GENERATION_PLAN_BINDINGS) private readonly planBindings?: GenerationPlanBindings,
    @Optional() @Inject(CampaignsService) private readonly campaigns?: Pick<CampaignsService, "ensureForGenerationInTransaction">) {}

  async submit(request: ClientRequest, recordId: string, input: unknown, trustedPlan?: SubmitPlanGeneration): Promise<MarketingGenerationDetail> {
    marketingRecordId(recordId);
    const body = marketingInput(SubmitMarketingGenerationDto, input);
    const prepared = await this.access.run(request, "operate", this.selection(body.enterpriseId, recordId, "generation-request"), async scope => {
      const source = await this.source(scope, recordId);
      if (source.revision !== body.expectedSourceRevision) throw sourceConflict();
      requireCompleteMarketingBrief(marketingInput(MarketingTaskDraftDto, source.draft));
      if (!trustedPlan) marketingCopyGoal(source.draft);
      if (!source.draft.languages.includes(body.language)) throw new BadRequestException("Language must be in the saved task version");
      const selectedPlan = trustedPlan ? await this.planBindings?.prepare(scope, request, recordId, trustedPlan) : null;
      if (trustedPlan && !selectedPlan) throw storage();
      // JSON tuple avoids delimiter ambiguity. Retries after uncertain transport use exactly the same key.
      const idempotencyKey = createHash("sha256").update(JSON.stringify([
        scope.projectId, scope.enterpriseId, recordId, scope.memberId, source.revision, body.requestKey,
      ])).digest("hex");
      const inserted = await scope.tx.$executeRaw`
        INSERT INTO ai_itrade_marketing_generation
          (id, project_id, enterprise_id, workspace_id, record_id, source_revision, requester_member_id, language,
           idempotency_key, prompt_version, status, result_revision, created_at, updated_at)
        VALUES (${randomUUID()}, ${scope.projectId}, ${scope.enterpriseId}, ${scope.workspaceId}, ${recordId}, ${source.revision},
          ${scope.memberId}, ${body.language}, ${idempotencyKey}, ${MARKETING_PROMPT_VERSION}, 'queued', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT (idempotency_key) DO NOTHING`;
      if (inserted !== 0 && inserted !== 1) throw storage();
      const rows = await scope.tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM ai_itrade_marketing_generation WHERE idempotency_key = ${idempotencyKey}
          AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${recordId}`;
      if (rows.length !== 1) throw storage();
      const row = await this.readRequest(scope, recordId, rows[0].id, request);
      if (selectedPlan) row.plan = await this.planBindings!.bind(scope, request, row, selectedPlan, inserted);
      else if (row.plan) throw bindingConflict();
      if (row.idempotencyKey !== idempotencyKey || row.language !== body.language || row.sourceRevision !== source.revision || row.requesterMemberId !== scope.memberId) throw bindingConflict();
      return this.prepare(request, scope, row, source);
    });
    // run() has committed its request + audit and released all database locks before any model I/O.
    return this.reconcile(request, prepared);
  }

  async refresh(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<MarketingGenerationDetail> {
    marketingRecordId(recordId); marketingRecordId(id);
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    const prepared = await this.access.run(request, "operate", this.selection(q.enterpriseId, recordId, "generation-refresh"), async scope => {
      const row = await this.readRequest(scope, recordId, id, request);
      if (row.requesterMemberId !== scope.memberId || row.workspaceId !== scope.workspaceId) throw bindingConflict();
      const source = await this.source(scope, recordId);
      if (source.revision !== row.sourceRevision) throw sourceConflict();
      return this.prepare(request, scope, row, source);
    });
    return this.reconcile(request, prepared);
  }

  list(request: ClientRequest, recordId: string, input: unknown): Promise<MarketingGenerationPage> {
    return this.listScoped(request, recordId, input);
  }
  private listScoped(request: ClientRequest, recordId: string, input: unknown, onlyPlan = false): Promise<MarketingGenerationPage> {
    marketingRecordId(recordId);
    const q = marketingInput(MarketingTaskListDto, input);
    const fetchSize = this.planBindings ? 501 : q.pageSize, offset = this.planBindings ? 0 : (q.page - 1) * q.pageSize;
    return this.access.run(request, "view", this.selection(q.enterpriseId, recordId, "generation-list"), async scope => {
      await this.source(scope, recordId);
      const [page] = await scope.tx.$queryRaw<{ total: number; items: StoredRequest[] }[]>`
        WITH visible AS (
          SELECT g.id, g.record_id AS "recordId", g.enterprise_id AS "enterpriseId", g.source_revision AS "sourceRevision",
            (t.revision = g.source_revision) AS "sourceIsCurrent", g.language, g.status, g.result_revision AS "resultRevision",
            g.requester_member_id AS "requesterMemberId", g.workspace_id AS "workspaceId", g.idempotency_key AS "idempotencyKey", g.ai_run_id AS "runId",
            g.prompt_version AS "promptVersion", g.error_code AS "errorCode", COALESCE(ar.status = 'unknown', false) AS "outcomeUncertain", g.created_at AS "createdAt", g.updated_at AS "updatedAt"
          FROM ai_itrade_marketing_generation g JOIN ai_itrade_scoped_record r ON r.id = g.record_id
            JOIN ai_itrade_marketing_task t ON t.record_id = r.id
            LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id
          WHERE g.project_id = ${scope.projectId} AND g.enterprise_id = ${scope.enterpriseId} AND g.record_id = ${recordId}
            AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id AND r.kind = 'marketing-task' AND r.status = 'active'
            AND (${wide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
              SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
                AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId})))
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id DESC), '[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY "createdAt" DESC, id DESC LIMIT ${fetchSize} OFFSET ${offset}) p) AS items`;
      if (!page) throw storage();
      if (this.planBindings) {
        if (page.items.length > 500) throw new ConflictException("MARKETING_GENERATION_HISTORY_LIMIT");
        const visible = [];
        for (const row of page.items) {
          try { row.plan = await this.planBindings.read(scope, request, row); }
          catch (error) { if (error instanceof HttpException && [403, 404, 409].includes(error.getStatus())) continue; throw error; }
          if (onlyPlan && !row.plan) continue;
          visible.push({ ...this.summary(row, scope), ...(onlyPlan && row.plan ? { planBinding: row.plan.binding } : {}) });
        }
        return { items: visible.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: visible.length, page: q.page, pageSize: q.pageSize };
      }
      if (onlyPlan) throw storage();
      return { items: page.items.map(row => this.summary(row, scope)), total: page.total, page: q.page, pageSize: q.pageSize };
    });
  }

  detail(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<MarketingGenerationDetail> {
    marketingRecordId(recordId); marketingRecordId(id);
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    return this.access.run(request, "view", this.selection(q.enterpriseId, recordId, "generation-read"), scope => this.readDetail(scope, recordId, id, request));
  }

  saveResult(request: ClientRequest, recordId: string, id: string, input: unknown): Promise<MarketingGenerationDetail> {
    marketingRecordId(recordId); marketingRecordId(id);
    const body = marketingInput(SaveMarketingResultDto, input);
    return this.access.run(request, "operate", this.selection(body.enterpriseId, recordId, "result-update"), async scope => {
      const row = await this.readRequest(scope, recordId, id, request);
      if (row.requesterMemberId !== scope.memberId || row.workspaceId !== scope.workspaceId) throw bindingConflict();
      const source = await this.source(scope, recordId);
      if (source.revision !== row.sourceRevision) throw sourceConflict();
      if (row.status !== "succeeded" || !row.runId || row.resultRevision !== body.expectedResultRevision || row.resultRevision >= 1000) {
        throw new ConflictException({ code: "MARKETING_RESULT_CHANGED", message: "Result changed or is not ready; reload before saving" });
      }
      await this.appendVersion(scope, row, body.expectedResultRevision + 1, body.text, "edited");
      one(await scope.tx.$executeRaw`
        UPDATE ai_itrade_marketing_generation SET result_revision = result_revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND record_id = ${recordId} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}
          AND requester_member_id = ${scope.memberId} AND ai_run_id = ${row.runId} AND result_revision = ${body.expectedResultRevision}`);
      await this.campaigns?.ensureForGenerationInTransaction({ ...scope, recordId }, { taskId: recordId, generationId: id, resultRevision: body.expectedResultRevision + 1 });
      return this.readDetail(scope, recordId, id, request);
    });
  }

  exportVersion(request: ClientRequest, recordId: string, id: string, revision: string, input: unknown) {
    marketingRecordId(recordId); marketingRecordId(id);
    if (!/^[1-9][0-9]{0,9}$/.test(revision) || Number(revision) > 2147483646) throw new BadRequestException("Invalid result revision");
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    // Nothing is sent to a response inside run: audit failure rolls back and produces no export payload.
    return this.access.run(request, "export", this.selection(q.enterpriseId, recordId, "result-export"), async scope => {
      const row = await this.readRequest(scope, recordId, id, request);
      const versions = await this.versions(scope, row, Number(revision));
      if (versions.length !== 1) throw new NotFoundException("Marketing result unavailable");
      const sources = await scope.tx.$queryRaw<Source[]>`
        SELECT revision, draft FROM ai_itrade_marketing_task_version WHERE record_id = ${recordId} AND revision = ${row.sourceRevision}`;
      if (sources.length !== 1 || sources[0].draft?.enterpriseId !== scope.enterpriseId) throw storage();
      return { format: "ai-itrade-marketing-result/v1" as const, exportedAt: new Date().toISOString(),
        generation: this.summary(row, scope), source: sources[0], version: versions[0], ...(row.plan ? { planBinding: row.plan.binding } : {}) };
    });
  }

  private selection(enterpriseId: string, recordId: string, event: string) {
    return { enterpriseId, recordId, kind: "marketing-task" as const, event: "marketing-task." + event };
  }

  private prepare(request: ClientRequest, scope: BusinessScope, row: StoredRequest, source: Source): Prepared {
    if (row.workspaceId !== scope.workspaceId || row.requesterMemberId !== scope.memberId) throw bindingConflict();
    if (!source.draft.languages.includes(row.language) || row.promptVersion !== MARKETING_PROMPT_VERSION) throw storage();
    const context: MarketingModelContext = Object.freeze({ projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId,
      ...(typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId) ? { correlationId: request.correlationId } : {}) });
    return { context, row, input: Object.freeze({ idempotencyKey: row.idempotencyKey, input: Object.freeze({
      product: source.draft.product, markets: source.draft.markets.join("、"), countries: source.draft.countries.join("、"),
      language: row.language, goal: row.plan?.goal ?? marketingCopyGoal(source.draft),
    }) }) };
  }

  private async reconcile(request: ClientRequest, prepared: Prepared): Promise<MarketingGenerationDetail> {
    const { row, context } = prepared;
    // Terminal business results are durable; refresh/relogin never manufactures another model call.
    if (row.status === "succeeded" || row.status === "failed") return this.detail(request, row.recordId, row.id, { enterpriseId: row.enterpriseId });
    let result: MarketingModelResult;
    try { result = row.runId ? await this.model.read(context, row.runId) : await this.model.submit(context, prepared.input); }
    catch (error) {
      // Keep original identity/permission/conflict rejection semantics without forwarding a provider message.
      if (error instanceof HttpException && [401, 403, 409, 410, 429].includes(error.getStatus())) {
        const status = error.getStatus();
        const code = ({ 401: "SESSION_REQUIRED", 403: "ACCESS_DENIED", 409: "VERSION_CONFLICT", 410: "MODEL_CONTENT_EXPIRED", 429: "MODEL_RATE_LIMITED" } as Record<number, string>)[status];
        throw new HttpException({ code, message: code }, status);
      }
      throw new ServiceUnavailableException({ code: "MARKETING_MODEL_UNAVAILABLE", message: "Generation status is uncertain; refresh this request to retry with its original idempotency key" });
    }
    if (!result) throw storage();
    // Snapshot only business output before awaiting the second gate; never retain a mutable provider object/usage ledger.
    result = Object.freeze({ runId: result.runId, status: result.status, promptVersion: result.promptVersion, text: result.text });
    if (typeof result.runId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(result.runId) || !["queued", "running", "succeeded", "failed"].includes(result.status)
      || result.promptVersion !== MARKETING_PROMPT_VERSION || (row.runId !== null && row.runId !== result.runId)
      || (result.status === "succeeded" && (typeof result.text !== "string" || !result.text.trim() || result.text.length > 20000))) throw storage();
    return this.access.run(request, "operate", this.selection(row.enterpriseId, row.recordId, "generation-settle"), async scope => {
      if (scope.projectId !== context.projectId || scope.workspaceId !== context.workspaceId || scope.memberId !== context.memberId) throw bindingConflict();
      const current = await this.readRequest(scope, row.recordId, row.id, request);
      if (current.requesterMemberId !== scope.memberId || current.workspaceId !== context.workspaceId || current.idempotencyKey !== row.idempotencyKey || current.sourceRevision !== row.sourceRevision
        || current.language !== row.language || (current.runId !== null && current.runId !== result.runId)) throw bindingConflict();
      const source = await this.source(scope, row.recordId);
      if (source.revision !== row.sourceRevision) throw sourceConflict();
      if (current.status === "succeeded" || current.status === "failed") return this.readDetail(scope, row.recordId, row.id, request);
      // Concurrent polls cannot regress running to queued. The gate serializes through the original ScopedRecord lock.
      const status = current.status === "running" && result.status === "queued" ? "running" : result.status;
      one(await scope.tx.$executeRaw`
        UPDATE ai_itrade_marketing_generation SET ai_run_id = ${result.runId}, status = ${status},
          result_revision = ${status === "succeeded" ? 1 : 0}, error_code = ${status === "failed" ? "MODEL_FAILED" : null}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${row.id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId} AND record_id = ${row.recordId}
          AND requester_member_id = ${scope.memberId} AND source_revision = ${row.sourceRevision}
          AND (ai_run_id IS NULL OR ai_run_id = ${result.runId}) AND result_revision = 0`);
      if (status === "succeeded") {
        await this.appendVersion(scope, { ...current, runId: result.runId }, 1, result.text!.trim(), "generated");
        await this.campaigns?.ensureForGenerationInTransaction({ ...scope, recordId: row.recordId }, { taskId: row.recordId, generationId: row.id, resultRevision: 1 });
      }
      return this.readDetail(scope, row.recordId, row.id, request);
    });
  }

  private async source(scope: BusinessScope, recordId: string): Promise<Source> {
    const rows = await scope.tx.$queryRaw<Source[]>`
      SELECT t.revision, v.draft FROM ai_itrade_marketing_task t
        JOIN ai_itrade_marketing_task_version v ON v.record_id = t.record_id AND v.revision = t.revision
        JOIN ai_itrade_scoped_record r ON r.id = t.record_id
      WHERE r.id = ${recordId} AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
        AND r.kind = 'marketing-task' AND r.status = 'active'
        AND (${wide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
            AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId}))`;
    if (rows.length !== 1) throw new NotFoundException("Marketing task unavailable");
    if (rows[0].draft?.enterpriseId !== scope.enterpriseId) throw storage();
    return rows[0];
  }

  private async readRequest(scope: BusinessScope, recordId: string, id: string, request: ClientRequest): Promise<StoredRequest> {
    const rows = await scope.tx.$queryRaw<StoredRequest[]>`
      SELECT g.id, g.record_id AS "recordId", g.enterprise_id AS "enterpriseId", g.source_revision AS "sourceRevision",
        (t.revision = g.source_revision) AS "sourceIsCurrent", g.language, g.status, g.result_revision AS "resultRevision",
        g.requester_member_id AS "requesterMemberId", g.workspace_id AS "workspaceId", g.idempotency_key AS "idempotencyKey", g.ai_run_id AS "runId",
        g.prompt_version AS "promptVersion", g.error_code AS "errorCode", COALESCE(ar.status = 'unknown', false) AS "outcomeUncertain", g.created_at AS "createdAt", g.updated_at AS "updatedAt"
      FROM ai_itrade_marketing_generation g JOIN ai_itrade_scoped_record r ON r.id = g.record_id
        JOIN ai_itrade_marketing_task t ON t.record_id = r.id
        LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id
      WHERE g.id = ${id} AND g.record_id = ${recordId} AND g.project_id = ${scope.projectId} AND g.enterprise_id = ${scope.enterpriseId}
        AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id AND r.kind = 'marketing-task' AND r.status = 'active'
        AND (${wide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id AND a.project_id = r.project_id
            AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId}))`;
    if (rows.length !== 1) throw new NotFoundException("Marketing generation unavailable");
    if (this.planBindings) rows[0].plan = await this.planBindings.read(scope, request, rows[0]);
    return rows[0];
  }

  private summary(row: StoredRequest, scope: BusinessScope): MarketingGenerationSummary {
    // Explicit DTO projection: never expose internal idempotency key, prompt, or raw model error/usage.
    return { id: row.id, recordId: row.recordId, enterpriseId: row.enterpriseId, sourceRevision: row.sourceRevision,
      sourceIsCurrent: row.sourceIsCurrent, language: row.language, status: row.status, resultRevision: row.resultRevision,
      requestedByCurrentMember: row.requesterMemberId === scope.memberId, runId: row.runId, promptVersion: MARKETING_PROMPT_VERSION,
      errorCode: row.errorCode, outcomeUncertain: row.outcomeUncertain === true, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
  }

  private async readDetail(scope: BusinessScope, recordId: string, id: string, request: ClientRequest): Promise<MarketingGenerationDetail> {
    const row = await this.readRequest(scope, recordId, id, request);
    return { generation: this.summary(row, scope), versions: await this.versions(scope, row), ...(row.plan ? { planBinding: row.plan.binding } : {}) };
  }

  private requirePlan<T extends object>(value: T): T & { planBinding: PlanGenerationBinding } {
    if (!("planBinding" in value) || !value.planBinding || typeof value.planBinding !== "object") throw new NotFoundException("Marketing plan generation unavailable");
    return value as T & { planBinding: PlanGenerationBinding };
  }
  async submitFromPlan(request: ClientRequest, recordId: string, body: SubmitPlanGeneration): Promise<PlanGenerationDetail> {
    return this.requirePlan(await this.submit(request, recordId, { enterpriseId: body.enterpriseId, expectedSourceRevision: body.expectedSourceRevision,
      language: body.language, requestKey: body.requestKey }, body));
  }
  async listFromPlan(request: ClientRequest, recordId: string, query: PlanGenerationListQuery): Promise<PlanGenerationPage> {
    return await this.listScoped(request, recordId, query, true) as PlanGenerationPage;
  }
  async detailFromPlan(request: ClientRequest, recordId: string, id: string, query: PlanGenerationQuery): Promise<PlanGenerationDetail> {
    return this.requirePlan(await this.detail(request, recordId, id, query));
  }
  async refreshFromPlan(request: ClientRequest, recordId: string, id: string, query: PlanGenerationQuery): Promise<PlanGenerationDetail> {
    return this.requirePlan(await this.refresh(request, recordId, id, query));
  }
  async saveFromPlan(request: ClientRequest, recordId: string, id: string, body: SavePlanGeneration): Promise<PlanGenerationDetail> {
    return this.requirePlan(await this.saveResult(request, recordId, id, body));
  }
  async exportFromPlan(request: ClientRequest, recordId: string, id: string, revision: string, query: PlanGenerationQuery): Promise<PlanGenerationExport> {
    return this.requirePlan(await this.exportVersion(request, recordId, id, revision, query));
  }

  private async versions(scope: BusinessScope, row: StoredRequest, revision = 0): Promise<MarketingResultVersion[]> {
    const rows = await scope.tx.$queryRaw<StoredVersion[]>`
      SELECT v.revision, v.text, v.origin, v.actor_member_id AS "actorMemberId", v.ai_run_id AS "runId",
        v.prompt_version AS "promptVersion", v.created_at AS "createdAt"
      FROM ai_itrade_marketing_result_version v JOIN ai_itrade_marketing_generation g ON g.id = v.generation_id
      WHERE g.id = ${row.id} AND g.record_id = ${row.recordId} AND g.project_id = ${scope.projectId} AND g.enterprise_id = ${scope.enterpriseId}
        AND (${revision}::integer = 0 OR v.revision = ${revision}) ORDER BY v.revision DESC LIMIT 1001`;
    if (rows.length > 1000 || rows.some(v => v.runId !== row.runId || v.promptVersion !== MARKETING_PROMPT_VERSION)) throw storage();
    return rows.map(v => ({ ...v, createdAt: iso(v.createdAt) }));
  }

  private async appendVersion(scope: BusinessScope, row: StoredRequest, revision: number, text: string, origin: "generated" | "edited") {
    if (!row.runId) throw storage();
    one(await scope.tx.$executeRaw`
      INSERT INTO ai_itrade_marketing_result_version
        (generation_id, revision, text, origin, actor_member_id, ai_run_id, prompt_version, created_at)
      VALUES (${row.id}, ${revision}, ${text}, ${origin}, ${scope.memberId}, ${row.runId}, ${MARKETING_PROMPT_VERSION}, CURRENT_TIMESTAMP)`);
  }
}
