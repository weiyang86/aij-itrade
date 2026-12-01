"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "antd";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { AdminCampaignLeads, createAdminCampaignLeadsApi, type LedgerKind, type SourceReference } from "../_components/admin-campaign-leads";
import { businessAuditUrl, hasBusinessAuditMenu } from "../business-audit/navigation";
const permissions = { campaign: "plugin.ai-itrade.campaign-ledger.view", lead: "plugin.ai-itrade.lead-ledger.view" } as const;
type Props = { kind: LedgerKind; testMode: boolean; initialEnterpriseId?: string; initialRecordId?: string };
export function AdminCampaignLeadsHost(props: Props) {
  return <AdminShell permission={permissions[props.kind]}><Ledger {...props} /></AdminShell>;
}
function Ledger({ kind, testMode, initialEnterpriseId, initialRecordId }: Props) {
  const { request, session, permissions: rights, can, menus } = useAdmin(), router = useRouter();
  const api = useMemo(() => createAdminCampaignLeadsApi(request), [request]);
  const allowedKinds = (["campaign", "lead"] as const).filter(k => can(permissions[k]));
  const allowedPaths = new Set<string>();
  function visit(nodes: typeof menus) { for (const node of nodes) { if (node.path) allowedPaths.add(node.path); visit(node.children); } }
  visit(menus);
  const canOpenSource = (source: SourceReference) => source.kind === "marketing-task"
    && can("plugin.ai-itrade.marketing-ledger.view") && allowedPaths.has("/admin/plugins/ai-itrade/records/marketing");
  const openSource = (source: SourceReference) => {
    if (!canOpenSource(source)) return;
    router.push("/admin/plugins/ai-itrade/records/marketing?" + new URLSearchParams({ enterpriseId: source.enterpriseId, recordId: source.id }));
  };
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 合成活动与线索 · 联系信息脱敏 · 不提供业务写入或导出" />}
    <AdminCampaignLeads api={api} identityKey={JSON.stringify([session.user.id, session.csrfToken, [...rights.effectivePermissions].sort()])}
      allowedKinds={allowedKinds} canViewCampaigns={can(permissions.campaign)} canViewLeads={can(permissions.lead)}
      initialKind={kind} initialEnterpriseId={initialEnterpriseId} initialRecordId={initialRecordId}
      onBusinessAudit={can("admin.log.read") && can("plugin.ai-itrade.business-audit.view") && hasBusinessAuditMenu(menus)
        ? (enterpriseId, cid) => router.push(businessAuditUrl(kind === "campaign" ? "marketing-campaign" : "marketing-task-lead", enterpriseId, cid)) : undefined}
      canOpenSource={canOpenSource} onOpenSource={openSource} />
  </>;
}
