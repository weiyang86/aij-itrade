import { HttpException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import { AiContextCapacityExceededException } from "../../aij-ai/ai-center-provider";
import { AiBudgetExceededException } from "../../aij-ai/ai-provider";
import type { AiCenterRunDriver, AiCenterRunResult, AiProjectScope, MarketingModelContext,
  MarketingModelResult, MarketingModelStore } from "./types";

export type FixedAgentInput = Readonly<{ idempotencyKey: string; input: Readonly<Record<string, string>> }>;
/** Trusted composition constant, never an HTTP/DB-provided instruction or arbitrary agent selector. */
export type FixedAgentSpecification = Readonly<{ agentCode: string; promptVersion: string; instructions: string;
  inputFields: readonly string[]; maxLengths: Readonly<Record<string, number>> }>;

const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const codePattern = /^[a-z][a-z0-9-]{1,62}$/;
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
function fail(status: number, code: string): never { throw new HttpException({ code, message: code }, status); }
function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort());
}
function contextCopy(raw: MarketingModelContext): MarketingModelContext {
  const value = object(raw);
  if (!value || !exactKeys(value, ["projectId", "workspaceId", "memberId", ...(Object.hasOwn(value, "correlationId") ? ["correlationId"] : [])]) ||
      [value.projectId, value.workspaceId, value.memberId].some(v => typeof v !== "string" || !idPattern.test(v)) ||
      (value.correlationId !== undefined && (typeof value.correlationId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(value.correlationId)))) {
    fail(400, "MODEL_SCOPE_REQUIRED");
  }
  return { projectId: value.projectId as string, workspaceId: value.workspaceId as string, memberId: value.memberId as string,
    ...(value.correlationId === undefined ? {} : { correlationId: value.correlationId as string }) };
}
function inputCopy<T extends FixedAgentInput>(raw: T, specification: FixedAgentSpecification): T {
  const value = object(raw), input = object(value?.input);
  if (!value || !exactKeys(value, ["idempotencyKey", "input"]) || typeof value.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(value.idempotencyKey) || !input || !exactKeys(input, specification.inputFields) ||
      specification.inputFields.some(k => typeof input[k] !== "string" || !(input[k] as string).trim() ||
        (input[k] as string).length > specification.maxLengths[k] || (input[k] as string).includes("\0"))) fail(400, "MODEL_INPUT_INVALID");
  // Copy before the first await; a caller cannot mutate the submitted scope or content mid-flight.
  return { idempotencyKey: value.idempotencyKey, input: Object.fromEntries(specification.inputFields.map(k => [k, input[k]])) } as T;
}
function assertPrompt(raw: unknown, specification: FixedAgentSpecification) {
  const agent = object(raw);
  if (!agent || agent.code !== specification.agentCode || agent.instructions !== specification.instructions || agent.outputFormat !== "text" ||
      !Array.isArray(agent.inputFields) || !isDeepStrictEqual([...agent.inputFields].sort(), [...specification.inputFields].sort()) ||
      !isDeepStrictEqual(agent.skillCodes, []) || !isDeepStrictEqual(agent.outputFields, [])) fail(503, "MODEL_CONFIGURATION_UNAVAILABLE");
}

/** Fixed business projection over AIJ admission, queue, reconciliation, permissions and Trace owners. */
export class ITradeFixedAgentModelService<T extends FixedAgentInput> {
  constructor(private readonly store: MarketingModelStore, private readonly runs: AiCenterRunDriver, private readonly projects: AiProjectScope,
    private readonly specification: FixedAgentSpecification) {}

  submit(rawContext: MarketingModelContext, rawInput: T): Promise<MarketingModelResult> {
    return this.safe(async () => {
      const context = contextCopy(rawContext), input = inputCopy(rawInput, this.specification);
      await this.assertProject(context, true);
      const run = await this.runs.submit(context.memberId, context.workspaceId, this.specification.agentCode, input, context.correlationId);
      await this.assertProject(context);
      const row = await this.locate(context, run.id);
      return this.project(run, row, context);
    });
  }

  read(rawContext: MarketingModelContext, runId: string): Promise<MarketingModelResult> {
    return this.safe(async () => {
      const context = contextCopy(rawContext);
      if (typeof runId !== "string" || !idPattern.test(runId)) fail(400, "MODEL_RUN_INVALID");
      await this.assertProject(context);
      // Reject arbitrary AI runs BEFORE invoking reconciliation; the original read still checks aiRead.
      const before = await this.locate(context, runId);
      const run = await this.runs.read(context.memberId, context.workspaceId, runId);
      await this.assertProject(context);
      const after = await this.locate(context, runId);
      if (before.jobId !== after.jobId || !isDeepStrictEqual(before.snapshot, after.snapshot)) fail(409, "MODEL_RUN_CHANGED");
      return this.project(run, after, context);
    });
  }

  private async assertProject(context: MarketingModelContext, checkCatalog = false) {
    // No original submit/read, credential resolution, provider IO or polling inside this short transaction.
    await this.store.$transaction(async tx => {
      if (await this.projects.projectId(tx) !== context.projectId) fail(404, "MODEL_RUN_UNAVAILABLE");
      if (!checkCatalog) return;
      const catalog = await tx.scopedConfig.findUnique({
        where: { scope_scopeId_pluginCode_configKey: { scope: "project", scopeId: context.projectId, pluginCode: "aij-ai", configKey: "ai.center.catalog" } },
        select: { configValue: true, status: true, deletedAt: true, valueType: true }
      });
      if (!catalog || catalog.status !== "active" || catalog.deletedAt || catalog.valueType !== "string") fail(503, "MODEL_CONFIGURATION_UNAVAILABLE");
      const parsed = object(JSON.parse(catalog.configValue));
      const agent = Array.isArray(parsed?.agents) ? parsed.agents.map(object).find(a => a?.code === this.specification.agentCode) : undefined;
      assertPrompt(agent, this.specification);
      // AIJ admission remains the authority for publication, provider, SecretRef, budget and grants.
    });
  }

  private async locate(context: MarketingModelContext, id: string) {
    if (typeof id !== "string" || !idPattern.test(id)) fail(503, "MODEL_RESULT_INVALID");
    const row = await this.store.aiAgentRun.findFirst({
      where: { id, projectId: context.projectId, workspaceId: context.workspaceId, memberId: context.memberId, agentCode: this.specification.agentCode },
      select: { id: true, projectId: true, workspaceId: true, memberId: true, agentCode: true, jobId: true, snapshot: true, expiresAt: true, contentPurgedAt: true }
    });
    if (!row || row.id !== id || row.projectId !== context.projectId || row.workspaceId !== context.workspaceId ||
        row.memberId !== context.memberId || row.agentCode !== this.specification.agentCode) fail(404, "MODEL_RUN_UNAVAILABLE");
    if (row.contentPurgedAt || row.expiresAt.getTime() <= Date.now()) fail(410, "MODEL_CONTENT_EXPIRED");
    const snapshot = object(row.snapshot);
    if (!snapshot || Object.hasOwn(snapshot, "source") || !isDeepStrictEqual(snapshot.skills, [])) fail(404, "MODEL_RUN_UNAVAILABLE");
    assertPrompt(snapshot.agent, this.specification);
    const model = object(snapshot.model), provider = object(snapshot.provider), agent = object(snapshot.agent)!;
    if (!model || !provider || model.capability !== "text" || typeof model.code !== "string" || !codePattern.test(model.code) ||
        typeof provider.code !== "string" || !codePattern.test(provider.code) || model.providerCode !== provider.code || agent.modelCode !== model.code) {
      fail(503, "MODEL_CONFIGURATION_UNAVAILABLE");
    }
    return { ...row, modelCode: model.code, providerCode: provider.code };
  }

  private async project(run: AiCenterRunResult, row: Awaited<ReturnType<ITradeFixedAgentModelService<T>["locate"]>>, context: MarketingModelContext): Promise<MarketingModelResult> {
    if (run.id !== row.id || run.agentCode !== this.specification.agentCode) fail(404, "MODEL_RUN_UNAVAILABLE");
    const status = run.status === "unknown" ? "failed" : run.status;
    if (!["queued", "running", "succeeded", "failed"].includes(status)) fail(503, "MODEL_RESULT_INVALID");
    const result: MarketingModelResult = { runId: run.id, status: status as MarketingModelResult["status"], promptVersion: this.specification.promptVersion,
      modelCode: row.modelCode, providerCode: row.providerCode };
    if (status === "succeeded") {
      if (typeof run.output !== "string" || !run.output.trim() || Buffer.byteLength(run.output) > 64000) fail(503, "MODEL_RESULT_INVALID");
      result.text = redactAiExternalText(run.output);
    }
    if (status === "failed") result.errorCode = run.status === "unknown" ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED";
    const trace = await this.store.aiExecutionTrace.findFirst({
      where: { jobId: row.jobId, projectId: context.projectId, capabilityCode: "text.generate", modelCode: row.modelCode, providerCode: row.providerCode },
      orderBy: { attempt: "desc" },
      select: { id: true, status: true, promptTokens: true, completionTokens: true, costAmountNanos: true, costCurrency: true, costSource: true }
    });
    if (trace) {
      if (!idPattern.test(trace.id)) fail(503, "MODEL_RESULT_INVALID");
      result.traceId = trace.id;
      if (status === "succeeded" && trace.status === "succeeded") {
        const usage: NonNullable<MarketingModelResult["usage"]> = {};
        for (const key of ["promptTokens", "completionTokens"] as const) {
          const value = trace[key];
          if (value !== null && Number.isSafeInteger(value) && value >= 0) usage[key] = value;
        }
        if (trace.costSource === "provider_reported" && trace.costAmountNanos !== null && trace.costAmountNanos >= 0n &&
            trace.costCurrency && /^[A-Z]{3}$/.test(trace.costCurrency)) {
          usage.costAmountNanos = trace.costAmountNanos.toString(); usage.costCurrency = trace.costCurrency;
        }
        if (Object.keys(usage).length) result.usage = usage;
      }
    }
    if (row.expiresAt.getTime() <= Date.now()) fail(410, "MODEL_CONTENT_EXPIRED");
    return result;
  }

  private async safe(operation: () => Promise<MarketingModelResult>): Promise<MarketingModelResult> {
    try { return await operation(); }
    catch (error) {
      // Never forward provider/Prisma/SecretRef exception messages, responses, causes or input.
      if (error instanceof AiContextCapacityExceededException) fail(503, "MODEL_CONTEXT_LIMIT");
      if (error instanceof AiBudgetExceededException) fail(429, error.reason === 'requests' ? "MODEL_REQUEST_LIMIT_REACHED" : "MODEL_BUDGET_EXHAUSTED");
      if (error instanceof HttpException) {
        const status = error.getStatus();
        const code = ({ 400: "MODEL_INPUT_INVALID", 401: "MODEL_SESSION_REQUIRED", 403: "MODEL_ACCESS_DENIED", 404: "MODEL_RUN_UNAVAILABLE",
          409: "MODEL_CONFLICT", 410: "MODEL_CONTENT_EXPIRED", 429: "MODEL_RATE_LIMITED" } as Record<number, string>)[status];
        if (code) fail(status, code);
      }
      fail(503, "MODEL_UNAVAILABLE");
    }
  }
}
