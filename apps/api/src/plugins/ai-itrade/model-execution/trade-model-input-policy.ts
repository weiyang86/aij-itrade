import { fixedAgentInputPolicy } from "../../aij-ai/ai-fixed-agent-input-policy";
import { ServiceUnavailableException } from "@nestjs/common";
import { TRADE_TEXT_CHARACTERS, TRADE_TEXT_BYTES, TRADE_ANALYSIS_FIELDS_BYTES } from "../trade-documents/text-limits";
import { TRADE_AGENT_CODE, TRADE_INSTRUCTIONS } from "./trade-model.service";
import { TRADE_ANALYSIS_AGENT_CODE, TRADE_ANALYSIS_INSTRUCTIONS } from "./trade-analysis-model.service";
import { TRADE_V2_AGENT_CODE, TRADE_V2_INSTRUCTIONS } from "./trade-model-v2.service";
import { TRADE_ANALYSIS_V2_AGENT_CODE, TRADE_ANALYSIS_V2_INSTRUCTIONS } from "./trade-analysis-model-v2.service";

const sourceFields = {
  documentType: Object.freeze({ characters: 32, bytes: 32 }),
  text: Object.freeze({ characters: TRADE_TEXT_CHARACTERS, bytes: TRADE_TEXT_BYTES }),
};

export const TRADE_RECOGNITION_INPUT_POLICY = fixedAgentInputPolicy(TRADE_AGENT_CODE, {
  agentCode: TRADE_AGENT_CODE, instructions: TRADE_INSTRUCTIONS, fields: sourceFields,
});
export const TRADE_ANALYSIS_INPUT_POLICY = fixedAgentInputPolicy(TRADE_ANALYSIS_AGENT_CODE, {
  agentCode: TRADE_ANALYSIS_AGENT_CODE, instructions: TRADE_ANALYSIS_INSTRUCTIONS,
  fields: { ...sourceFields, fieldsJson: { characters: TRADE_ANALYSIS_FIELDS_BYTES, bytes: TRADE_ANALYSIS_FIELDS_BYTES } },
});

export const TRADE_RECOGNITION_V2_INPUT_POLICY = fixedAgentInputPolicy(TRADE_V2_AGENT_CODE, {
  agentCode: TRADE_V2_AGENT_CODE, instructions: TRADE_V2_INSTRUCTIONS, fields: sourceFields,
});
export const TRADE_ANALYSIS_V2_INPUT_POLICY = fixedAgentInputPolicy(TRADE_ANALYSIS_V2_AGENT_CODE, {
  agentCode: TRADE_ANALYSIS_V2_AGENT_CODE, instructions: TRADE_ANALYSIS_V2_INSTRUCTIONS,
  fields: { ...sourceFields, fieldsJson: { characters: TRADE_ANALYSIS_FIELDS_BYTES, bytes: TRADE_ANALYSIS_FIELDS_BYTES } },
});
const policies = Object.freeze({
  [TRADE_AGENT_CODE]: TRADE_RECOGNITION_INPUT_POLICY, [TRADE_ANALYSIS_AGENT_CODE]: TRADE_ANALYSIS_INPUT_POLICY,
  [TRADE_V2_AGENT_CODE]: TRADE_RECOGNITION_V2_INPUT_POLICY, [TRADE_ANALYSIS_V2_AGENT_CODE]: TRADE_ANALYSIS_V2_INPUT_POLICY,
});
export function tradeFixedInputPolicy(agentCode: string) {
  if (!Object.hasOwn(policies, agentCode)) throw new ServiceUnavailableException("Trade model configuration unavailable");
  return policies[agentCode as keyof typeof policies];
}
