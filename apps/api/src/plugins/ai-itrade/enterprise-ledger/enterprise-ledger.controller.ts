import { type ArgumentsHost, type ExecutionContext, Catch, Controller, Get, Header, Inject, Injectable, Param, Query, Req,
  SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { failureAudited } from "../entry-audit";
import { ENTERPRISE_LEDGER_ACCESS, ENTERPRISE_LEDGER_PERMISSION, type EnterpriseLedgerAccessPort, type EnterpriseLedgerAction } from "./access.port";
import { unavailable } from "./dto";
import { EnterpriseLedgerService } from "./enterprise-ledger.service";

export const ENTERPRISE_LEDGER_ENTRY = "itrade:enterprise-ledger-entry";
const entries = new WeakMap<object, EnterpriseLedgerAction>();
@Injectable()
export class EnterpriseLedgerEntryGuard {
  canActivate(context: ExecutionContext) {
    const action: unknown = Reflect.getMetadata(ENTERPRISE_LEDGER_ENTRY, context.getHandler());
    if (action === "directory" || action === "enterprise" || action === "members") entries.set(context.switchToHttp().getRequest<object>(), action);
    return true;
  }
}
/** Reuse the original envelope/error filter. Only the new port's rejection audit is adapted. */
@Catch()
export class EnterpriseLedgerExceptionFilter extends ITradeExceptionFilter {
  constructor(@Inject(ENTERPRISE_LEDGER_ACCESS) private readonly access: EnterpriseLedgerAccessPort) { super(); }
  override async catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<AdminRequest>(), action = entries.get(request);
    if (action && !failureAudited(request)) {
      try { await this.access.auditEntryRejection(request, action); } catch { error = unavailable(); }
    }
    return super.catch(error, host);
  }
}

@Controller("admin/plugins/ai-itrade/enterprise-ledger")
@UseFilters(EnterpriseLedgerExceptionFilter)
@UseGuards(EnterpriseLedgerEntryGuard, ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class EnterpriseLedgerController {
  constructor(private readonly ledger: EnterpriseLedgerService) {}
  @Get("directory") @Permissions(ENTERPRISE_LEDGER_PERMISSION) @SetMetadata(ENTERPRISE_LEDGER_ENTRY, "directory")
  @Header("Cache-Control", "private, no-store")
  directory(@Req() request: AdminRequest, @Query() query: object) { return this.ledger.directory(request, query); }
  @Get("enterprises/:enterpriseId") @Permissions(ENTERPRISE_LEDGER_PERMISSION) @SetMetadata(ENTERPRISE_LEDGER_ENTRY, "enterprise")
  @Header("Cache-Control", "private, no-store")
  enterprise(@Req() request: AdminRequest, @Param("enterpriseId") id: string, @Query() query: object) { return this.ledger.enterprise(request, id, query); }
  @Get("enterprises/:enterpriseId/members") @Permissions(ENTERPRISE_LEDGER_PERMISSION) @SetMetadata(ENTERPRISE_LEDGER_ENTRY, "members")
  @Header("Cache-Control", "private, no-store")
  members(@Req() request: AdminRequest, @Param("enterpriseId") id: string, @Query() query: object) { return this.ledger.members(request, id, query); }
}
