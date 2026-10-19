import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { PermissionsService } from "./permissions.service";
import { RbacController } from "./rbac.controller";

@Module({ imports: [AuthModule], controllers: [RbacController], providers: [PermissionsService, PermissionsGuard], exports: [PermissionsService, PermissionsGuard] })
export class RbacModule {}
