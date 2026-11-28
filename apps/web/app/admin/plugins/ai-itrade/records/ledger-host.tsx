"use client";
import { Alert } from "antd";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { BusinessLedger } from "../_components/business-ledger";
import type { LedgerKind } from "../_components/business-ledger/types";
const permission = { marketing: "plugin.ai-itrade.marketing-ledger.view", trade: "plugin.ai-itrade.trade-ledger.view" } as const;
export function AdminBusinessLedgerHost({ kind, testMode }: { kind: LedgerKind; testMode: boolean }) {
  return <AdminShell permission={permission[kind]}><Ledger kind={kind} testMode={testMode} /></AdminShell>;
}
function Ledger({ kind, testMode }: { kind: LedgerKind; testMode: boolean }) {
  const { request, session } = useAdmin();
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 合成企业与业务记录" />}
    <BusinessLedger request={request} identityKey={session.user.id + ":" + session.csrfToken} allowedKinds={[kind]} />
  </>;
}
