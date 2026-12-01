import { ITradeFixedAgentModelService } from "./fixed-agent-model.service";
import type { AiCenterRunDriver, AiProjectScope, MarketingModelStore } from "./types";
import { MARKETING_PLAN_AGENT_CODE, MARKETING_PLAN_PROMPT_VERSION } from "../marketing-plan/types";
import { MARKETING_PLAN_INPUT_FIELDS, MARKETING_PLAN_INSTRUCTIONS } from "../marketing-plan/prompt";
export { MARKETING_PLAN_AGENT_CODE, MARKETING_PLAN_PROMPT_VERSION, MARKETING_PLAN_INPUT_FIELDS, MARKETING_PLAN_INSTRUCTIONS };
export type PlanFixedInput = Readonly<{ idempotencyKey: string; input: Readonly<{ taskJson: string; sourcesJson: string }> }>;

/** Fixed projection only. AIJ remains sole admission/provider/SecretRef/Job/Run/Trace/budget owner. */
export class ITradeMarketingPlanModelService extends ITradeFixedAgentModelService<PlanFixedInput> {
  constructor(store: MarketingModelStore, runs: AiCenterRunDriver, projects: AiProjectScope) {
    super(store, runs, projects, Object.freeze({ agentCode: MARKETING_PLAN_AGENT_CODE,
      promptVersion: MARKETING_PLAN_PROMPT_VERSION, instructions: MARKETING_PLAN_INSTRUCTIONS,
      inputFields: MARKETING_PLAN_INPUT_FIELDS, maxLengths: Object.freeze({ taskJson: 4000, sourcesJson: 24000 }) }));
  }
}
