import { Module } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { ClientAuthService } from "../../client-auth/client-auth.service";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { PrismaService } from "../../prisma/prisma.service";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import { AiCenterRunService } from "../aij-ai/ai-center-run.service";
import { ITradeMarketingModelService } from "./model-execution";
import { ITradeBusinessAccessService } from "./business-access";
import { MarketingTasksController } from "./marketing-tasks/marketing-tasks.controller";
import { MarketingTasksService } from "./marketing-tasks/marketing-tasks.service";
import { MarketingGenerationController } from "./marketing-generation/marketing-generation.controller";
import { MarketingGenerationService } from "./marketing-generation/marketing-generation.service";
import { TradeReportsController } from "./trade-reports/trade-reports.controller";
import { TradeReportsService } from "./trade-reports/trade-reports.service";
import { ITradeBusinessFiles } from "./business-files";
import { TradeDocumentsController } from "./trade-documents/trade-documents.controller";
import { TradeDocumentsService } from "./trade-documents/trade-documents.service";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { ITradeAdminController, ITradeClientController, ITradeEnterpriseController, ITradeHealthController } from "./ai-itrade.controller";
import { ITradeHostService } from "./ai-itrade.service";
import { ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITradeEnterpriseRepository } from "./enterprise-repository";
import { ITradeEnterpriseService } from "./enterprise-service";

/** Config-only hosts can boot without identity secrets. Guards fail closed until the host enables AIJ identity. */
@Module({
  imports: [PluginRuntimeAccessModule],
  controllers: [ITradeHealthController, ITradeAdminController, ITradeClientController, ITradeEnterpriseController, MarketingTasksController, TradeDocumentsController, MarketingGenerationController, TradeReportsController],
  providers: [ITradeHostService, ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard, ITradeEnterpriseRepository, ITradeEnterpriseService, MarketingTasksService, TradeDocumentsService, MarketingGenerationService, TradeReportsService, ITradeBusinessFiles,
    { provide: "ITRADE_BUSINESS_FILES", useExisting: ITradeBusinessFiles }, {
    provide: "ITRADE_MARKETING_MODEL",
    inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
    useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
      new ITradeMarketingModelService(prisma, {
        submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
        read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
      }, plugins),
  }, {
    provide: "ITRADE_BUSINESS_ACCESS",
    inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
    useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
      new ITradeBusinessAccessService(prisma, {
        assertSessionInTransaction: (tx, claims) => modules.get(ClientAuthService, { strict: false }).assertSessionInTransaction(tx, claims),
      }, {
        assertWritePermissionInTransaction: (tx, member, workspace, permission) =>
          modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(tx, member, workspace, permission),
      }, plugins),
  }]
})
export class ITradeRuntimeModule {}
