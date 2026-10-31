import { Controller, Get, Header, Query, Req, Type, ValidationPipe } from "@nestjs/common";
import { CLIENT_DIRECTORY_READ_PERMISSION } from "../../../../scripts/client-directory-policy.cjs";
import type { AdminRequest } from "../auth/auth.types";
import { Permissions } from "../common/decorators/permissions.decorator";
import { AdminClientDirectoryQueryDto } from "./admin-client-directory.dto";
import { AdminClientDirectoryService } from "./admin-client-directory.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

@Controller("admin/clients")
@Permissions(CLIENT_DIRECTORY_READ_PERMISSION)
export class AdminClientDirectoryController {
  constructor(private readonly clients: AdminClientDirectoryService) {}

  @Get() @Header("Cache-Control", "no-store")
  list(@Query(strict(AdminClientDirectoryQueryDto)) query: object, @Req() request: AdminRequest) {
    return this.clients.list(query as AdminClientDirectoryQueryDto, request.user!.id);
  }
}
