import { Body, Controller, Get, Header, Param, Patch, Query, Req, ValidationPipe } from "@nestjs/common";
import type { Type } from "@nestjs/common";
import { Permissions } from "../common/decorators/permissions.decorator";
import type { AdminRequest } from "../auth/auth.types";
import { AdminWorkspaceGrantEmptyQueryDto, AdminWorkspaceGrantParamsDto, AdminWorkspaceGrantQueryDto, AdminWorkspaceGrantTargetParamsDto, UpdateAdminWorkspaceGrantDto } from "./admin-workspace-grants.dto";
import { AdminWorkspaceGrantsService } from "./admin-workspace-grants.service";

const strict = (expectedType: Type) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });
// object metadata is intentional: the global whitelist pipe must not erase unknown fields first.
@Controller("admin/workspaces")
@Permissions("admin.workspace.read", "admin.workspace.manage", "admin.workspace.grant.manage")
export class AdminWorkspaceGrantsController {
  constructor(private readonly grants: AdminWorkspaceGrantsService) {}

  @Get(":workspaceId/admin-grants") @Header("Cache-Control", "private, no-store")
  list(@Param(strict(AdminWorkspaceGrantParamsDto)) params: object, @Query(strict(AdminWorkspaceGrantQueryDto)) query: object, @Req() request: AdminRequest) {
    return this.grants.list(request.adminSession!, (params as AdminWorkspaceGrantParamsDto).workspaceId, query as AdminWorkspaceGrantQueryDto);
  }

  @Patch(":workspaceId/admin-grants/:sysUserId") @Header("Cache-Control", "private, no-store")
  update(@Param(strict(AdminWorkspaceGrantTargetParamsDto)) params: object, @Query(strict(AdminWorkspaceGrantEmptyQueryDto)) _query: object,
    @Body(strict(UpdateAdminWorkspaceGrantDto)) body: object, @Req() request: AdminRequest) {
    const { workspaceId, sysUserId } = params as AdminWorkspaceGrantTargetParamsDto;
    return this.grants.update(request.adminSession!, workspaceId, sysUserId, body as UpdateAdminWorkspaceGrantDto, request.correlationId);
  }
}
