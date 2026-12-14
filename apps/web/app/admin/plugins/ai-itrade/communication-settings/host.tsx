"use client";
import { useMemo } from "react";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { CommunicationSettingsPanel } from "../_components/communication-settings/panel";
import { EnterpriseChannelStatusPanel } from "../_components/communication-settings/channel-status";
import { parseCommunicationSettingsSnapshot, parseSaveCommunicationSettings } from "../_components/communication-settings/contract";
import { parseAdminChannelConnectionsSnapshot } from "../../../../ai-itrade/_components/channel-connections/contract";
export function CommunicationSettingsHost() { return <AdminShell permission="admin.config.manage"><Content /></AdminShell>; }
function Content() {
  const { request, session, permissions, can } = useAdmin();
  const sessionKey = session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|");
  const api = useMemo(() => ({ read: async () => parseCommunicationSettingsSnapshot(await request("/admin/plugins/ai-itrade/communication-settings")),
    save: async (input: Parameters<typeof parseSaveCommunicationSettings>[0]) => parseCommunicationSettingsSnapshot(await request("/admin/plugins/ai-itrade/communication-settings", "PUT", parseSaveCommunicationSettings(input))) }), [request]);
  const loadStatuses = useMemo(() => async () => parseAdminChannelConnectionsSnapshot(await request("/admin/plugins/ai-itrade/channel-connections")), [request]);
  return <>
    <CommunicationSettingsPanel api={api} canManage={can("admin.config.manage")} sessionKey={sessionKey} />
    <div style={{ marginTop: 16 }}><EnterpriseChannelStatusPanel load={loadStatuses} sessionKey={sessionKey} /></div>
  </>;
}
