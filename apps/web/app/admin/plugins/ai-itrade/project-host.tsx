"use client";

import { Alert, Button, Card, Descriptions, Empty, Space, Spin, Typography } from "antd";
import type { ITradeHostContext, ITradeLoadState } from "@aij/contracts";
import { useCallback, useEffect, useState } from "react";
import { AdminShell, useAdmin } from "../../../components/admin-shell";
import { ITradeConfigurationNotice } from "../../../ai-itrade/_host/configuration-notice";
import { hostError } from "../../../ai-itrade/_host/adapters";

export function ITradeAdminHost() {
  return <><ITradeConfigurationNotice /><AdminShell permission="plugin.ai-itrade.project.view" unavailableMessage="管理员登录或菜单服务尚未装载，请配置身份服务后重新检查。"><ProjectOverview /></AdminShell></>;
}

/** Admin project configuration semantics; no operating KPIs are derived here. */
export function ProjectOverview() {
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
  return <Space orientation="vertical" size="large" style={{ width: "100%" }}>
    <Typography.Title level={1}>AI-iTrade · 项目概览</Typography.Title>
    {state.loading && <Spin aria-label="正在获取项目上下文" />}
    {state.error && <Alert type="error" showIcon title={state.error.message} action={<Button onClick={() => void load()}>重试</Button>} />}
    {state.data && <Card title={state.data.project.name}>
      <Descriptions column={1} items={[
        { key: "identity", label: "当前身份", children: state.data.identity.displayName },
        { key: "project", label: "项目 ID", children: state.data.project.id },
        { key: "scope", label: "当前项目范围", children: state.data.currentScope.name },
        { key: "configured", label: "宿主配置", children: state.data.plugin.configured ? "已配置" : "配置不完整" },
        { key: "enabled", label: "插件生命周期", children: state.data.plugin.enabled ? "已启用" : "未启用" },
        { key: "api", label: "可用接口", children: "/api/plugins/ai-itrade/admin/context" },
        { key: "correlation", label: "关联 ID", children: state.data.correlationId ?? "未提供" }
      ]} />
      {!state.data.navigationItems.length && <Empty description="当前账号暂无获准菜单" />}
    </Card>}
  </Space>;
}
