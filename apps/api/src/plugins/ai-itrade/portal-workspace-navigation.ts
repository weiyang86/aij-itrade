import type { ITradeEnterpriseContext, ITradeNavigationItem } from "@aij/contracts";

/** Navigation over an already verified original enterprise context. Never a grant. */
export function portalWorkspaceNavigation(context: ITradeEnterpriseContext): ITradeEnterpriseContext {
  const { host, enterprise } = context;
  if (!host.sessionKey || !enterprise.rights.view || !host.permissions.includes("workspace.context.read")) return context;
  const items: ITradeNavigationItem[] = host.navigationItems.map(item => item.id === "overview"
    ? { ...item, id: "dashboard", label: "经营工作台" } : item);
  const add = (item: ITradeNavigationItem) => { if (!items.some(existing => existing.id === item.id)) items.push(item); };
  add({ id: "app-center", label: "应用中心", href: "/ai-itrade/app-center", permission: "workspace.context.read" });
  add({ id: "analysis", label: "AI 分析决策", href: "/ai-itrade/analysis", permission: "workspace.context.read" });
  add({ id: "communication", label: "跨境沟通", href: "/ai-itrade/communication", permission: "workspace.context.read" });
  if (host.permissions.some(permission => ["workspace.knowledge.query", "workspace.knowledge.manage"].includes(permission))) {
    add({ id: "rag", label: "RAG 知识检索", href: "/ai-itrade/rag",
      permission: host.permissions.includes("workspace.knowledge.query") ? "workspace.knowledge.query" : "workspace.knowledge.manage" });
  }
  // The original import/correction owner requires manage; query-only is not management.
  if (host.permissions.includes("workspace.knowledge.manage")) {
    add({ id: "lakehouse", label: "数据湖仓", href: "/ai-itrade/lakehouse", permission: "workspace.knowledge.manage" });
  }
  return { ...context, host: { ...host, navigationItems: items } };
}
