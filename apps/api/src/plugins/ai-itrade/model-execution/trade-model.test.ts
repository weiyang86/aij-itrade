import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { compileAgent, type AiAgentSnapshot } from "../../aij-ai/ai-center-provider";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ITradeTradeModelService, TRADE_AGENT_CODE, TRADE_INPUT_FIELDS, TRADE_INSTRUCTIONS, TRADE_PROMPT_VERSION,
  TRADE_TEXT_LIMIT, type TradeModelInput } from "./trade-model.service";
import type { AiCenterRunDriver, MarketingModelContext, MarketingModelStore } from "./types";

// Simulated original owner only: no DB, HTTP, Provider request or billing.
const context: MarketingModelContext = { projectId: "project-A", workspaceId: "workspace-A", memberId: "member-A" };
const input = (): TradeModelInput => ({ idempotencyKey: "trade-synthetic-001", input: { documentType: "invoice", text: "Invoice: SYN-001\nAmount: 120 USD" } });
function fixture() {
  let depth = 0, projectId = context.projectId;
  const snapshot = { agent: { code: TRADE_AGENT_CODE, instructions: TRADE_INSTRUCTIONS, inputFields: [...TRADE_INPUT_FIELDS],
    outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "flash" }, skills: [],
    model: { code: "flash", providerCode: "deepseek", capability: "text" }, provider: { code: "deepseek" } };
  const row = { id: "trade-run", projectId, workspaceId: context.workspaceId, memberId: context.memberId, agentCode: TRADE_AGENT_CODE,
    jobId: "job-trade", snapshot, contentPurgedAt: null, expiresAt: new Date(Date.now() + 600000) };
  const calls: { name: string; args: unknown[] }[] = [];
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string",
    configValue: JSON.stringify({ agents: [snapshot.agent] }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(op: (tx: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await op(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: async (q: { where: Record<string, unknown> }) => Object.entries(q.where).every(([k, v]) => row[k as keyof typeof row] === v) ? row : null },
    aiExecutionTrace: { findFirst: async (q: unknown) => { calls.push({ name: "trace", args: [q] }); return { id: "trace-trade", status: "succeeded",
      promptTokens: 33, completionTokens: 24, costSource: "estimated", costAmountNanos: 1n, costCurrency: "CNY" }; } }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = { submit: async (...args) => { assert.equal(depth, 0); calls.push({ name: "submit", args });
    return { id: row.id, agentCode: row.agentCode, status: "queued", output: null, failureCode: null }; },
    read: async (...args) => { assert.equal(depth, 0); calls.push({ name: "read", args }); return { id: row.id, agentCode: row.agentCode,
      status: "succeeded", output: '{"documentType":"invoice","summary":"Synthetic invoice","fields":[]}', failureCode: null }; } };
  return { service: new ITradeTradeModelService(store, driver, { projectId: async () => projectId }), row, snapshot, calls, driver,
    project: (id: string) => { projectId = id; } };
}
const rejected = async (operation: Promise<unknown>, status: number) => assert.rejects(operation, error => error instanceof HttpException && error.getStatus() === status);

test("fixed trade projection preserves original identity/key, separates marketing Agent and returns only original scoped Trace usage", async () => {
  const f = fixture();
  const queued = await f.service.submit(context, input());
  assert.equal(queued.promptVersion, TRADE_PROMPT_VERSION); assert.equal(queued.status, "queued");
  assert.deepEqual(f.calls.find(c => c.name === "submit")?.args, [context.memberId, context.workspaceId, TRADE_AGENT_CODE, input(), undefined]);
  const completed = await f.service.read(context, "trade-run"); assert.equal(completed.traceId, "trace-trade");
  assert.deepEqual(completed.usage, { promptTokens: 33, completionTokens: 24 });
  const query = f.calls.find(c => c.name === "trace")!.args[0] as { where: { projectId: string; jobId: string } };
  assert.equal(query.where.projectId, context.projectId); assert.equal(query.where.jobId, f.row.jobId);
  f.row.agentCode = "itrade-marketing-copy-v1"; await rejected(f.service.read(context, "trade-run"), 404);
});
test("unsupported classification, overlong text, unknown selectors and cross-project identity reject before original admission", async () => {
  for (const raw of [null, { ...input(), agentCode: "arbitrary" }, { ...input(), input: { ...input().input, documentType: "other" } },
    { ...input(), input: { ...input().input, text: "x".repeat(TRADE_TEXT_LIMIT + 1) } },
    { ...input(), input: { ...input().input, text: "合成".repeat(30001) } }, { ...input(), input: { ...input().input, text: "\ud800" } },
    { ...input(), input: { ...input().input, prompt: "override" } }]) {
    const f = fixture(); await rejected(f.service.submit(context, raw as TradeModelInput), 400); assert.equal(f.calls.length, 0);
  }
  const f = fixture(); f.project("foreign-project"); await rejected(f.service.submit(context, input()), 404); assert.equal(f.calls.length, 0);
});
test("60000 Chinese units and 180000 UTF8 bytes reach the original driver unchanged", async () => {
  const state = fixture(), content = "中".repeat(60_000);
  assert.equal(Buffer.byteLength(content, "utf8"), 180_000);
  await state.service.submit(context, { ...input(), input: { ...input().input, text: content } });
  const submitted = state.calls.find(call => call.name === "submit")!.args[3] as TradeModelInput;
  assert.equal(submitted.input.text, content);
  state.driver.submit = async () => { throw new HttpException("AI configured input context too small", 503); };
  await rejected(state.service.submit(context, { ...input(), input: { ...input().input, text: content } }), 503);
});
test("original compileAgent still refuses insufficient context for long Chinese trade input", () => {
  const state = fixture(), content = "中".repeat(60_000);
  const snapshot = { ...state.snapshot, model: { ...state.snapshot.model, contextTokens: 65536, maxOutputTokens: 8192 } } as unknown as AiAgentSnapshot;
  assert.throws(() => compileAgent(snapshot, { documentType: "contract", text: content }), /input context too small/);
  const messages = compileAgent({ ...snapshot, model: { ...snapshot.model, contextTokens: 262144 } }, { documentType: "contract", text: content });
  assert.equal(JSON.parse(messages[1].content).text, content);
});
test("fixed prompt/source fences and original permission errors fail closed without leaking upstream content", async () => {
  const f = fixture(); f.snapshot.agent.instructions = "changed"; await rejected(f.service.submit(context, input()), 503); assert.equal(f.calls.length, 0);
  const wrongMember = fixture(); wrongMember.row.memberId = "foreign-member"; await rejected(wrongMember.service.read(context, "trade-run"), 404);
  const denied = fixture(); denied.driver.read = async () => { throw new HttpException("private upstream raw response", 403); };
  await assert.rejects(denied.service.read(context, "trade-run"), error => error instanceof HttpException && error.getStatus() === 403 &&
    JSON.stringify(error.getResponse()) === JSON.stringify({ code: "MODEL_ACCESS_DENIED", message: "MODEL_ACCESS_DENIED" }));
});
