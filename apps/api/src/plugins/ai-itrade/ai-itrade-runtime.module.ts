import { Module } from "@nestjs/common";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { ITradeAdminController, ITradeClientController, ITradeHealthController } from "./ai-itrade.controller";
import { ITradeHostService } from "./ai-itrade.service";
import { ITradeAdminGuard, ITradeClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";

/** Config-only hosts can boot without identity secrets. Guards fail closed until the host enables AIJ identity. */
@Module({
  imports: [PluginRuntimeAccessModule],
  controllers: [ITradeHealthController, ITradeAdminController, ITradeClientController],
  providers: [ITradeHostService, ITradeAdminGuard, ITradeClientGuard, ITradePrivateGuard]
})
export class ITradeRuntimeModule {}
