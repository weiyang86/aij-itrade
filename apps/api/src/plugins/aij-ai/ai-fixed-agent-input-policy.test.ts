import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { assertAgentInputLengths, assertFixedAgentInputSnapshot, fixedAgentInputPolicy } from "./ai-fixed-agent-input-policy";
import { compileAgent, type AiAgentSnapshot } from "./ai-center-provider";
import { AiCenterRunService } from "./ai-center-run.service";

const policy = fixedAgentInputPolicy("trade-fixed", {
  agentCode: "trade-fixed", instructions: "Recognize only supplied trade text.",
  fields: { documentType: { characters: 32, bytes: 32 }, text: { characters: 60000, bytes: 180000 } },
});
const snapshot = {
  agent: { code: policy.agentCode, instructions: policy.instructions, inputFields: ["text", "documentType"], skillCodes: [], outputFields: [], outputFormat: "text" },
  model: { contextTokens: 32768, maxOutputTokens: 1500 }, skills: [],
} as unknown as AiAgentSnapshot;

test("ordinary input retains the original 2000 unit ceiling", () => {
  assertAgentInputLengths({ text: "字".repeat(2000) });
  assert.throws(() => assertAgentInputLengths({ text: "字".repeat(2001) }), BadRequestException);
});
test("trusted fixed input enforces exact fields, UTF16 and UTF8 bounds", () => {
  assertAgentInputLengths({ documentType: "contract", text: "字".repeat(60000) }, policy);
  assert.throws(() => assertAgentInputLengths({ documentType: "contract", text: "字".repeat(60001) }, policy), BadRequestException);
  assert.throws(() => assertAgentInputLengths({ documentType: "contract", text: "text", arbitrary: "extra" }, policy), BadRequestException);
  assert.throws(() => assertAgentInputLengths({ documentType: "contract", text: "text\0" }, policy), BadRequestException);
  const byteBound = fixedAgentInputPolicy("trade-fixed", { ...policy, fields: { text: { characters: 60000, bytes: 6000 } } });
  assert.throws(() => assertAgentInputLengths({ text: "字".repeat(2001) }, byteBound), BadRequestException);
});
test("server policy cannot select a different agent or silently follow a changed prompt", () => {
  assert.throws(() => fixedAgentInputPolicy("different", policy), ServiceUnavailableException);
  assertFixedAgentInputSnapshot(snapshot, policy);
  assert.throws(() => assertFixedAgentInputSnapshot({ ...snapshot, agent: { ...snapshot.agent, instructions: "changed" } }, policy), ServiceUnavailableException);
  assert.throws(() => assertFixedAgentInputSnapshot({ ...snapshot, agent: { ...snapshot.agent, skillCodes: ["extra"] } }, policy), ServiceUnavailableException);
});
test("long text remains subject to unchanged model context admission", () => {
  const input = { documentType: "contract", text: "字".repeat(12000) };
  assertAgentInputLengths(input, policy);
  assert.throws(() => compileAgent(snapshot, input), /configured input context too small/);
});
test("HTTP-style input cannot enable trusted limits on the ordinary submit entry", async () => {
  let transactions = 0;
  const service = Object.create(AiCenterRunService.prototype) as AiCenterRunService;
  Object.assign(service, {
    prisma: { $transaction: async () => { transactions++; throw new Error("original admission reached"); } },
  });
  const body = { idempotencyKey: "fixed-test-key", input: { documentType: "contract", text: "字".repeat(3000) } };
  await assert.rejects(service.submit("member", "workspace", "trade-fixed", body), BadRequestException);
  await assert.rejects(service.submit("member", "workspace", "trade-fixed", { ...body, policy }), BadRequestException);
  assert.equal(transactions, 0);
  await assert.rejects(service.submitFixedAgent("member", "workspace", "trade-fixed", body, policy), /original admission reached/);
  assert.equal(transactions, 1);
});
