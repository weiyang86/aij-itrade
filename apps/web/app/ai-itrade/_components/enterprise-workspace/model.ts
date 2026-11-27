import type { ITradeHostError } from "@aij/contracts";
import type { EnterpriseContext, EnterpriseDirectory, EnterpriseSummary, EnterpriseWorkspaceProps } from "./types";

export type WorkspaceNotice = {
  kind: "loading" | "empty" | "error" | "mismatch";
  title: string;
  detail: string;
  correlationId?: string | null;
};
type DirectoryReady = { kind: "ready"; directory: EnterpriseDirectory; enterprises: EnterpriseSummary[] };
type WorkspaceReady = { kind: "ready"; directory: EnterpriseDirectory; context: EnterpriseContext };

const mismatch = (): WorkspaceNotice => ({
  kind: "mismatch", title: "正在重新确认企业范围",
  detail: "当前身份、项目或企业范围已变化，请重新加载后查看。",
});
function errorNotice(error: ITradeHostError): WorkspaceNotice {
  const titles = new Map([
    ["SESSION_REQUIRED", "401 · 请先登录"], ["ACCESS_DENIED", "403 · 暂无访问权限"],
    ["PLUGIN_UNAVAILABLE", "404 · 企业工作台不可用"], ["BAD_REQUEST", "400 · 请重新选择企业"],
  ]);
  return {
    kind: "error", title: titles.get(error.code) ?? "503 · 暂时无法载入企业范围",
    detail: error.code === "ACCESS_DENIED" ? "当前企业授权不可用，请联系项目管理员或重新加载。"
      : error.code === "SESSION_REQUIRED" ? "请通过登录入口重新确认会话。"
        : "请重新加载；若仍不可用，请向管理员提供关联编号。",
    correlationId: error.correlationId,
  };
}

/** Display consistency only. Authentication and record authorization belong to the protected host. */
export function directoryState(props: EnterpriseWorkspaceProps): DirectoryReady | WorkspaceNotice {
  const { directory: state, context } = props;
  if (state.loading) return { kind: "loading", title: "正在加载授权企业…", detail: "请等待当前账号的企业范围确认。" };
  if (state.error) return errorNotice(state.error);
  const directory = state.data;
  if (!directory) return { kind: "empty", title: "企业目录尚未载入", detail: "请重新加载企业范围。" };
  if (!directory.identity.id || !directory.project.id) return mismatch();
  // Even retained data in the other load state must never expose a different account's directory.
  const host = context.data?.host;
  if (host && (host.identity.id !== directory.identity.id || host.identity.displayName !== directory.identity.displayName
    || host.project.id !== directory.project.id || host.project.name !== directory.project.name)) return mismatch();
  const ids = new Set<string>();
  const workspaces = new Set<string>();
  for (const enterprise of directory.enterprises) {
    if (!enterprise.id || !enterprise.workspaceId || ids.has(enterprise.id) || workspaces.has(enterprise.workspaceId)
      || !["admin", "operator", "user"].includes(enterprise.role)) return mismatch();
    ids.add(enterprise.id);
    workspaces.add(enterprise.workspaceId);
  }
  if (!directory.enterprises.length) return { kind: "empty", title: "暂无已授权企业", detail: "请联系项目管理员关联企业或开通查看权限。" };
  if (!directory.homeEnterpriseId || !ids.has(directory.homeEnterpriseId)) return {
    kind: "empty", title: "所属企业尚未确认", detail: "请联系项目管理员确认企业归属，再重新加载。",
  };
  const enterprises = directory.enterprises.filter(enterprise => enterprise.rights.view === true);
  if (!enterprises.length) return { kind: "empty", title: "暂无已授权企业", detail: "请联系项目管理员开通企业查看权限。" };
  return { kind: "ready", directory, enterprises };
}

function sameEnterprise(a: EnterpriseSummary, b: EnterpriseSummary): boolean {
  return a.id === b.id && a.workspaceId === b.workspaceId && a.code === b.code && a.name === b.name
    && a.role === b.role && a.synthetic === b.synthetic && a.rights.view === b.rights.view
    && a.rights.operate === b.rights.operate && a.rights.export === b.rights.export;
}

export function workspaceState(props: EnterpriseWorkspaceProps): WorkspaceReady | WorkspaceNotice {
  const directory = directoryState(props);
  if (directory.kind !== "ready") return directory;
  // Never show retained context data during refresh or rejection.
  if (props.context.loading) return { kind: "loading", title: "正在确认当前企业…", detail: "企业切换完成后再显示记录。" };
  if (props.context.error) return errorNotice(props.context.error);
  if (!props.selectedEnterpriseId) return { kind: "empty", title: "请选择当前企业", detail: "从授权企业列表选择，确认后显示该企业记录。" };
  const selected = directory.enterprises.find(enterprise => enterprise.id === props.selectedEnterpriseId);
  if (!selected) return { kind: "mismatch", title: "所选企业不在当前授权范围", detail: "请重新加载授权企业列表后选择。" };
  const context = props.context.data;
  if (!context) return { kind: "empty", title: "企业上下文尚未载入", detail: "请重新加载当前企业。" };
  const { host, enterprise, records } = context;
  if (!sameEnterprise(selected, enterprise) || host.audience !== "client" || host.currentScope.kind !== "workspace"
    || host.currentScope.id !== selected.workspaceId || !host.plugin.configured || !host.plugin.enabled
    || host.plugin.installation !== "enabled" || !host.permissions.includes("workspace.context.read")
    || !host.currentScope.permissions.includes("workspace.context.read")) return mismatch();
  // A true right must agree with the host's permission snapshot; no role-based grants.
  for (const [right, permission] of [["operate", "plugin.ai-itrade.enterprise.operate"], ["export", "plugin.ai-itrade.enterprise.export"]] as const) {
    if (enterprise.rights[right] && (!host.permissions.includes(permission) || !host.currentScope.permissions.includes(permission))) return mismatch();
  }
  const recordIds = new Set<string>();
  for (const record of records) {
    if (!record.id || recordIds.has(record.id) || record.enterpriseId !== enterprise.id
      || !["own", "assigned", "enterprise"].includes(record.access)) return mismatch();
    recordIds.add(record.id);
  }
  return { kind: "ready", directory: directory.directory, context };
}

export const roleLabels = { admin: "项目管理员", operator: "运营人员", user: "普通用户" } as const;
export const accessLabels = { own: "本人记录", assigned: "明确分派给本人", enterprise: "企业授权记录" } as const;
