"use client";
import { useMemo } from "react";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { PluginSettings, createPluginSettingsApi } from "../_components/plugin-settings";
import { NewsSettings } from "../_components/news-settings";
import { MemberBillingManagement } from "../_components/plugin-settings/member-billing";
import { EmailSettings } from "../_components/plugin-settings/email-settings";
export function PluginSettingsHost() { return <AdminShell permission="admin.config.manage"><Settings /></AdminShell>; }
function Settings() {
  const { request, session, permissions, can, refresh } = useAdmin();
  const api = useMemo(() => createPluginSettingsApi(request), [request]);
  const sessionKey = session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|");
  return <><PluginSettings api={api} canManage={can("admin.config.manage")} revalidate={refresh} sessionKey={sessionKey} />
    {can("admin.config.manage") && <EmailSettings key={`email:${sessionKey}`} request={request} canManageSecrets={can("admin.secret.manage")} />}
    {can("admin.config.manage") && <NewsSettings key={sessionKey} request={request} />}
    {can("admin.config.manage") && can("admin.client.manage") && <MemberBillingManagement key={`billing:${sessionKey}`} request={request} />}</>;
}
