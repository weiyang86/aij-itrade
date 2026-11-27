"use client";

import { Card, Empty, Select, Typography } from "antd";
import type { ITradeHostContext, ITradeLoadState } from "@aij/contracts";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "../../components/client-api.mjs";
import { hostError, loadITradeClientContext } from "./adapters";
import { ITradeShell } from "../_components/shell/ITradeShell";
import { SyntheticShellPreview } from "../_components/shell/preview-fixture";
import styles from "./client-host.module.css";

type Workspace = { workspace: { id: string; name: string }; role: { code: string } };
export function ITradeClientHost({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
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
  if (preview && state.data) return <div className={styles.host}><SyntheticShellPreview /><Link className={styles.previewReturn} href="/ai-itrade">返回真实工作台</Link></div>;
  return <div className={styles.host}>
    <ITradeShell {...state} activeHref="/ai-itrade" onRetry={() => void load()} onSignOut={() => void signOut()}
      scopeControl={state.data ? <Select aria-label="当前授权工作空间" value={state.data.currentScope.id} className={styles.scopeSelect} options={workspaces.map(row => ({ value: row.workspace.id, label: row.workspace.name }))} onChange={id => void load(id)} /> : undefined}>
      {allowPreview && <div className={styles.previewNav}><span>真实会话 · 业务企业与经营指标待接入</span><Link href="/ai-itrade/preview">查看原型测试预览</Link></div>}
      {state.data && <Card title="工作区概览"><p>项目：{state.data.project.name}</p><p>当前授权范围：{state.data.currentScope.name}</p><Empty description="经营指标尚未接入" /><Typography.Text type="secondary">业务企业档案与当前 Workspace 的映射尚未配置。</Typography.Text></Card>}
    </ITradeShell>
    {!state.loading && !state.data && <Link className={styles.loginLink} href="/client/login">使用 AIJ 账号登录</Link>}
  </div>;
}
