"use client";
import { useMemo } from "react";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { CommunicationSettingsPanel } from "../_components/communication-settings/panel";
import { parseCommunicationSettingsSnapshot, parseSaveCommunicationSettings } from "../_components/communication-settings/contract";
export function CommunicationSettingsHost() { return <AdminShell permission="admin.config.manage"><Content /></AdminShell>; }
function Content() {
  const { request, session, permissions, can } = useAdmin();
  const api = useMemo(() => ({ read: async () => parseCommunicationSettingsSnapshot(await request("/admin/plugins/ai-itrade/communication-settings")),
    save: async (input: Parameters<typeof parseSaveCommunicationSettings>[0]) => parseCommunicationSettingsSnapshot(await request("/admin/plugins/ai-itrade/communication-settings", "PUT", parseSaveCommunicationSettings(input))) }), [request]);
  return <CommunicationSettingsPanel api={api} canManage={can("admin.config.manage")} sessionKey={session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|")} />;
}
