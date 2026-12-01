"use client";
import { Alert } from "antd";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { BusinessLedger } from "../_components/business-ledger";
import type { LedgerKind } from "../_components/business-ledger/types";
import { useRouter } from "next/navigation";
import { businessAuditUrl, hasBusinessAuditMenu } from "../business-audit/navigation";
const permission = { marketing: "plugin.ai-itrade.marketing-ledger.view", trade: "plugin.ai-itrade.trade-ledger.view" } as const;
export function AdminBusinessLedgerHost({ kind, testMode, initialEnterpriseId, initialRecordId }: { kind: LedgerKind; testMode: boolean; initialEnterpriseId?: string; initialRecordId?: string }) {
  return <AdminShell permission={permission[kind]}><Ledger kind={kind} testMode={testMode} initialEnterpriseId={initialEnterpriseId} initialRecordId={initialRecordId} /></AdminShell>;
}
function Ledger({ kind, testMode, initialEnterpriseId, initialRecordId }: { kind: LedgerKind; testMode: boolean; initialEnterpriseId?: string; initialRecordId?: string }) {
  const { request, session, can, menus } = useAdmin(), router = useRouter();
  const auditEnabled = can("admin.log.read") && can("plugin.ai-itrade.business-audit.view") && hasBusinessAuditMenu(menus);
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 合成企业与业务记录" />}
    <BusinessLedger request={request} identityKey={session.user.id + ":" + session.csrfToken} allowedKinds={[kind]} initialEnterpriseId={initialEnterpriseId} initialRecordId={initialRecordId}
      onBusinessAudit={auditEnabled ? (record, cid) => router.push(businessAuditUrl(kind === "marketing" ? "marketing-task" : "trade-document", record.enterpriseId, cid, record.id)) : undefined} />
  </>;
}
