import assert from "node:assert/strict";
import test from "node:test";
import { assertAgentInputLengths, assertFixedAgentInputSnapshot, fixedAgentInputPolicy } from "../../aij-ai/ai-fixed-agent-input-policy";
import type { AiAgentSnapshot } from "../../aij-ai/ai-center-provider";
import { SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION as specification } from "../system-knowledge/chat-prompt";
import { knowledgeChatInputPolicy as policy } from "./knowledge-chat-input-policy";

test("knowledge context uses the original fixed admission while generic input stays bounded", () => {
  const input = { question: "问题", contextJson: "中".repeat(48000), historyJson: "[]" };
  assert.doesNotThrow(() => assertAgentInputLengths(input, policy));
  assert.throws(() => assertAgentInputLengths(input));
  assert.throws(() => assertAgentInputLengths({ ...input, contextJson: "中".repeat(48001) }, policy));
  assert.throws(() => assertAgentInputLengths({ ...input, historyJson: "x".repeat(12001) }, policy));
  assert.throws(() => assertAgentInputLengths({ ...input, extra: "untrusted" }, policy));
});
test("fixed admission remains pinned to the exact knowledge Agent snapshot", () => {
  const snapshot = { agent: { code: specification.agentCode, instructions: specification.instructions,
    outputFormat: "text", inputFields: [...specification.inputFields], outputFields: [], skillCodes: [] }, skills: [] } as unknown as AiAgentSnapshot;
  assert.doesNotThrow(() => assertFixedAgentInputSnapshot(snapshot, policy));
  assert.throws(() => assertFixedAgentInputSnapshot({ ...snapshot, agent: { ...snapshot.agent, instructions: "changed" } }, policy));
  assert.throws(() => fixedAgentInputPolicy("other-agent", policy));
});
