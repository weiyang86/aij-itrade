import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ITradeAnalysisDecisionModelService, ANALYSIS_DECISION_AGENT_SPEC, DECISION_AGENT_CODE as CODE, DECISION_INPUT_FIELDS as FIELDS,
  DECISION_INSTRUCTIONS as PROMPT, DECISION_PROMPT_VERSION as VERSION } from "./analysis-decision-model.service";
import type { DecisionModelInput } from "../business-questions/ports";
import { DECISION_IDS } from "../business-questions/decision-types";
import { decisionFacts } from "../business-questions/test-fixture";
import { questionModelProjection } from "../business-questions/question-validation";
import type { AiCenterRunDriver, MarketingModelStore } from "./types";
const context = { projectId: "project", workspaceId: "workspace", memberId: "member" };
const input = (): DecisionModelInput => ({ idempotencyKey: "decision-request-001", input: { questionId: "d30", questionText: "业务综合分析报告", snapshotJson: questionModelProjection(decisionFacts()) } });
function fixture() {
  let depth = 0, submits = 0, reads = 0;
  const agent = { code: CODE, instructions: PROMPT, inputFields: [...FIELDS], outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "flash" };
  const row = { id: "run-decision", ...context, agentCode: CODE, jobId: "job-decision", expiresAt: new Date(Date.now() + 600000), contentPurgedAt: null,
    snapshot: { agent, skills: [], model: { code: "flash", providerCode: "deepseek", capability: "text" }, provider: { code: "deepseek" } } };
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string", configValue: JSON.stringify({ agents: [agent] }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(fn: (t: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await fn(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: async (q: { where: Record<string, unknown> }) => Object.entries(q.where).every(([key, value]) => row[key as keyof typeof row] === value) ? row : null },
    aiExecutionTrace: { findFirst: async () => ({ id: "trace-decision", status: "succeeded", promptTokens: 10, completionTokens: 20, costSource: "unreported" }) }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = { submit: async (...args) => { assert.equal(depth, 0); submits++; assert.equal(args[2], CODE); return { id: row.id, agentCode: CODE, status: "queued", output: null, failureCode: null }; },
    read: async () => { reads++; return { id: row.id, agentCode: CODE, status: "succeeded", output: "{}", failureCode: null }; } };
  return { service: new ITradeAnalysisDecisionModelService(store, driver, { projectId: async () => context.projectId }), agent, row, driver, submits: () => submits, reads: () => reads };
}
test("decision agent exports exact immutable composition specification and reuses original Run/Trace outside transactions", async () => {
  assert.equal(ANALYSIS_DECISION_AGENT_SPEC.agentCode, CODE); assert.equal(ANALYSIS_DECISION_AGENT_SPEC.maxLengths.snapshotJson, 2000);
  assert.equal(ANALYSIS_DECISION_AGENT_SPEC.instructions, PROMPT); assert.deepEqual(ANALYSIS_DECISION_AGENT_SPEC.inputFields, FIELDS);
  for (const id of DECISION_IDS) {
    const f = fixture(), body = { ...input(), input: { ...input().input, questionId: id, snapshotJson: questionModelProjection(decisionFacts(id)) } };
    assert.equal((await f.service.submit(context, body)).promptVersion, VERSION);
    assert.equal((await f.service.read(context, f.row.id)).traceId, "trace-decision"); assert.equal(f.submits(), 1);
  }
});
test("decision adapter rejects old types, partial metrics, forged definitions, client data and oversized input before admission", async () => {
  const good = input(), projection = JSON.parse(good.input.snapshotJson);
  for (const patch of [{ questionId: "q1" }, { questionId: "d14" }, { questionText: "forged" }, { snapshotJson: "[" },
    { snapshotJson: JSON.stringify({ ...projection, days: 7 }) }, { snapshotJson: JSON.stringify({ ...projection, enterpriseId: "private" }) },
    { snapshotJson: JSON.stringify({ ...projection, metrics: projection.metrics.slice(0, 6) }) },
    { snapshotJson: JSON.stringify({ ...projection, metrics: [...projection.metrics].reverse() }) },
    { snapshotJson: JSON.stringify({ ...projection, metrics: projection.metrics.map((m: object) => ({ ...m, value: -1 })) }) },
    { snapshotJson: JSON.stringify({ ...projection, metrics: projection.metrics.map((m: object) => ({ ...m, definition: "forged" })) }) },
    { snapshotJson: good.input.snapshotJson + " ".repeat(2000) }, { snapshotJson: JSON.stringify({ ...projection, contact: "secret" }) }]) {
    const f = fixture(); await assert.rejects(f.service.submit(context, { ...good, input: { ...good.input, ...patch } } as DecisionModelInput), e => e instanceof HttpException && e.getStatus() === 400);
    assert.equal(f.submits(), 0);
  }
});
test("original prompt/identity/publication checks remain independent; unknown Run only reads its bound owner", async () => {
  const f = fixture(); f.driver.read = async () => ({ id: f.row.id, agentCode: CODE, status: "unknown", output: null, failureCode: "UPSTREAM_RESULT_UNCERTAIN" });
  assert.equal((await f.service.read(context, f.row.id)).errorCode, "MODEL_OUTCOME_UNKNOWN"); assert.equal(f.submits(), 0);
  f.agent.instructions = "changed"; await assert.rejects(f.service.submit(context, input()), e => e instanceof HttpException && e.getStatus() === 503);
  const other = fixture(); await assert.rejects(other.service.read({ ...context, memberId: "other" }, other.row.id), e => e instanceof HttpException && e.getStatus() === 404); assert.equal(other.reads(), 0);
  const denied = fixture(); denied.driver.submit = async () => { throw new HttpException("private-reason", 403); };
  await assert.rejects(denied.service.submit(context, input()), e => e instanceof HttpException && e.getStatus() === 403 && !JSON.stringify(e.getResponse()).includes("private-reason"));
});
