import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ITradeAnalysisModelService, TRADE_ANALYSIS_AGENT_CODE, TRADE_ANALYSIS_INSTRUCTIONS,
  TRADE_ANALYSIS_INPUT_FIELDS, TRADE_ANALYSIS_PROMPT_VERSION, type TradeAnalysisModelInput } from "./trade-analysis-model.service";
import type { AiCenterRunDriver, MarketingModelStore } from "./types";

const context = { projectId: "synthetic-project", workspaceId: "synthetic-workspace", memberId: "synthetic-member" };
const input = (): TradeAnalysisModelInput => ({ idempotencyKey: "synthetic-analysis-001",
  input: { documentType: "invoice", text: "Amount: USD 1200", fieldsJson: '[{"id":"amount","value":"USD 1200"}]' } });
function fixture() {
  let depth = 0, submitted = 0;
  const agent = { code: TRADE_ANALYSIS_AGENT_CODE, instructions: TRADE_ANALYSIS_INSTRUCTIONS, inputFields: [...TRADE_ANALYSIS_INPUT_FIELDS],
    outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "flash" };
  const row = { id: "analysis-run", ...context, memberId: context.memberId, agentCode: agent.code, jobId: "analysis-job",
    snapshot: { agent, skills: [], model: { code: "flash", providerCode: "deepseek", capability: "text" }, provider: { code: "deepseek" } },
    expiresAt: new Date(Date.now() + 600000), contentPurgedAt: null };
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string", configValue: JSON.stringify({ agents: [agent] }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(work: (value: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await work(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: async (query: { where: Record<string, unknown> }) => Object.entries(query.where).every(([key, value]) => row[key as keyof typeof row] === value) ? row : null },
    aiExecutionTrace: { findFirst: async () => ({ id: "analysis-trace", status: "succeeded", promptTokens: 30, completionTokens: 50, costSource: "unreported", costAmountNanos: null, costCurrency: null }) }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = { submit: async (...args) => { assert.equal(depth, 0); submitted++;
    assert.deepEqual(args.slice(0, 3), [context.memberId, context.workspaceId, TRADE_ANALYSIS_AGENT_CODE]);
    return { id: row.id, agentCode: agent.code, status: "queued", output: null, failureCode: null }; },
    read: async () => { assert.equal(depth, 0); return { id: row.id, agentCode: agent.code, status: "succeeded", output: '{"summary":"Synthetic"}', failureCode: null }; } };
  return { service: new ITradeAnalysisModelService(store, driver, { projectId: async () => context.projectId }), row, agent, driver, submitted: () => submitted };
}
const rejects = (operation: Promise<unknown>, status: number) => assert.rejects(operation, error => error instanceof HttpException && error.getStatus() === status);
test("fixed analysis admission preserves original scope and Trace without model work under a business transaction", async () => {
  const f = fixture(), queued = await f.service.submit(context, input());
  assert.equal(queued.status, "queued"); assert.equal(queued.promptVersion, TRADE_ANALYSIS_PROMPT_VERSION);
  const done = await f.service.read(context, f.row.id); assert.equal(done.traceId, "analysis-trace");
  assert.deepEqual(done.usage, { promptTokens: 30, completionTokens: 50 }); assert.equal(f.submitted(), 1);
  f.row.agentCode = "itrade-trade-recognition-v1"; await rejects(f.service.read(context, f.row.id), 404);
});
test("malformed, byte-overflow, unknown selector and changed fixed Prompt reject before paid admission", async () => {
  for (const value of [null, { ...input(), agentCode: "other" }, { ...input(), input: { ...input().input, fieldsJson: "{}" } },
    { ...input(), input: { ...input().input, fieldsJson: "[" } }, { ...input(), input: { ...input().input, text: "合成".repeat(30001) } },
    { ...input(), input: { ...input().input, fieldsJson: JSON.stringify(["合成".repeat(700)]) } },
    { ...input(), input: { ...input().input, text: "x".repeat(60001), fieldsJson: JSON.stringify(["x".repeat(3500)]) } }]) {
    const f = fixture(); await rejects(f.service.submit(context, value as TradeAnalysisModelInput), 400); assert.equal(f.submitted(), 0);
  }
  const f = fixture(); f.agent.instructions = "changed"; await rejects(f.service.submit(context, input()), 503); assert.equal(f.submitted(), 0);
});
test("long Chinese analysis source is preserved while saved-field byte limits remain independent", async () => {
  const state = fixture(), content = "贸".repeat(60_000);
  const fieldsJson = JSON.stringify(["x".repeat(3996)]);
  assert.equal(Buffer.byteLength(fieldsJson), 4000);
  let actual: unknown;
  const original = state.driver.submit;
  state.driver.submit = async (...args) => { actual = args[3]; return original(...args); };
  await state.service.submit(context, { ...input(), input: { documentType: "contract", text: content, fieldsJson } });
  assert.equal((actual as TradeAnalysisModelInput).input.text, content);
  assert.equal(state.submitted(), 1);
});
test("original unknown run remains uncertain and upstream permission errors remain redacted", async () => {
  const f = fixture(); f.driver.read = async () => ({ id: f.row.id, agentCode: f.agent.code, status: "unknown", output: null, failureCode: "UPSTREAM_RESULT_UNCERTAIN" });
  const result = await f.service.read(context, f.row.id); assert.equal(result.errorCode, "MODEL_OUTCOME_UNKNOWN"); assert.equal(f.submitted(), 0);
  f.driver.read = async () => { throw new HttpException("private upstream secret", 403); };
  await assert.rejects(f.service.read(context, f.row.id), error => error instanceof HttpException && error.getStatus() === 403
    && JSON.stringify(error.getResponse()) === JSON.stringify({ code: "MODEL_ACCESS_DENIED", message: "MODEL_ACCESS_DENIED" }));
});
