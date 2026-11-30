"use client";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { ModelOperations } from "../_components/model-operations";
function Content() {
  const { request, session, can, refresh } = useAdmin();
  return <ModelOperations api={request} sessionKey={session.user.id + ":" + session.csrfToken}
    canRead={can("admin.runtime.read")} canExport={can("plugin.ai-itrade.model-operations.export")}
    canReadAudit={can("admin.log.read")} revalidate={refresh} />;
}
export default function Page() { return <AdminShell permission="admin.runtime.read"><Content /></AdminShell>; }
