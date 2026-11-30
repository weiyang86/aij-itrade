"use client";
import { useMemo } from "react";
import { Alert } from "antd";
import { AdminShell, useAdmin } from "../../../../components/admin-shell";
import { AdminAccessReview, createAdminAccessReviewApi } from "../_components/admin-access-review";
const view = "plugin.ai-itrade.admin-access.view";
export function AdminAccessReviewHost({ testMode }: { testMode: boolean }) {
  return <AdminShell permission={view}><Review testMode={testMode} /></AdminShell>;
}
function Review({ testMode }: { testMode: boolean }) {
  const { request, session, permissions, can } = useAdmin();
  const api = useMemo(() => createAdminAccessReviewApi(request), [request]);
  const original = ["admin.workspace.read", "admin.workspace.manage", "admin.workspace.grant.manage", view].every(can);
  return <>
    {testMode && <Alert type="info" title="本地隔离测试 · 仅合成管理员与企业，原SysUser会话及原企业授权" />}
    <AdminAccessReview api={api} sysUserId={session.user.id}
      identityKey={session.user.id + ":" + session.csrfToken + ":" + [...permissions.effectivePermissions].sort().join("|")}
      canView={original} canRequest={original && can("plugin.ai-itrade.admin-access.request")}
      canReview={original && can("plugin.ai-itrade.admin-access.review")} />
  </>;
}
