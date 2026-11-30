"use client";

import { Alert } from "antd";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { EnterpriseLedger } from "../_components/enterprise-ledger";
import { authorizedFoundationLinks } from "../foundation-links";

const permission = "plugin.ai-itrade.enterprise-ledger.view";
export function EnterpriseLedgerHost({ testMode }: { testMode: boolean }) {
  return <AdminShell permission={permission}><Ledger testMode={testMode} /></AdminShell>;
}
function Ledger({ testMode }: { testMode: boolean }) {
  const { request, session, permissions, menus, can } = useAdmin();
  const foundation = authorizedFoundationLinks(menus, permissions.effectivePermissions);
  const paths = new Set<string>();
  function visit(nodes: typeof menus, depth = 0) {
    if (depth > 32) return;
    for (const menu of nodes) { if (menu.path) paths.add(menu.path); visit(menu.children, depth + 1); }
  }
  visit(menus);
  const destination = (path: string, code: string, enterpriseId: string) => paths.has(path) && can(code)
    ? path + "?" + new URLSearchParams({ enterpriseId }).toString() : null;
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 企业及账号样例，数据来源按台账标识" />}
    <EnterpriseLedger request={request} allowed={can(permission)}
      identityKey={session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|")}
      links={({ enterpriseId, memberId }) => ({
        // The original account page is a directory, not an invented per-member route.
        accountHref: memberId === null ? foundation.find(link => link.id === "base-clients")?.href ?? null : null,
        marketingHref: destination("/admin/plugins/ai-itrade/records/marketing", "plugin.ai-itrade.marketing-ledger.view", enterpriseId),
        tradeHref: destination("/admin/plugins/ai-itrade/records/trade", "plugin.ai-itrade.trade-ledger.view", enterpriseId),
        auditHref: foundation.find(link => link.id === "base-logs")?.href ?? null,
      })} />
  </>;
}
