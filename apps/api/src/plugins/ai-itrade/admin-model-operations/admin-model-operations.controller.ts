import { Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { AdminModelOperationsService } from "./admin-model-operations.service";
import { MODEL_OPERATIONS_EXPORT_PERMISSION, MODEL_OPERATIONS_READ_PERMISSION } from "./owner.port";

@Controller("plugins/ai-itrade/admin/model-operations")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AdminModelOperationsController {
  constructor(private readonly operations: AdminModelOperationsService) {}
  @Get("runs") @Permissions(MODEL_OPERATIONS_READ_PERMISSION)
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: AdminRequest, @Query() query: object) { return this.operations.list(request, query); }
  @Get("runs/:id/export") @Permissions(MODEL_OPERATIONS_READ_PERMISSION, MODEL_OPERATIONS_EXPORT_PERMISSION)
  @Header("Cache-Control", "private, no-store") @Header("X-Content-Type-Options", "nosniff")
  export(@Req() request: AdminRequest, @Param("id") id: string, @Query() query: object) { return this.operations.export(request, id, query); }
  @Get("runs/:id") @Permissions(MODEL_OPERATIONS_READ_PERMISSION)
  @Header("Cache-Control", "private, no-store")
  read(@Req() request: AdminRequest, @Param("id") id: string, @Query() query: object) { return this.operations.read(request, id, query); }
}
