import { ITradeFixedAgentModelService } from "./fixed-agent-model.service";
import { MARKETING_AGENT_CODE, MARKETING_INPUT_FIELDS, MARKETING_INSTRUCTIONS, MARKETING_PROMPT_VERSION,
  type AiCenterRunDriver, type AiProjectScope, type MarketingModelInput, type MarketingModelPort, type MarketingModelStore } from "./types";

/** Preserves the B7 fixed marketing contract over the shared original AIJ business projection. */
export class ITradeMarketingModelService extends ITradeFixedAgentModelService<MarketingModelInput> implements MarketingModelPort {
  constructor(store: MarketingModelStore, runs: AiCenterRunDriver, projects: AiProjectScope) {
    super(store, runs, projects, Object.freeze({ agentCode: MARKETING_AGENT_CODE, promptVersion: MARKETING_PROMPT_VERSION,
      instructions: MARKETING_INSTRUCTIONS, inputFields: MARKETING_INPUT_FIELDS,
      maxLengths: Object.freeze(Object.fromEntries(MARKETING_INPUT_FIELDS.map(key => [key, 2000]))) }));
  }
}
