import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ITradeBusinessQuestionModelService, BUSINESS_QUESTION_AGENT_CODE as CODE, BUSINESS_QUESTION_INPUT_FIELDS as FIELDS,
  BUSINESS_QUESTION_INSTRUCTIONS as PROMPT, BUSINESS_QUESTION_PROMPT_VERSION as VERSION, type BusinessQuestionModelInput } from "./business-question-model.service";
import type { AiCenterRunDriver, MarketingModelStore } from "./types";
import { QUESTION_DEFINITIONS } from "../question-runtime/types";
const context = { projectId: "project", workspaceId: "workspace", memberId: "member" };
const input = (): BusinessQuestionModelInput => ({ idempotencyKey: "question-request-001", input: { questionId: "q2", questionText: QUESTION_DEFINITIONS[1].title,
  snapshotJson: JSON.stringify({ asOf: "2026-11-29T08:00:00.000Z", metrics: QUESTION_DEFINITIONS[1].metrics.map(id => ({ id, value: 1 })) }) } });
function fixture() {
  let depth = 0, submits = 0;
  const agent = { code: CODE, instructions: PROMPT, inputFields: [...FIELDS], outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "flash" };
  const row = { id: "run-question", ...context, agentCode: CODE, jobId: "job-question", expiresAt: new Date(Date.now() + 600000), contentPurgedAt: null,
    snapshot: { agent, skills: [], model: { code: "flash", providerCode: "deepseek", capability: "text" }, provider: { code: "deepseek" } } };
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string", configValue: JSON.stringify({ agents: [agent] }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(fn: (t: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await fn(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: async (q: { where: Record<string, unknown> }) => Object.entries(q.where).every(([key, v]) => row[key as keyof typeof row] === v) ? row : null },
    aiExecutionTrace: { findFirst: async () => ({ id: "trace-question", status: "succeeded", promptTokens: 10, completionTokens: 20, costSource: "unreported" }) }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = { submit: async (...args) => { assert.equal(depth, 0); submits++; assert.equal(args[2], CODE); return { id: row.id, agentCode: CODE, status: "queued", output: null, failureCode: null }; },
    read: async () => ({ id: row.id, agentCode: CODE, status: "succeeded", output: "{}", failureCode: null }) };
  return { service: new ITradeBusinessQuestionModelService(store, driver, { projectId: async () => context.projectId }), agent, row, driver, submits: () => submits };
}
test("fixed question Agent preserves original Run/Trace and no transaction spans provider work", async () => {
  const f = fixture(); assert.equal((await f.service.submit(context, input())).promptVersion, VERSION);
  assert.equal((await f.service.read(context, f.row.id)).traceId, "trace-question"); assert.equal(f.submits(), 1);
});
test("forged fixed question, real input, bad metrics and byte overflow reject before charged admission", async () => {
  const good = input();
  for (const value of [null, { ...good, input: { ...good.input, questionId: "q6" } }, { ...good, input: { ...good.input, questionText: "forged" } },
    { ...good, input: { ...good.input, snapshotJson: '{"synthetic":false,"metrics":[]}' } }, { ...good, input: { ...good.input, snapshotJson: "[" } },
    { ...good, input: { ...good.input, snapshotJson: JSON.stringify({ synthetic: true, metrics: [{ id: "marketing-tasks", value: -1, status: "ready" }] }) } },
    { ...good, input: { ...good.input, snapshotJson: good.input.snapshotJson + " ".repeat(7000) } }]) {
    const f = fixture(); await assert.rejects(f.service.submit(context, value as BusinessQuestionModelInput), e => e instanceof HttpException && e.getStatus() === 400); assert.equal(f.submits(), 0);
  }
});
test("unknown original run remains uncertain without resubmission; fixed prompt drift rejects", async () => {
  const f = fixture(); f.driver.read = async () => ({ id: f.row.id, agentCode: CODE, status: "unknown", output: null, failureCode: "UPSTREAM_RESULT_UNCERTAIN" });
  assert.equal((await f.service.read(context, f.row.id)).errorCode, "MODEL_OUTCOME_UNKNOWN"); assert.equal(f.submits(), 0);
  f.agent.instructions = "changed"; await assert.rejects(f.service.submit(context, input()), e => e instanceof HttpException && e.getStatus() === 503);
});
