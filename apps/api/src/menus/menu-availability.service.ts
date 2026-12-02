import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ADMIN_CAPABILITY_PAGES, capabilityDefinition, capabilityPermissions } from "./admin-capability-pages";

export type MenuPage = Readonly<{ path: string; pluginCode: string | null }>;
// Actual app route only. New core/plugin pages must be registered by their delivery owner.
export const MENU_PAGES: readonly MenuPage[] = Object.freeze([
  ...ADMIN_CAPABILITY_PAGES.map(({path,pluginCode})=>Object.freeze({path,pluginCode})),
  Object.freeze({ path: "/admin/plugins/ai-itrade", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/model-operations", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/enterprise-ledger", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/plugin-settings", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/admin-access-review", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/records/marketing", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/records/trade", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/records/campaigns", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/records/leads", pluginCode: "ai-itrade" }),
  Object.freeze({ path: "/admin/plugins/ai-itrade/business-audit", pluginCode: "ai-itrade" }),
  ...["/", "/admin", "/auth/admin-users", "/auth/roles", "/auth/dictionaries", "/auth/configuration", "/auth/secrets", "/auth/audit-logs", "/auth/files", "/auth/clients", "/auth/integrations"].map(path => Object.freeze({ path, pluginCode: null })),
  Object.freeze({ path: "/auth/ai/center", pluginCode: "aij-ai" }),
  Object.freeze({ path: "/auth/ai/usage", pluginCode: "aij-ai" }),
  Object.freeze({ path: "/auth/ai/traces", pluginCode: "aij-ai" }),
  Object.freeze({ path: "/auth/payments", pluginCode: "aij-payment" })
]);
@Injectable()
export class MenuAvailabilityService {
  constructor(private readonly config: ConfigService) {}
  pluginEnabled(code: string | null): boolean { return code === null || (this.config.get<string[]>("enabledPlugins") ?? []).includes(code); }
  pageAvailable(path: string, pluginCode: string | null): boolean {
    const page=capabilityDefinition(path);
    return this.pluginEnabled(pluginCode) && (!page?.storage || this.config.get<{storage?:boolean}>("capabilities")?.storage===true) && MENU_PAGES.some(page => page.path === path && page.pluginCode === pluginCode);
  }
  catalog() { return [...new Map(MENU_PAGES.map(page=>[page.path,page])).values()].map(page => ({ ...page, available: this.pageAvailable(page.path, page.pluginCode) })); }
  bindings() { return ADMIN_CAPABILITY_PAGES.map(page=>({...page,key:page.path,available:this.pageAvailable(page.path,page.pluginCode)})); }
  authorized(path:string,granted:ReadonlySet<string>) { const page=capabilityDefinition(path);return !page||capabilityPermissions(page,granted); }
}
