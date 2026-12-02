export type PluginAction = "install" | "enable" | "disable";
export type PluginRuntime = { hostSelected: boolean; loadingMode: "startup-allowlist"; hotLoad: false; requiresEnabledInstallation: boolean; requiresPluginRouteGuard: boolean };
export type PluginDeclaration = {
  code: string; name: string; version: string; owner: string; type: "system" | "business"; description: string | null; coreVersionRange: string;
  dependencies: Record<string, string>; optionalDependencies: Record<string, string>;
  permissions: { permissionCode: string; permissionName: string; module: string; action: string; apiPath?: string }[];
  menus: { title: string; path: string; permissionCode: string | null; type: string; parentPath: string | null; sortOrder: number; icon: string | null }[];
  frontendRoutes: { path: string; permissionCode?: string | null }[];
  capabilities: { events: string[]; jobs: string[]; featureFlags: { code: string; defaultEnabled: false }[]; transferTemplates: { code: string; direction: string; format: string; handlerCode: string }[]; openApiRoutes: { method: string; path: string; scope: string }[]; webhookEvents: string[] };
  runtime: PluginRuntime;
};
export type PluginInstallation = { id: string; pluginCode: string; version: string; owner: string; status: string; failureReason: string | null; updatedAt: string };
export type PluginList = { available: PluginDeclaration[]; installations: PluginInstallation[] };
export type PluginCheck = {
  pluginCode: string; action: PluginAction; version: string; executable: boolean; unchanged: boolean; checkedAt: string;
  reasons: { code: string; pluginCode: string; message: string }[];
  dependencies: { pluginCode: string; requiredRange: string; optional: boolean; trusted: boolean; version: string | null; status: string; compatible: boolean | null }[];
  dependents: { pluginCode: string; requiredRange: string; version: string | null; status: string; blocksDisable: boolean }[];
  runtime: PluginRuntime; recheckedOnWrite: boolean;
};
export const PLUGIN_ACTION_LABEL: Record<PluginAction, string> = { install: "登记", enable: "启用", disable: "停用" };
export function pluginStatusLabel(status: string): string {
  return ({ installed: "已登记 · 未启用", enabled: "已启用", failed: "安装失败", uninstalled: "已卸载", "not-installed": "未登记" } as Record<string, string>)[status] ?? "状态不可用";
}
export function pluginCapabilityLabels(plugin: PluginDeclaration): string[] {
  const caps = plugin.capabilities;
  return [caps.featureFlags.length && `${caps.featureFlags.length} 项能力开关`, caps.events.length && `${caps.events.length} 项事件`,
    caps.jobs.length && `${caps.jobs.length} 项任务`, plugin.frontendRoutes.length && `${plugin.frontendRoutes.length} 个页面`,
    caps.transferTemplates.length && `${caps.transferTemplates.length} 项导入导出`, caps.openApiRoutes.length && `${caps.openApiRoutes.length} 项开放接口`,
    caps.webhookEvents.length && `${caps.webhookEvents.length} 项 Webhook`].filter((value): value is string => typeof value === "string");
}
export function registrationOptions(data: PluginList): PluginDeclaration[] {
  return data.available.filter(plugin => !data.installations.some(row => row.pluginCode === plugin.code && ["installed", "enabled"].includes(row.status)));
}
export function runtimeLabel(plugin: PluginDeclaration | undefined, installation?: PluginInstallation): string {
  if (!plugin) return "不在当前可信目录";
  if (!plugin.runtime.hostSelected) return "宿主未选用 · 需调整启动配置";
  if (installation?.status !== "enabled") return "宿主已选用 · 数据库未启用";
  return "宿主已选用 · 数据库已启用";
}
