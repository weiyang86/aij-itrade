import type { ITradeHostContext, ITradeNavigationItem, ITradeShellProps } from "@aij/contracts";

/** Order/icon metadata only: this list never grants or creates a navigation entry. */
export const shellNavigationOrder = ["dashboard", "app-center", "marketing", "trade", "analysis", "communication", "rag", "knowledge", "lakehouse", "settings"] as const;
const libraryEntries = new Set(["pdf-knowledge", "knowledge-sharing", "shared-knowledge-questions"]);

/** Keep legacy route admission and highlight the library when arriving through an old link. */
export function knowledgeSidebar(items: readonly ITradeNavigationItem[], activeId: string) {
  if (!items.some(item => item.id === "knowledge")) return { items, activeId };
  return { items: items.filter(item => !libraryEntries.has(item.id)), activeId: libraryEntries.has(activeId) ? "knowledge" : activeId };
}
export function shellNavigation(data: ITradeHostContext): ITradeNavigationItem[] {
  const seen = new Set<string>();
  return data.navigationItems.filter(item => {
    if (seen.has(item.id) || !data.permissions.includes(item.permission) || !/^(\/(?!\/)|#)/.test(item.href)) return false;
    seen.add(item.id);
    return true;
  }).sort((a, b) => {
    const rank = (id: string) => id === "overview" ? 0 : shellNavigationOrder.findIndex(key => key === id);
    const fallback = shellNavigationOrder.length - 1;
    return (rank(a.id) < 0 ? fallback : rank(a.id)) - (rank(b.id) < 0 ? fallback : rank(b.id));
  });
}

/** Presentation-only grouping of entries already admitted by the original host. */
export function shellNavigationGroups(items: readonly ITradeNavigationItem[]) {
  const present = new Set(items.map(item => item.id));
  const children: Readonly<Record<string, readonly string[]>> = {
    marketing: ["website-builder", "campaigns", "marketing-collaboration"],
    trade: ["trade-pdf", "trade-collaboration", "trade-news"],
    ...(present.has("analysis") ? { analysis: ["business-overview", "business-questions"] } : { "business-overview": ["business-questions"] }),
    ...(!present.has("lakehouse") ? { knowledge: ["industry-catalog"] } : {}),
    ...(present.has("lakehouse") ? { lakehouse: ["industry-catalog"] } : {}),
  };
  const attached = new Set(Object.entries(children).filter(([parent]) => present.has(parent)).flatMap(([, ids]) => ids));
  return items.filter(item => !attached.has(item.id)).map(item => ({ item,
    children: (children[item.id] ?? []).flatMap(id => items.filter(child => child.id === id)) }));
}
export function shellState(props: ITradeShellProps) {
  if (props.loading) return { kind: "loading", title: "正在验证会话与访问范围…" } as const;
  if (props.error) return { kind: "error", title: props.error.code === "ACCESS_DENIED" ? "暂无访问权限" : props.error.code === "SESSION_REQUIRED" ? "请先登录" : "暂时无法载入工作台" } as const;
  if (!props.data) return { kind: "empty", title: "暂无可访问的空间" } as const;
  if (!props.data.currentScope.id) return { kind: "empty", title: "未选择当前范围" } as const;
  const navigation = shellNavigation(props.data);
  if (!navigation.length) return { kind: "empty", title: "暂无已授权的导航入口" } as const;
  const activeId = navigation.find(item => item.href === props.activeHref)?.id;
  if (!activeId || props.data.audience !== "client") return { kind: "denied", title: "当前页面未获授权" } as const;
  return { kind: "ready", data: props.data, navigation, activeId } as const;
}
