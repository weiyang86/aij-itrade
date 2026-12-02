import { satisfiesVersion, type PluginManifestV2 } from "./plugin-manifest";

export type PluginManagementAction = "install" | "enable" | "disable";
export type PluginState = { pluginCode: string; version: string; status: string };
export type PluginCheckIssue = { code: string; pluginCode: string; message: string };

export function enabledDependentIssues(pluginCode: string, enabledDependents: readonly string[]): PluginCheckIssue[] {
  return enabledDependents.length ? [{ code: "ENABLED_DEPENDENTS", pluginCode, message: `请先停用依赖此插件的 ${[...enabledDependents].sort().join("、")}。` }] : [];
}

/** Read-only projection of the original lifecycle checks. Locked writes recheck independently. */
export function dependencyIssues(manifest: PluginManifestV2, installations: readonly PluginState[], action: "install" | "upgrade" | "enable", hasTrusted: (code: string) => boolean): PluginCheckIssue[] {
  const rows = new Map(installations.map(row => [row.pluginCode, row]));
  const issues: PluginCheckIssue[] = [];
  for (const [code, range] of Object.entries(manifest.dependencies)) {
    const row = rows.get(code);
    if (!row || !(action === "enable" ? row.status === "enabled" : ["installed", "enabled"].includes(row.status))) {
      issues.push({ code: "DEPENDENCY_INACTIVE", pluginCode: code, message: `依赖 ${code} 需要先${action === "enable" ? "启用" : "登记"}。` });
    }
    if (row && !satisfiesVersion(row.version, range)) issues.push({ code: "DEPENDENCY_VERSION", pluginCode: code, message: `依赖 ${code} 的版本不满足 ${range}。` });
  }
  for (const [code, range] of Object.entries(manifest.optionalDependencies)) {
    const row = rows.get(code);
    if (hasTrusted(code) && row && !satisfiesVersion(row.version, range)) {
      issues.push({ code: "OPTIONAL_DEPENDENCY_VERSION", pluginCode: code, message: `已登记的可选依赖 ${code} 版本不满足 ${range}。` });
    }
  }
  return issues;
}

export function transitionIssues(manifest: PluginManifestV2, current: PluginState | null, action: PluginManagementAction, enabledDependents: readonly string[]): PluginCheckIssue[] {
  const issue = (code: string, message: string) => [{ code, pluginCode: manifest.code, message }];
  if (action === "install") {
    if (current?.status === "enabled") return issue("DISABLE_BEFORE_INSTALL", "请先停用插件，再进行登记。");
    if (current?.status === "installed" && current.version !== manifest.version) return issue("UPGRADE_REQUIRED", "已登记版本与可信目录不同，请通过受控升级流程处理。");
  } else {
    if (!current) return issue("NOT_INSTALLED", "请先从可信目录登记此插件。");
    if (!["installed", "enabled"].includes(current.status)) return issue("INSTALLATION_UNAVAILABLE", "插件安装状态异常，请先完成受控恢复或重新登记。");
    if (action === "enable" && current.version !== manifest.version) return issue("VERSION_MISMATCH", "已登记版本与宿主可信版本不同，请先完成受控升级。");
    if (action === "disable") return enabledDependentIssues(manifest.code, enabledDependents);
  }
  return [];
}
