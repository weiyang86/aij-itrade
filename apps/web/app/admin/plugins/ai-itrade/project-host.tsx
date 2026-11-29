"use client";

import { Button } from "antd";
import type { ITradeHostContext, ITradeLoadState, ITradeProjectOverview } from "@aij/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AdminShell, useAdmin } from "../../../components/admin-shell";
import { hostError } from "../../../ai-itrade/_host/adapters";
import { ITradeAdminOverview, overviewContextKey } from "../../../ai-itrade/_components/admin-overview";
import { syntheticAdminOverviewPreviewProps } from "../../../ai-itrade/_components/admin-overview/preview";
import styles from "./project-host.module.css";
import { authorizedFoundationLinks } from "./foundation-links";
import { AdminEnterpriseOverview } from "./_components/business-overview";
import type { LedgerKind } from "./_components/business-ledger/types";

export function ITradeAdminHost({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
  return <AdminShell permission="plugin.ai-itrade.project.view" unavailableMessage="管理员登录或菜单服务尚未装载，请配置身份服务后重新检查。"><ProjectOverview preview={preview} allowPreview={allowPreview} /></AdminShell>;
}

/** Admin project configuration semantics; no operating KPIs are derived here. */
export function ProjectOverview({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
  const { request, menus, permissions, session } = useAdmin();
  const router = useRouter();
  const foundationLinks = authorizedFoundationLinks(menus, permissions.effectivePermissions);
  const allowedKinds: LedgerKind[] = (["marketing", "trade"] as const).filter(kind => permissions.effectivePermissions.includes(`plugin.ai-itrade.${kind}-ledger.view`));
  const [state, setState] = useState<ITradeLoadState<ITradeHostContext>>({ data: null, loading: true, error: null });
  const load = useCallback(async (signal?: AbortSignal) => {
    setState({ data: null, loading: true, error: null });
    try {
      const data = await request<ITradeHostContext>("/plugins/ai-itrade/admin/context");
      if (!signal?.aborted) setState({ data, loading: false, error: null });
    } catch (error) { if (!signal?.aborted) setState({ data: null, loading: false, error: hostError(error) }); }
  }, [request]);
  useEffect(() => { const control = new AbortController(); const initial = setTimeout(() => void load(control.signal), 0); return () => { clearTimeout(initial); control.abort(); }; }, [load]);
  const data: ITradeProjectOverview | null = state.data ? {
    project: state.data.project, plugin: state.data.plugin, currentScope: state.data.currentScope,
    availableInterfaces: [{ label: "项目上下文", path: "/api/plugins/ai-itrade/admin/context" }]
  } : null;
  const revision = state.data?.correlationId ?? "unconnected";
  return <div className={styles.host}>
    {allowPreview && state.data && <nav className={styles.previewNav} aria-label="项目概览预览模式">
      <span>{preview ? "合成数据 · 原型组件预览" : "真实会话 · 企业业务按显式授权读取"}</span>
      <Link href={preview ? "/admin/plugins/ai-itrade" : "/admin/plugins/ai-itrade/preview"}>{preview ? "返回真实项目" : "查看原型测试预览"}</Link>
    </nav>}
    {preview && state.data ? <ITradeAdminOverview {...syntheticAdminOverviewPreviewProps} /> : <ITradeAdminOverview layout="full"
      loading={state.loading} error={state.error} data={data} contextRevision={revision} correlationId={state.data?.correlationId}
      display={data ? { contextKey: overviewContextKey(data, revision), provenance: "host", visibility: "unresolved",
        identityDisplay: state.data!.identity.displayName, environmentLabel: allowPreview ? "本地隔离测试环境 · 合成测试账号与企业" : null,
        authorizedEnterpriseRows: null, hostFilteredActions: foundationLinks.map(({ id }) => ({ id })) } : null}
      enterpriseBusiness={state.data ? <AdminEnterpriseOverview request={request} identityKey={session.user.id + ":" + session.csrfToken}
        allowedKinds={allowedKinds} onOpenLedger={({ kind, enterpriseId }) => router.push(`/admin/plugins/ai-itrade/records/${kind}?enterpriseId=${encodeURIComponent(enterpriseId)}`)} /> : undefined}
      onAction={id => { const target = foundationLinks.find(link => link.id === id); if (target) router.push(target.href); }}
    />}
    {state.error && <Button onClick={() => void load()}>重新检查</Button>}
  </div>;
}
