import { fixedAgentInputPolicy } from "../../aij-ai/ai-fixed-agent-input-policy";
import { TRADE_TEXT_CHARACTERS, TRADE_TEXT_BYTES, TRADE_ANALYSIS_FIELDS_BYTES } from "../trade-documents/text-limits";
import { TRADE_AGENT_CODE, TRADE_INSTRUCTIONS } from "./trade-model.service";
import { TRADE_ANALYSIS_AGENT_CODE, TRADE_ANALYSIS_INSTRUCTIONS } from "./trade-analysis-model.service";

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
