"use client";

import { Alert, Button, Card, Empty, Select, Space, Spin, Typography } from "antd";
import type { ITradeHostContext, ITradeLoadState } from "@aij/contracts";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "../../components/client-api.mjs";
import { hostError, loadITradeClientContext } from "./adapters";
import { ITradeConfigurationNotice } from "./configuration-notice";

type Workspace = { workspace: { id: string; name: string }; role: { code: string } };
export function ITradeClientHost() {
  const [state, setState] = useState<ITradeLoadState<ITradeHostContext>>({ loading: true, data: null, error: null });
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const generation = useRef({ value: 0 });
  const load = useCallback(async (workspaceId?: string) => {
    const version = ++generation.current.value;
    setState({ loading: true, data: null, error: null });
    try {
      // Never restore an account or grant snapshot from browser storage.
      await clientApi("/client/auth/me");
      const page = await clientApi<{ items: Workspace[] }>("/client/workspaces?page=1&pageSize=100");
      if (version !== generation.current.value) return;
      setWorkspaces(page.items);
      const selected = workspaceId ?? page.items[0]?.workspace.id;
      if (!selected) { setState({ loading: false, data: null, error: null }); return; }
      const data = await loadITradeClientContext(selected);
      if (version === generation.current.value) setState({ loading: false, data, error: null });
    } catch (error) { if (version === generation.current.value) { setWorkspaces([]); setState({ loading: false, data: null, error: hostError(error) }); } }
  }, []);
  useEffect(() => {
    const control = generation.current;
    const initial = setTimeout(() => void load(), 0);
    const focused = () => void load();
    window.addEventListener("focus", focused);
    return () => { clearTimeout(initial); control.value++; window.removeEventListener("focus", focused); };
  }, [load]);
  async function signOut() {
    generation.current.value++; setWorkspaces([]); setState({ loading: true, data: null, error: null });
    try { await clientApi("/client/auth/logout", { method: "POST" }); setState({ loading: false, data: null, error: { code: "SESSION_REQUIRED", message: "已退出，请重新登录。", correlationId: null } }); }
    catch (error) { setState({ loading: false, data: null, error: hostError(error) }); }
  }
  return <main style={{ maxWidth: 1100, margin: "0 auto", padding: 24 }}>
    <Space orientation="vertical" size="large" style={{ width: "100%" }}>
      <ITradeConfigurationNotice />
      <Typography.Title level={1}>AI-iTrade</Typography.Title>
      {state.loading && <Spin aria-label="正在验证 AIJ 会话和范围" />}
      {state.error && <Alert type="warning" showIcon title={state.error.message} description={state.error.correlationId ? "关联 ID：" + state.error.correlationId : undefined} action={<Button onClick={() => void load()}>重试</Button>} />}
      {!state.data && <Link href="/client/login">使用 AIJ 账号登录</Link>}
      {state.data && <>
        <Space wrap><Typography.Text>{state.data.identity.displayName}</Typography.Text><Select aria-label="当前授权工作空间" value={state.data.currentScope.id} style={{ minWidth: 220 }} options={workspaces.map(row => ({ value: row.workspace.id, label: row.workspace.name }))} onChange={id => void load(id)} /><Button onClick={() => void signOut()}>退出登录</Button></Space>
        <nav aria-label="获准的 AI-iTrade 导航"><Space wrap>{state.data.navigationItems.map(item => <Link aria-current="page" href={item.href} key={item.id}>{item.label}</Link>)}</Space></nav>
        <Card title="工作区概览"><p>项目：{state.data.project.name}</p><p>当前授权范围：{state.data.currentScope.name} · {state.data.currentScope.role}</p><p>插件：已启用</p><Empty description="经营指标尚未配置" /><Typography.Text type="secondary">业务企业档案与当前 Workspace 的映射尚未配置。</Typography.Text><p>关联 ID：{state.data.correlationId ?? "未提供"}</p></Card>
      </>}
      {!state.loading && !state.error && !state.data && <Empty description="暂无可访问的工作空间，请联系管理员授权。" />}
    </Space>
  </main>;
}
