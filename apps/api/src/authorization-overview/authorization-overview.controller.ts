import { Controller, Get, Header, Query, Req, ValidationPipe } from "@nestjs/common";
import { AdminListDto } from "../admin/dto";
import type { AdminRequest } from "../auth/auth.types";
import { Permissions } from "../common/decorators/permissions.decorator";
import { AuthorizationOverviewService } from "./authorization-overview.service";

@Controller("admin/authorization/overview")
@Permissions("admin.user.manage", "admin.role.manage")
export class AuthorizationOverviewController {
  constructor(private readonly overview: AuthorizationOverviewService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query(new ValidationPipe({ expectedType: AdminListDto, whitelist: true, forbidNonWhitelisted: true, transform: true })) query: object,
    @Req() request: AdminRequest) {
    return this.overview.list(query as AdminListDto, request.user!.id);
  }
}
