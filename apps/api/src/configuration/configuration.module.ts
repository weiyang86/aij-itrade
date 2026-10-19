import { Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { ConfigurationAdminController, ProjectContextController } from "./configuration.controller";
import { ConfigurationService } from "./configuration.service";
@Module({ imports: [RbacModule], controllers: [ConfigurationAdminController, ProjectContextController], providers: [ConfigurationService], exports: [ConfigurationService] })
export class ConfigurationModule {}
