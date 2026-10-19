import { Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { ConfigurationAdminController, ProjectContextController } from "./configuration.controller";
import { ConfigurationService } from "./configuration.service";
import { SecretCenterModule } from "../secret-center/secret-center.module";
@Module({ imports: [RbacModule, SecretCenterModule], controllers: [ConfigurationAdminController, ProjectContextController], providers: [ConfigurationService], exports: [ConfigurationService] })
export class ConfigurationModule {}
