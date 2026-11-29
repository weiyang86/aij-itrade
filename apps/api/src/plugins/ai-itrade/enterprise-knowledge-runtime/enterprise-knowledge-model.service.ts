import { HttpException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import { ITradeFixedAgentModelService } from "../model-execution/fixed-agent-model.service";
import type { AiCenterRunDriver, AiProjectScope, MarketingModelContext, MarketingModelStore } from "../model-execution/types";
import { ENTERPRISE_KNOWLEDGE_AGENT_CODE as CODE, ENTERPRISE_KNOWLEDGE_PROMPT_VERSION as VERSION,
  ENTERPRISE_KNOWLEDGE_INSTRUCTIONS, ENTERPRISE_KNOWLEDGE_INPUT_FIELDS, ENTERPRISE_KNOWLEDGE_MAX_LENGTHS, ENTERPRISE_KNOWLEDGE_MAX_OUTPUT_TOKENS } from "./prompt";
import { copyKnowledgeModelInput, exactKeys, knowledgeFailure, record } from "./projection";
import type { KnowledgeModelInput, KnowledgeModelResult } from "./types";

const identifier = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value);
function copyContext(raw: MarketingModelContext): MarketingModelContext {
  const c = record(raw);
  if (!c || !exactKeys(c, ["projectId", "workspaceId", "memberId", ...(Object.hasOwn(c, "correlationId") ? ["correlationId"] : [])]) ||
      !identifier(c.projectId) || !identifier(c.workspaceId) || !identifier(c.memberId) ||
      (c.correlationId !== undefined && (typeof c.correlationId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$(?![\s\S])/.test(c.correlationId)))) knowledgeFailure(400, "MODEL_SCOPE_REQUIRED");
  return { projectId: c.projectId, workspaceId: c.workspaceId, memberId: c.memberId,
    ...(c.correlationId === undefined ? {} : { correlationId: c.correlationId as string }) };
}
/** No executor, budget or queue here. Original fixed-agent base remains the model owner bridge. */
export class ITradeEnterpriseKnowledgeModelService extends ITradeFixedAgentModelService<KnowledgeModelInput> {
  constructor(private readonly bindingStore: MarketingModelStore, runs: AiCenterRunDriver, projects: AiProjectScope) {
    super(bindingStore, runs, projects, Object.freeze({ agentCode: CODE, promptVersion: VERSION,
      instructions: ENTERPRISE_KNOWLEDGE_INSTRUCTIONS, inputFields: ENTERPRISE_KNOWLEDGE_INPUT_FIELDS, maxLengths: ENTERPRISE_KNOWLEDGE_MAX_LENGTHS }));
  }
  override submit(rawContext: MarketingModelContext, raw: KnowledgeModelInput): Promise<KnowledgeModelResult> {
    return this.bindingSafe(async () => {
      const context = copyContext(rawContext), input = copyKnowledgeModelInput(raw);
      // Additional business ceiling, checked before charged original admission. The base validates
      // the exact fixed prompt; admission still owns grants, reservations and configuration races.
      await this.bindingStore.$transaction(async tx => {
        const c = await tx.scopedConfig.findUnique({ where: { scope_scopeId_pluginCode_configKey: {
          scope: "project", scopeId: context.projectId, pluginCode: "aij-ai", configKey: "ai.center.catalog"
        } }, select: { configValue: true, status: true, deletedAt: true, valueType: true } });
        if (!c || c.status !== "active" || c.deletedAt || c.valueType !== "string") knowledgeFailure(503, "MODEL_CONFIGURATION_UNAVAILABLE");
        const catalog = record(JSON.parse(c.configValue));
        const agent = Array.isArray(catalog?.agents) ? catalog.agents.map(record).find(a => a?.code === CODE) : undefined;
        const model = Array.isArray(catalog?.models) ? catalog.models.map(record).find(m => m?.code === agent?.modelCode) : undefined;
        this.assertLimit(model);
      });
      const result = await super.submit(context, input);
      const row = await this.binding(context, result.runId, input);
      await this.assertTrace(context, row.jobId, result);
      return { ...result, jobId: row.jobId };
    });
  }
  override read(rawContext: MarketingModelContext, runId: string, expected?: KnowledgeModelInput): Promise<KnowledgeModelResult> {
    return this.bindingSafe(async () => {
      const context = copyContext(rawContext);
      if (!expected) knowledgeFailure(400, "KNOWLEDGE_MODEL_INPUT_REQUIRED");
      const input = copyKnowledgeModelInput(expected);
      // Verify the bound intent's original input BEFORE read/reconciliation, not just after it.
      const before = await this.binding(context, runId, input);
      const result = await super.read(context, runId);
      const after = await this.binding(context, result.runId, input);
      if (result.runId !== runId || before.jobId !== after.jobId) knowledgeFailure(409, "MODEL_RUN_CHANGED");
      await this.assertTrace(context, after.jobId, result);
      return { ...result, jobId: after.jobId };
    });
  }
  private assertLimit(model: Record<string, unknown> | undefined) {
    if (!model || !Number.isSafeInteger(model.maxOutputTokens) || (model.maxOutputTokens as number) < 1 ||
        (model.maxOutputTokens as number) > ENTERPRISE_KNOWLEDGE_MAX_OUTPUT_TOKENS) knowledgeFailure(503, "MODEL_CONFIGURATION_UNAVAILABLE");
  }
  private async binding(context: MarketingModelContext, runId: string, input: KnowledgeModelInput) {
    if (!identifier(runId)) knowledgeFailure(400, "MODEL_RUN_INVALID");
    const row = await this.bindingStore.aiAgentRun.findFirst({ where: {
      id: runId, projectId: context.projectId, workspaceId: context.workspaceId, memberId: context.memberId, agentCode: CODE
    }, select: { id: true, projectId: true, workspaceId: true, memberId: true, agentCode: true, jobId: true,
      input: true, idempotencyKey: true, snapshot: true } });
    if (!row || row.id !== runId || row.projectId !== context.projectId || row.workspaceId !== context.workspaceId ||
        row.memberId !== context.memberId || row.agentCode !== CODE || !identifier(row.jobId)) knowledgeFailure(404, "MODEL_RUN_UNAVAILABLE");
    if (row.idempotencyKey !== input.idempotencyKey || !isDeepStrictEqual(row.input, input.input)) knowledgeFailure(409, "MODEL_INTENT_CHANGED");
    this.assertLimit(record(record(row.snapshot)?.model));
    return row;
  }
  private async assertTrace(context: MarketingModelContext, jobId: string, result: Omit<KnowledgeModelResult, "jobId">) {
    if (!result.traceId) return;
    if (!identifier(result.traceId) || !identifier(result.modelCode) || !identifier(result.providerCode)) knowledgeFailure(409, "MODEL_TRACE_CHANGED");
    const trace = await this.bindingStore.aiExecutionTrace.findFirst({ where: { id: result.traceId, jobId,
      projectId: context.projectId, capabilityCode: "text.generate", modelCode: result.modelCode, providerCode: result.providerCode },
      select: { id: true, status: true } });
    if (!trace || trace.id !== result.traceId || (result.status === "succeeded" && trace.status !== "succeeded")) knowledgeFailure(409, "MODEL_TRACE_CHANGED");
  }
  private async bindingSafe(operation: () => Promise<KnowledgeModelResult>): Promise<KnowledgeModelResult> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof HttpException && [400, 401, 403, 404, 409, 410, 429].includes(error.getStatus())) {
        const code = ({ 400: "MODEL_INPUT_INVALID", 401: "MODEL_SESSION_REQUIRED", 403: "MODEL_ACCESS_DENIED", 404: "MODEL_RUN_UNAVAILABLE",
          409: "MODEL_CONFLICT", 410: "MODEL_CONTENT_EXPIRED", 429: "MODEL_RATE_LIMITED" } as Record<number, string>)[error.getStatus()];
        knowledgeFailure(error.getStatus(), code);
      }
      knowledgeFailure(503, "MODEL_UNAVAILABLE");
    }
  }
}
