import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { loadRuntimeEnvironment } from "../../../scripts/runtime-environment.cjs";
import { HealthController } from "./health.controller";
import { PluginRuntimeModule } from "./plugin-runtime/plugin-runtime.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ReadyController } from "./ready.controller";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [loadRuntimeEnvironment] }),
    PluginRuntimeModule.forRoot(loadRuntimeEnvironment().enabledPlugins),
    PrismaModule
  ],
  controllers: [HealthController, ReadyController]
})
export class AppModule {}
