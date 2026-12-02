import { definePluginManifest } from "../../plugin-runtime/plugin-manifest";
import type { TrustedPluginRegistration } from "../../plugin-runtime/plugin-catalog";
import { ITradeRuntimeModule } from "./ai-itrade-runtime.module";

export const ITRADE_PROJECT_VIEW = "plugin.ai-itrade.project.view";
export const iTradePluginManifest = definePluginManifest({
  manifestVersion: 2 as const, code: "ai-itrade", name: "AI-iTrade", version: "0.1.0", coreVersionRange: "^0.1.0",
  dependencies: {}, optionalDependencies: {},
  permissions: [[ITRADE_PROJECT_VIEW, "AI-iTrade 项目概览", "project", "view", "/api/plugins/ai-itrade/admin/context"],
    ["plugin.ai-itrade.marketing-ledger.view", "AI-iTrade 营销任务台账查看", "marketing-ledger", "view", "/api/plugins/ai-itrade/admin/ledger/marketing"],
    ["plugin.ai-itrade.trade-ledger.view", "AI-iTrade 企业贸易文档台账查看", "trade-ledger", "view", "/api/plugins/ai-itrade/admin/ledger/trade"],
    ["plugin.ai-itrade.model-operations.export", "AI-iTrade 脱敏运行元数据导出", "model-operations", "export", "/api/plugins/ai-itrade/admin/model-operations/runs/:id/export"],
    // The actual Admin API is registered by the root metadata owner. The optional
    // generic plugin API-path field stays absent; its namespace is not widened.
    ["plugin.ai-itrade.enterprise-ledger.view", "AI-iTrade 企业与关联账号台账查看", "enterprise-ledger", "view"],
    ["plugin.ai-itrade.campaign-ledger.view", "AI-iTrade 活动台账查看", "campaign-ledger", "view"],
    ["plugin.ai-itrade.lead-ledger.view", "AI-iTrade 脱敏线索台账查看", "lead-ledger", "view"],
    ["plugin.ai-itrade.business-audit.view", "AI-iTrade 企业业务审计查看", "business-audit", "view"],
    ["plugin.ai-itrade.admin-access.view", "B16 plugin.ai-itrade.admin-access.view", "admin-access", "view"],
    ["plugin.ai-itrade.admin-access.request", "B16 plugin.ai-itrade.admin-access.request", "admin-access", "request"],
    ["plugin.ai-itrade.admin-access.review", "B16 plugin.ai-itrade.admin-access.review", "admin-access", "review"]],
  menus: [{ title: "AI-iTrade", path: "/admin/plugins/ai-itrade", parentPath: null, permissionCode: ITRADE_PROJECT_VIEW, sortOrder: 80, type: "menu" as const, icon: null },
    { title: "AI-iTrade 营销任务台账查看", path: "/admin/plugins/ai-itrade/records/marketing", parentPath: null, permissionCode: "plugin.ai-itrade.marketing-ledger.view", sortOrder: 81, type: "menu" as const, icon: null },
    { title: "AI-iTrade 企业贸易文档台账查看", path: "/admin/plugins/ai-itrade/records/trade", parentPath: null, permissionCode: "plugin.ai-itrade.trade-ledger.view", sortOrder: 82, type: "menu" as const, icon: null }],
  frontendRoutes: [{ path: "/admin/plugins/ai-itrade", permissionCode: ITRADE_PROJECT_VIEW }, { path: "/ai-itrade" },
    { path: "/admin/plugins/ai-itrade/records/marketing", permissionCode: "plugin.ai-itrade.marketing-ledger.view" },
    { path: "/admin/plugins/ai-itrade/records/trade", permissionCode: "plugin.ai-itrade.trade-ledger.view" },
    { path: "/admin/plugins/ai-itrade/records/campaigns", permissionCode: "plugin.ai-itrade.campaign-ledger.view" },
    { path: "/admin/plugins/ai-itrade/records/leads", permissionCode: "plugin.ai-itrade.lead-ledger.view" },
    { path: "/admin/plugins/ai-itrade/business-audit", permissionCode: "plugin.ai-itrade.business-audit.view" },
    // Page availability only. The original AdminShell/API require admin.runtime.read;
    // its original core permission is not re-declared as a plugin permission.
    { path: "/admin/plugins/ai-itrade/model-operations" },
    { path: "/admin/plugins/ai-itrade/enterprise-ledger", permissionCode: "plugin.ai-itrade.enterprise-ledger.view" },
    // Uses the existing core admin.config.manage, never a second configuration permission.
    { path: "/admin/plugins/ai-itrade/plugin-settings" },
    { path: "/admin/plugins/ai-itrade/communication-settings" },
    { path: "/admin/plugins/ai-itrade/admin-access-review", permissionCode: "plugin.ai-itrade.admin-access.view" }],
  configSchema: {}, migrations: [], lifecycle: {}, events: [], jobs: [], featureFlags: []
});

export const iTradePluginRegistration: TrustedPluginRegistration = Object.freeze({
  manifest: iTradePluginManifest, module: ITradeRuntimeModule, owner: "@aij/api"
});
