import { ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { PrismaService } from "../../../prisma/prisma.service";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { AiCenterRunService } from "../../aij-ai/ai-center-run.service";
import { privateAiAgentCodes } from "../../aij-ai/ai-center-private-agents";
import { fixedAgentInputPolicy } from "../../aij-ai/ai-fixed-agent-input-policy";
import { ITradeFixedAgentModelService, type FixedAgentInput } from "../model-execution/fixed-agent-model.service";
import { WEBSITE_AGENT_CODE, WEBSITE_SPECIFICATION } from "./prompt";
import { ITRADE_WEBSITE_MODEL } from "./service";

const policy = fixedAgentInputPolicy(WEBSITE_AGENT_CODE, {
  agentCode: WEBSITE_AGENT_CODE,
  instructions: WEBSITE_SPECIFICATION.instructions,
  fields: Object.fromEntries(Object.entries(WEBSITE_SPECIFICATION.maxLengths).map(([key, characters]) => [key, { characters, bytes: characters * 3 }])),
});

export const websiteModelProvider = {
  provide: ITRADE_WEBSITE_MODEL,
  inject: [PrismaService, ModuleRef, PluginRuntimeAccessService, ConfigService],
  useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService, config: ConfigService) =>
    new ITradeFixedAgentModelService<FixedAgentInput>(prisma, {
      submit(member, workspace, agent, input, correlationId) {
        if (!privateAiAgentCodes(config.get<string>("AI_CENTER_PRIVATE_AGENT_CODES")).includes(WEBSITE_AGENT_CODE)) {
          throw new ServiceUnavailableException("Website Agent configuration unavailable");
        }
        return modules.get(AiCenterRunService, { strict: false }).submitFixedAgent(member, workspace, agent, input, policy, correlationId);
      },
      read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
    }, plugins, WEBSITE_SPECIFICATION),
};
