"use client";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { AuditExportControls } from "./export-controls";
import { useRouter } from "next/navigation";
import { Alert } from "antd";
import { createClientApi } from "@aij/sdk";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { sourceDetailPath } from "./navigation";
import { EnterpriseBusinessAudit, createEnterpriseBusinessAuditApi, AUDIT_KINDS, AUDIT_KIND_PERMISSIONS, sourceLedgerHref,
  type AuditSource, type AuditSelectors } from "../../../../components/ai-itrade/enterprise-business-audit";

const originalApi = createClientApi(() => process.env.NEXT_PUBLIC_API_URL);
const paths = { "marketing-task": "marketing", "trade-document": "trade", "marketing-campaign": "campaigns", "marketing-task-lead": "leads" };
export function EnterpriseBusinessAuditHost(props: { initialSelectors: AuditSelectors; testMode: boolean }) {
  return <AdminShell permission="plugin.ai-itrade.business-audit.view"><Session {...props} /></AdminShell>;
}
function Session(props: { initialSelectors: AuditSelectors; testMode: boolean }) {
  const { session, permissions } = useAdmin();
  return <BoundSession key={JSON.stringify([session.user.id, session.csrfToken, [...permissions.effectivePermissions].sort()])} {...props} />;
}
function BoundSession({ initialSelectors, testMode }: { initialSelectors: AuditSelectors; testMode: boolean }) {
  const { session, permissions, can, menus, refresh } = useAdmin(), router = useRouter();
  const alive = useRef(true);
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const api = useMemo(() => createEnterpriseBusinessAuditApi(originalApi), []);
  const rejected = useCallback(() => { void refresh(); }, [refresh]);
  const menuPaths = new Set<string>();
  function visit(nodes: typeof menus) { for (const item of nodes) { if (item.path) menuPaths.add(item.path); visit(item.children); } }
  visit(menus);
  const canOpen = (source: AuditSource) => source.available && can(AUDIT_KIND_PERMISSIONS[source.kind])
    && menuPaths.has("/admin/plugins/ai-itrade/records/" + paths[source.kind]);
  async function open(source: AuditSource, signal: AbortSignal) {
    if (!alive.current || signal.aborted || !canOpen(source)) throw Object.assign(new Error("Source unavailable"), { status: 403 });
    const path = sourceDetailPath(source);
    const result = await originalApi<{ record?: { id: string; enterpriseId: string }; campaign?: { id: string; enterpriseId: string }; lead?: { id: string; enterpriseId: string } }>(path, { signal });
    const record = result.record ?? result.campaign ?? result.lead;
    if (!alive.current || signal.aborted) throw Object.assign(new Error("Source cancelled"), { name: "AbortError" });
    if (record?.id !== source.recordId || record.enterpriseId !== source.enterpriseId) throw new Error("Source binding unavailable");
    router.push(sourceLedgerHref(source));
  }
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 原企业业务审计安全元数据 · 不包含正文、联系人或原始请求 · 导出须另有明确权限" />}
    <EnterpriseBusinessAudit api={api} identityKey={JSON.stringify([session.user.id, session.csrfToken, permissions.effectivePermissions])}
      canReadAudit={can("admin.log.read")} canViewBusinessAudit={can("plugin.ai-itrade.business-audit.view")}
      allowedKinds={AUDIT_KINDS.filter(kind => can(AUDIT_KIND_PERMISSIONS[kind]))} initialSelectors={initialSelectors}
      onSelectionChange={query => window.history.replaceState(null, "", "/admin/plugins/ai-itrade/business-audit?" + query)}
      onAccessRejected={rejected} canOpenSource={canOpen} onOpenSource={open}
      renderExport={value => <AuditExportControls key={JSON.stringify([session.user.id, session.csrfToken, value])}
        {...value} request={originalApi} canExport={can("plugin.ai-itrade.business-audit.export")} onDenied={rejected} />} />
  </>;
}
