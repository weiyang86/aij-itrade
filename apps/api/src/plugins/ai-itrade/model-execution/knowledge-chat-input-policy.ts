import { fixedAgentInputPolicy } from "../../aij-ai/ai-fixed-agent-input-policy";
import { SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION as specification } from "../system-knowledge/chat-prompt";

/** The original owner verifies this exact fixed snapshot; generic Agent limits stay unchanged. */
export const knowledgeChatInputPolicy = fixedAgentInputPolicy(specification.agentCode, {
  agentCode: specification.agentCode, instructions: specification.instructions,
  fields: Object.fromEntries(specification.inputFields.map(field => [field, {
    characters: specification.maxLengths[field], bytes: specification.maxLengths[field] * 3,
  }])),
});
