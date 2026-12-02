"use client";

import { AdminAuditLogs } from "../../components/admin-audit-logs";
import { AdminShell } from "../../components/admin-shell";
import { Suspense } from "react";

export default function AuditLogsPage() {
  return <AdminShell permission="admin.log.read"><Suspense fallback={<div role="status">正在读取审计查询…</div>}><AdminAuditLogs /></Suspense></AdminShell>;
}
