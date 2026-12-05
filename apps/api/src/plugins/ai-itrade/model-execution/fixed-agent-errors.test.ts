import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { HttpException } from "@nestjs/common";
import { AiContextCapacityExceededException, compileAgent, type AiAgentSnapshot } from "../../aij-ai/ai-center-provider";
import { AiBudgetExceededException } from "../../aij-ai/ai-provider";
import { ITradeTradeDocumentModelService, TRADE_V2_AGENT_CODE, TRADE_V2_INPUT_FIELDS, TRADE_V2_INSTRUCTIONS } from "./trade-model-v2.service";
import type { AiCenterRunDriver, MarketingModelStore } from "./types";

function fixture(error: unknown) {
  const agent = { code: TRADE_V2_AGENT_CODE, instructions: TRADE_V2_INSTRUCTIONS, inputFields: [...TRADE_V2_INPUT_FIELDS],
    outputFormat: "text", outputFields: [], skillCodes: [] };
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string", configValue: JSON.stringify({ agents: [agent] }) }) } } as unknown as Prisma.TransactionClient;
  let admissions = 0;
  const store = { $transaction: async <T>(operation: (value: Prisma.TransactionClient) => Promise<T>) => operation(tx) } as MarketingModelStore;
  const driver = { submit: async () => { admissions++; throw error; } } as unknown as AiCenterRunDriver;
  return { service: new ITradeTradeDocumentModelService(store, driver, { projectId: async () => "synthetic-project" }), admissions: () => admissions };
}
test("only typed original admission failures become actionable fixed business codes", async () => {
  for (const [error, status, code] of [
    [new AiContextCapacityExceededException(), 503, "MODEL_CONTEXT_LIMIT"],
    [new AiBudgetExceededException(), 429, "MODEL_BUDGET_EXHAUSTED"],
    [new AiBudgetExceededException('requests'), 429, "MODEL_REQUEST_LIMIT_REACHED"],
    [new HttpException({ code: "AI_CONTEXT_CAPACITY_EXCEEDED", message: "PRIVATE arbitrary provider details" }, 503), 503, "MODEL_UNAVAILABLE"],
    [new Error("PRIVATE source and secret"), 503, "MODEL_UNAVAILABLE"],
  ] as const) {
    const state = fixture(error);
    await assert.rejects(state.service.submit({ projectId: "synthetic-project", workspaceId: "synthetic-workspace", memberId: "synthetic-member" },
      { idempotencyKey: "synthetic-request", input: { documentType: "other", text: "合成文档原文" } }),
    value => value instanceof HttpException && value.getStatus() === status && JSON.stringify(value.getResponse()) === JSON.stringify({ code, message: code }));
    assert.equal(state.admissions(), 1);
  }
});
test("the unchanged conservative compiler rejects the small context and admits the same complete source with a dedicated context", () => {
  const source = "中".repeat(60000);
  const snapshot = { agent: { instructions: TRADE_V2_INSTRUCTIONS, inputFields: [...TRADE_V2_INPUT_FIELDS], outputFormat: "text" },
    skills: [], model: { contextTokens: 8192, maxOutputTokens: 1500 } } as unknown as AiAgentSnapshot;
  assert.throws(() => compileAgent(snapshot, { documentType: "other", text: source }),
    error => error instanceof AiContextCapacityExceededException && error.getStatus() === 503);
  const messages = compileAgent({ ...snapshot, model: { ...snapshot.model, contextTokens: 262144, maxOutputTokens: 4096 } }, { documentType: "other", text: source });
  assert.equal(JSON.parse(messages[1].content).text, source);
});
