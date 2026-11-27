import { Module } from "@nestjs/common";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { ITradeAdminController, ITradeClientController, ITradeEnterpriseController, ITradeHealthController } from "./ai-itrade.controller";
import { ITradeHostService } from "./ai-itrade.service";
import { ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITradeEnterpriseRepository } from "./enterprise-repository";
import { ITradeEnterpriseService } from "./enterprise-service";

/** Config-only hosts can boot without identity secrets. Guards fail closed until the host enables AIJ identity. */
@Module({
  imports: [PluginRuntimeAccessModule],
  controllers: [ITradeHealthController, ITradeAdminController, ITradeClientController, ITradeEnterpriseController],
  providers: [ITradeHostService, ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard, ITradeEnterpriseRepository, ITradeEnterpriseService]
})
export class ITradeRuntimeModule {}
