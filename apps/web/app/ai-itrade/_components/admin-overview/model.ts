import type { ITradeLoadState, ITradeProjectOverview } from "@aij/contracts";
import type { ReactNode } from "react";

export const overviewStats = [
  ["enabledAccounts", "已启用演示账号", "accounts"],
  ["enterpriseSamples", "企业台账（样例）", "enterprise"],
  ["pendingReviews", "待审核任务", "clock"],
  ["enabledChannels", "启用演示渠道", "chat"],
] as const;
export const businessCountLabels = [
  ["marketingTasks", "营销任务"], ["campaignLeads", "模板线索"],
  ["tradeDocuments", "贸易文档任务"], ["analysisRuns", "预设问数"],
  ["channelEvents", "三方渠道事件"],
] as const;
export const overviewSections = [
  ["overview", "项目概览"], ["config", "插件设置"], ["accounts", "账号与权限"],
  ["enterprises", "企业覆盖"], ["industry", "行业数据库"], ["governance", "数据治理"],
  ["knowledge", "模型与知识"], ["languages", "多语言"], ["workflow", "业务审核"],
  ["channels", "渠道联调"], ["records", "业务记录"], ["measurements", "验收测量"], ["audit", "审计日志"],
] as const;
export const overviewActions = [
  { id: "config", label: "插件设置", group: "environment", restricted: false },
  { id: "records", label: "打开记录", group: "business", restricted: false },
  { id: "audit", label: "审计日志", group: "operations", restricted: false },
  { id: "industry", label: "行业数据库", group: "resources", restricted: false },
  { id: "governance", label: "数据治理", group: "resources", restricted: true },
  { id: "rag", label: "RAG 检索配置", group: "resources", restricted: false },
  { id: "enterprises", label: "企业覆盖", group: "resources", restricted: false },
  { id: "measurements", label: "验收测量", group: "resources", restricted: false },
  { id: "base-accounts", label: "账号与角色分配", group: "foundation", restricted: false },
  { id: "base-roles", label: "权限策略", group: "foundation", restricted: false },
  { id: "base-clients", label: "客户账号", group: "foundation", restricted: false },
  { id: "base-dictionaries", label: "数据字典", group: "foundation", restricted: false },
  { id: "base-configuration", label: "系统配置", group: "foundation", restricted: false },
  { id: "base-model-routing", label: "模型路由", group: "foundation", restricted: false },
  { id: "base-files", label: "附件管理", group: "foundation", restricted: false },
  { id: "base-logs", label: "管理员日志", group: "foundation", restricted: false },
  { id: "workflow", label: "业务审核", group: "scope", restricted: true },
] as const;

export type OverviewActionId = typeof overviewActions[number]["id"];
export type OverviewActionGroup = typeof overviewActions[number]["group"];
export type OverviewStats = Record<typeof overviewStats[number][0], number | null>;
export type OverviewBusinessCounts = Record<typeof businessCountLabels[number][0], number | null>;
export type AuthorizedEnterpriseRow = {
  id: string; name: string; view: boolean; operate: boolean; export: boolean;
};
export type OverviewOperation = {
  id: string; event: string; actor: string; occurredAtLabel: string;
  status: string; tone: "success" | "pending" | "failure";
};
/** A single server-authorized snapshot. It is presentation data, never a permission grant. */
export type ITradeAdminOverviewDisplay = {
  contextKey: string;
  visibility: "project" | "restricted" | "unresolved";
  provenance: "host" | "synthetic-preview";
  identityDisplay?: string | null;
  environmentLabel?: string | null;
  authorizedEnterpriseRows?: readonly AuthorizedEnterpriseRow[] | null;
  stats?: Partial<OverviewStats>;
  businessCounts?: Partial<OverviewBusinessCounts>;
  recentOperations?: readonly OverviewOperation[] | null;
  /** IDs already filtered by the host. Unknown/duplicate IDs are discarded locally. */
  hostFilteredActions?: readonly { id: string; disabledReason?: string }[];
};
export type ITradeAdminOverviewProps = ITradeLoadState<ITradeProjectOverview> & {
  /** Separate enterprise grant owner; does not change project visibility or global statistics. */
  enterpriseBusiness?: ReactNode;
  /** Presentation only; full adds empty cards, never business-data authorization. */
  layout?: "full" | "auto";
  /** Change for every identity/authorization/request snapshot; use no secrets here. */
  contextRevision: string;
  display?: ITradeAdminOverviewDisplay | null;
  correlationId?: string | null;
  onAction?: (id: OverviewActionId) => void;
};
export type OverviewAction = typeof overviewActions[number] & { disabledReason: string | null };

/** Bind supplemental data to project, scope, permission snapshot and host revision. */
export function overviewContextKey(data: ITradeProjectOverview, revision: string): string {
  return JSON.stringify([revision, data.project.id, data.currentScope.kind, data.currentScope.id,
    [...data.currentScope.permissions].sort(), data.plugin.configured, data.plugin.enabled]);
}

function count(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function buildAdminOverviewModel(props: ITradeAdminOverviewProps) {
  // Failure/loading wins over any stale data supplied by the caller.
  if (props.error) return { status: "error" as const, error: props.error };
  if (props.loading) return { status: "loading" as const };
  if (!props.data) return { status: "unconnected" as const };
  if (!props.data.plugin.enabled || !props.data.plugin.configured) return { status: "unavailable" as const };
  const data = props.data;
  const display = props.contextRevision && props.display?.contextKey === overviewContextKey(data, props.contextRevision)
    ? props.display : null;
  // Scope kind alone is not evidence of global business-data authorization.
  const restricted = data.currentScope.kind !== "project" || display?.visibility !== "project";
  const full = props.layout === "full";
  const grants = new Map<string, { disabledReason?: string }>();
  for (const grant of display?.hostFilteredActions ?? []) {
    if (!overviewActions.some(action => action.id === grant.id)) continue;
    // Identical grants collapse; a denial wins over duplicates in either order.
    if (!grants.get(grant.id)?.disabledReason?.trim()) grants.set(grant.id, grant);
  }
  const actions: OverviewAction[] = overviewActions.filter(action => full || !restricted || action.restricted).map(action => {
    const grant = grants.get(action.id);
    const allowedInScope = !restricted || action.restricted || (full && action.group === "foundation");
    return { ...action, disabledReason: !allowedInScope ? "当前访问范围不允许此业务入口"
      : !grant ? "宿主未授权或尚未接入此入口"
      : grant.disabledReason?.trim() || (!props.onAction ? "宿主尚未提供操作回调" : null) };
  });
  return {
    status: "ready" as const, data, restricted, authorizationPending: display?.visibility === "unresolved",
    synthetic: display?.provenance === "synthetic-preview",
    identityDisplay: display?.identityDisplay?.trim() || "当前身份未接入",
    environmentLabel: display?.environmentLabel?.trim() || "环境名称未接入",
    // Restricted output contains no protected global values, even in the local view model.
    stats: restricted ? [] : overviewStats.map(([id, label, icon]) => ({ id, label, icon, value: count(display?.stats?.[id]) })),
    businessCounts: restricted ? [] : businessCountLabels.map(([id, label]) => ({ id, label, value: count(display?.businessCounts?.[id]) })),
    authorizedEnterpriseRows: display?.authorizedEnterpriseRows ?? null,
    recentOperations: restricted ? null : display?.recentOperations?.slice(0, 5) ?? null,
    actions,
  };
}

/** Shared by the rendered button and tests; one activation invokes the host once. */
export function activateOverviewAction(props: ITradeAdminOverviewProps, id: OverviewActionId): boolean {
  const model = buildAdminOverviewModel(props);
  if (model.status !== "ready" || !model.actions.some(action => action.id === id && !action.disabledReason) || !props.onAction) return false;
  props.onAction(id);
  return true;
}
