import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../common/guards/permissions.guard";
import { WorkspaceContextGuard } from "../../client-workspaces/workspace-context.guard";
import { ClientAuthGuard } from "../../client-auth/client-auth.guard";
import { ITRADE_ENTRY_AUDIT, rememberEntryAudit, type ITradeEntryAudit } from "./entry-audit";
import { ITRADE_ADMIN_LEDGER_ENTRY, rememberAdminEntry } from "./admin-entry-audit";
import { BUSINESS_SEARCH_ENTRY, businessSearchEntryAudit } from "./business-search/entry-audit";

@Injectable()
export class ITradePrivateGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<object & { query?: unknown }>();
    const descriptor = Reflect.getMetadata(BUSINESS_SEARCH_ENTRY, context.getHandler())
      ? businessSearchEntryAudit(request.query)
      : Reflect.getMetadata(ITRADE_ENTRY_AUDIT, context.getHandler()) as ITradeEntryAudit | undefined;
    rememberEntryAudit(request, descriptor);
    rememberAdminEntry(context.switchToHttp().getRequest<object>(), Reflect.getMetadata(ITRADE_ADMIN_LEDGER_ENTRY, context.getHandler()));
    context.switchToHttp().getResponse<{ setHeader: (key: string, value: string) => void }>().setHeader("Cache-Control", "private, no-store");
    return true;
  }
}

@Injectable()
export class ITradeAdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService, private readonly modules: ModuleRef) {}
  async canActivate(context: ExecutionContext) {
    if (!this.config.get<{ auth: boolean }>("capabilities")?.auth) throw new ServiceUnavailableException({ code: "ADMIN_AUTH_NOT_CONFIGURED" });
    await this.modules.get(JwtAuthGuard, { strict: false }).canActivate(context);
    return this.modules.get(PermissionsGuard, { strict: false }).canActivate(context);
  }
}

@Injectable()
export class ITradeClientGuard implements CanActivate {
  constructor(private readonly config: ConfigService, private readonly modules: ModuleRef) {}
  async canActivate(context: ExecutionContext) {
    if (!this.config.get<{ clientAuth: boolean }>("capabilities")?.clientAuth) throw new ServiceUnavailableException({ code: "CLIENT_AUTH_NOT_CONFIGURED" });
    return this.modules.get(WorkspaceContextGuard, { strict: false }).canActivate(context);
  }
}

/** Enterprise selection is resolved server-side; the directory needs no claimed Workspace. */
@Injectable()
export class ITradeEnterpriseClientGuard implements CanActivate {
  constructor(private readonly config: ConfigService, private readonly modules: ModuleRef) {}
  async canActivate(context: ExecutionContext) {
    if (!this.config.get<{ clientAuth: boolean }>("capabilities")?.clientAuth) throw new ServiceUnavailableException({ code: "CLIENT_AUTH_NOT_CONFIGURED" });
    return this.modules.get(ClientAuthGuard, { strict: false }).canActivate(context);
  }
}
