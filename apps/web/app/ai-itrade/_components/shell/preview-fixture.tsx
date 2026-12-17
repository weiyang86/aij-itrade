"use client";

import type { ITradeHostContext } from "@aij/contracts";
import type { ReactNode } from "react";
import { ITradeShell } from "./ITradeShell";
import { shellNavigationOrder } from "./model";

const labels = ["经营工作台", "应用中心", "AI 数字营销", "AI 数字贸易", "AI 分析决策", "跨境沟通", "RAG 对话", "知识资料", "数据湖仓", "系统设置"];
/** SYNTHETIC TEST DATA ONLY. Never merge this list into a real host context. */
export const syntheticShellContext: ITradeHostContext = {
  audience: "client", identity: { id: "synthetic-preview-account", displayName: "预览账号" },
  project: { id: "synthetic-preview-project", name: "预览项目" },
  currentScope: { kind: "workspace", id: "synthetic-preview-space", name: "预览空间", role: "预览身份", permissions: ["synthetic.preview"] },
  navigationItems: shellNavigationOrder.map((id, index) => ({ id, label: labels[index], href: "#", permission: "synthetic.preview" })),
  permissions: ["synthetic.preview"], plugin: { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" }, correlationId: null,
};

/** All eight navigation entries are disabled preview actions; no business routes or authorization. */
export function SyntheticShellPreview({ children }: { children?: ReactNode }) {
  return <ITradeShell loading={false} error={null} data={syntheticShellContext} activeHref="#" enterpriseScope={{ id: "synthetic-enterprise", name: "入驻企业" }}>
    <p role="note">预览数据 · 全 8 菜单仅用于定稿样式核对，业务功能尚未接通。</p>
    {children}
  </ITradeShell>;
}
