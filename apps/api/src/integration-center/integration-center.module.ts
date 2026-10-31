import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { RbacModule } from "../rbac/rbac.module";
import { SecretCenterModule } from "../secret-center/secret-center.module";
import { IntegrationCenterController } from "./integration-center.controller";
import { IntegrationCenterService } from "./integration-center.service";

@Module({
  imports: [AuthModule, RbacModule, SecretCenterModule],
  controllers: [IntegrationCenterController],
  providers: [IntegrationCenterService],
  exports: [IntegrationCenterService]
})
export class IntegrationCenterModule {}
