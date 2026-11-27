"use client";

import { Button } from "antd";
import type { ITradeHostContext, ITradeLoadState, ITradeProjectOverview } from "@aij/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminShell, useAdmin } from "../../../components/admin-shell";
import { hostError } from "../../../ai-itrade/_host/adapters";
import { ITradeAdminOverview, overviewContextKey } from "../../../ai-itrade/_components/admin-overview";
import { syntheticAdminOverviewPreviewProps } from "../../../ai-itrade/_components/admin-overview/preview";
import styles from "./project-host.module.css";

export function ITradeAdminHost({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
  return <AdminShell permission="plugin.ai-itrade.project.view" unavailableMessage="管理员登录或菜单服务尚未装载，请配置身份服务后重新检查。"><ProjectOverview preview={preview} allowPreview={allowPreview} /></AdminShell>;
}

/** Admin project configuration semantics; no operating KPIs are derived here. */
export function ProjectOverview({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
  const { request } = useAdmin();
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
    {!preview && state.data?.navigationItems.filter(item => item.id === "core-client-accounts").map(item => <nav key={item.id} className={styles.previewNav} aria-label="已授权底座能力"><span>使用 AIJ 已授权的账号能力</span><Link href={item.href}>{item.label}</Link></nav>)}
    {allowPreview && state.data && <nav className={styles.previewNav} aria-label="项目概览预览模式">
      <span>{preview ? "合成数据 · 原型组件预览" : "真实会话 · 业务数据待接入"}</span>
      <Link href={preview ? "/admin/plugins/ai-itrade" : "/admin/plugins/ai-itrade/preview"}>{preview ? "返回真实项目" : "查看原型测试预览"}</Link>
    </nav>}
    {preview && state.data ? <ITradeAdminOverview {...syntheticAdminOverviewPreviewProps} /> : <ITradeAdminOverview
      loading={state.loading} error={state.error} data={data} contextRevision={revision} correlationId={state.data?.correlationId}
      display={data ? { contextKey: overviewContextKey(data, revision), provenance: "host", visibility: "restricted",
        identityDisplay: state.data!.identity.displayName, authorizedEnterpriseRows: null, hostFilteredActions: [] } : null}
    />}
    {state.error && <Button onClick={() => void load()}>重新检查</Button>}
  </div>;
}
