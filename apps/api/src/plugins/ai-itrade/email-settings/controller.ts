import { Body, Controller, Get, Header, Put, Query, Req, UseFilters } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginRoute } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { EmailSettingsService } from "./service";

@Controller("admin/plugins/ai-itrade/plugin-settings/email")
@Permissions("admin.config.manage")
@PluginRoute("ai-itrade")
@UseFilters(ITradeExceptionFilter)
export class EmailSettingsController {
  constructor(private readonly settings: EmailSettingsService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() request: AdminRequest, @Query() query: object) { return this.settings.read(request, query); }
  @Put() @Header("Cache-Control", "private, no-store")
  save(@Req() request: AdminRequest, @Body() input: object, @Query() query: object) { return this.settings.save(request, input, query); }
}
