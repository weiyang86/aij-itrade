import { Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { AuthorizationOverviewController } from "./authorization-overview.controller";
import { AuthorizationOverviewService } from "./authorization-overview.service";

@Module({ imports: [RbacModule], controllers: [AuthorizationOverviewController], providers: [AuthorizationOverviewService] })
export class AuthorizationOverviewModule {}
