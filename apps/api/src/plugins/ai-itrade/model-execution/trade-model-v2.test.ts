import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { HttpException } from "@nestjs/common";
import { ITradeTradeDocumentModelService, TRADE_V2_AGENT_CODE, TRADE_V2_INSTRUCTIONS, TRADE_V2_INPUT_FIELDS } from "./trade-model-v2.service";
import { ITradeAnalysisDocumentModelService, TRADE_ANALYSIS_V2_AGENT_CODE, TRADE_ANALYSIS_V2_INSTRUCTIONS, TRADE_ANALYSIS_V2_INPUT_FIELDS } from "./trade-analysis-model-v2.service";
import { TRADE_AGENT_CODE, TRADE_INSTRUCTIONS, TRADE_INPUT_FIELDS } from "./trade-model.service";
import { TRADE_ANALYSIS_AGENT_CODE, TRADE_ANALYSIS_INSTRUCTIONS, TRADE_ANALYSIS_INPUT_FIELDS } from "./trade-analysis-model.service";
import type { AiCenterRunDriver, MarketingModelStore } from "./types";

const context = { projectId: "synthetic-project", workspaceId: "synthetic-workspace", memberId: "synthetic-member" };
function fixture() {
  const specifications = [[TRADE_AGENT_CODE, TRADE_INSTRUCTIONS, TRADE_INPUT_FIELDS], [TRADE_ANALYSIS_AGENT_CODE, TRADE_ANALYSIS_INSTRUCTIONS, TRADE_ANALYSIS_INPUT_FIELDS],
    [TRADE_V2_AGENT_CODE, TRADE_V2_INSTRUCTIONS, TRADE_V2_INPUT_FIELDS], [TRADE_ANALYSIS_V2_AGENT_CODE, TRADE_ANALYSIS_V2_INSTRUCTIONS, TRADE_ANALYSIS_V2_INPUT_FIELDS]] as const;
  const agents = specifications.map(([code, instructions, inputFields]) => ({ code, instructions: String(instructions), inputFields: [...inputFields],
    outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "synthetic-model" }));
  const rows = agents.map(agent => ({ ...context, id: agent.code + "-run", agentCode: agent.code, jobId: agent.code + "-job",
    contentPurgedAt: null, expiresAt: new Date(Date.now() + 60_000),
    snapshot: { agent, skills: [], model: { code: "synthetic-model", providerCode: "synthetic-provider", capability: "text" }, provider: { code: "synthetic-provider" } } }));
  const calls: { kind: string; code: string; input?: unknown }[] = [];
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string", configValue: JSON.stringify({ agents }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(operation: (scope: Prisma.TransactionClient) => Promise<T>) => operation(tx),
    aiAgentRun: { findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(row => Object.entries(where).every(([key, value]) => row[key as keyof typeof row] === value)) ?? null },
    aiExecutionTrace: { findFirst: async () => ({ id: "synthetic-trace", status: "succeeded", promptTokens: 1, completionTokens: 1, costSource: "unreported", costAmountNanos: null, costCurrency: null }) }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = {
    submit: async (_member, _workspace, code, input) => { const row = rows.find(item => item.agentCode === code)!; calls.push({ kind: "submit", code, input });
      return { id: row.id, agentCode: code, status: "queued", output: null, failureCode: null }; },
    read: async (_member, _workspace, id) => { const row = rows.find(item => item.id === id)!; calls.push({ kind: "read", code: row.agentCode });
      return { id, agentCode: row.agentCode, status: "succeeded", output: "Synthetic result", failureCode: null }; }
  };
  const projects = { projectId: async () => context.projectId };
  return { recognition: new ITradeTradeDocumentModelService(store, driver, projects), analysis: new ITradeAnalysisDocumentModelService(store, driver, projects), calls, rows, agents };
}
test("five exact document types use original fixed v2 execution without recategorization", async () => {
  for (const documentType of ["contract", "invoice", "packing-list", "customs", "other"] as const) {
    const state = fixture(), input = { idempotencyKey: "synthetic-key", input: { documentType, text: "合成来源" } };
    const recognized = await state.recognition.submit(context, input);
    const analyzed = await state.analysis.submit(context, { ...input, input: { ...input.input, fieldsJson: "[]" } });
    assert.equal(recognized.promptVersion, "itrade-trade-recognition/v2"); assert.equal(analyzed.promptVersion, "itrade-trade-analysis/v2");
    assert.deepEqual(state.calls.map(call => call.code), [TRADE_V2_AGENT_CODE, TRADE_ANALYSIS_V2_AGENT_CODE]);
    assert.equal((state.calls[0].input as typeof input).input.documentType, documentType);
  }
});
test("saved v1 prompt versions read only their original pins and cannot reconcile v2 or foreign Runs", async () => {
  const state = fixture();
  assert.equal((await state.recognition.read(context, TRADE_AGENT_CODE + "-run", "itrade-trade-recognition/v1")).promptVersion, "itrade-trade-recognition/v1");
  assert.equal((await state.analysis.read(context, TRADE_ANALYSIS_AGENT_CODE + "-run", "itrade-trade-analysis/v1")).promptVersion, "itrade-trade-analysis/v1");
  const before = state.calls.length;
  for (const operation of [state.recognition.read(context, TRADE_V2_AGENT_CODE + "-run", "itrade-trade-recognition/v1"),
    state.analysis.read({ ...context, memberId: "foreign" }, TRADE_ANALYSIS_V2_AGENT_CODE + "-run", "itrade-trade-analysis/v2")]) {
    await assert.rejects(operation, error => error instanceof HttpException && error.getStatus() === 404);
  }
  assert.equal(state.calls.length, before);
});
test("v2 rejects arbitrary selectors, malformed input, excess bytes and changed instructions before admission", async () => {
  const state = fixture(), input = { idempotencyKey: "synthetic-key", input: { documentType: "other" as const, text: "合成来源" } };
  for (const raw of [{ ...input, agentCode: "foreign" }, { ...input, input: { ...input.input, text: "x".repeat(60001) } },
    { ...input, input: { ...input.input, text: "\ud800" } }]) await assert.rejects(state.recognition.submit(context, raw), HttpException);
  await assert.rejects(state.analysis.submit(context, { ...input, input: { ...input.input, fieldsJson: "{}" } }), HttpException);
  await assert.rejects(state.recognition.submit(context, input, "foreign" as never), HttpException);
  state.agents.find(agent => agent.code === TRADE_V2_AGENT_CODE)!.instructions = "changed";
  await assert.rejects(state.recognition.submit(context, input), HttpException);
  assert.equal(state.calls.length, 0);
});
