import { Body, Controller, Get, Header, Put, Query, Req, UseFilters } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginRoute } from "../../../plugin-runtime/plugin-enabled.guard";
import { PLUGIN_SETTINGS_PERMISSION } from "./owner.port";
import { PluginSettingsService } from "./plugin-settings.service";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";

/** Original global AdminAuthorizationGuard + AuthExceptionFilter + success envelope apply.
 * Root registers this candidate in the existing host; no new authentication or response owner.
 */
@Controller("admin/plugins/ai-itrade/plugin-settings")
@Permissions(PLUGIN_SETTINGS_PERMISSION)
@PluginRoute("ai-itrade")
@UseFilters(ITradeExceptionFilter)
export class PluginSettingsController {
  constructor(private readonly settings: PluginSettingsService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() request: AdminRequest, @Query() query: object) { return this.settings.read(request, query); }
  @Put() @Header("Cache-Control", "private, no-store")
  save(@Req() request: AdminRequest, @Body() input: object, @Query() query: object) { return this.settings.save(request, input, query); }
}
