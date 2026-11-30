"use client";
import { useMemo } from "react";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { PluginSettings, createPluginSettingsApi } from "../_components/plugin-settings";
export function PluginSettingsHost() { return <AdminShell permission="admin.config.manage"><Settings /></AdminShell>; }
function Settings() {
  const { request, session, permissions, can, refresh } = useAdmin();
  const api = useMemo(() => createPluginSettingsApi(request), [request]);
  return <PluginSettings api={api} canManage={can("admin.config.manage")} revalidate={refresh}
    sessionKey={session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|")} />;
}
