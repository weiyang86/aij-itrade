import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import { SecretRefPort } from "../../secret-center/secret-ref";
import {
  AI_PLUGIN_CODE,
  AiBudgetExceededException,
  AiBudgetAdmissionPort,
  AiCapabilityPolicyPort,
  AiProviderConfigurationPort,
  AiProviderRegistry,
  AiProviderRequest,
  validateAiInvocation,
  validateAiProviderConfiguration
} from "./ai-provider";

/** Internal application contract for future workers; there is no public model execution route in G15-01. */
@Injectable()
export class AiModelExecutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pluginAccess: PluginRuntimeAccessService,
    private readonly capabilities: AiCapabilityPolicyPort,
    private readonly configuration: AiProviderConfigurationPort,
    private readonly budget: AiBudgetAdmissionPort,
    private readonly secrets: SecretRefPort,
    private readonly providers: AiProviderRegistry
  ) {}

  async execute(input: unknown): Promise<unknown> {
    const request = validateAiInvocation(input);
    const prepared = await this.prepare(request.capabilityCode);
    let credential: string;
    try {
      credential = await this.secrets.resolveTrustedForPlugin(AI_PLUGIN_CODE, prepared.configuration.credentialRef);
      if (typeof credential !== "string" || credential.length === 0) throw new Error("empty credential");
    } catch {
      throw new ServiceUnavailableException("AI provider credentials are unavailable");
    }

    const providerRequest: AiProviderRequest = Object.freeze({
      modelCode: prepared.configuration.modelCode,
      capabilityCode: request.capabilityCode,
      payload: request.payload
    });
    try {
      return await prepared.provider.invoke(providerRequest, credential);
    } catch {
      // Provider exceptions can contain request bodies, SecretRefs or credentials; never return them.
      throw new ServiceUnavailableException("AI provider request failed");
    }
  }

  private async prepare(capabilityCode: Parameters<AiCapabilityPolicyPort["assertEnabled"]>[2]) {
    try {
      return await this.prisma.$transaction(async tx => {
        const projectId = await this.pluginAccess.projectId(tx);
        await this.pluginAccess.assertEnabledInTransaction(tx, projectId, AI_PLUGIN_CODE);
        await this.capabilities.assertEnabled(tx, projectId, capabilityCode);
        const configuration = validateAiProviderConfiguration(
          await this.configuration.resolveActive(tx, projectId, capabilityCode)
        );
        const provider = this.providers.get(configuration.providerCode);
        const model = provider.models.find(candidate => candidate.modelCode === configuration.modelCode);
        if (!model || !model.capabilities.includes(capabilityCode)) {
          throw new ServiceUnavailableException("AI model capability is unavailable");
        }
        await this.budget.assertWithinBudget(tx, {
          projectId,
          providerCode: configuration.providerCode,
          modelCode: configuration.modelCode,
          capabilityCode
        });
        return { configuration, provider };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 2000, timeout: 5000 });
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ConflictException ||
          error instanceof ForbiddenException || error instanceof NotFoundException ||
          error instanceof ServiceUnavailableException || error instanceof AiBudgetExceededException) throw error;
      throw new ServiceUnavailableException("AI execution is unavailable");
    }
  }
}
