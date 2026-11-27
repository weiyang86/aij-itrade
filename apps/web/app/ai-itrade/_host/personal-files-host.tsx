"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi, clientRequestMessage } from "../../components/client-api.mjs";
import { PersonalFilesPanel } from "../_components/personal-files";
import { personalFilesApi } from "./personal-files-api";

type Principal = { id: string; nickname: string; email: string | null };

/** Independent foundation host: personal files need a valid client, no business-enterprise grant. */
export function PersonalFilesHost() {
  const [principal, setPrincipal] = useState<Principal | null>(null), [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const sequence = useRef({ value: 0 });
  const revalidate = useCallback(async () => {
    const version = ++sequence.current.value;
    // Preserve the mounted picker while focus returns from a native file dialog.
    // A changed identity remounts the panel; any failed revalidation clears it.
    setChecking(true); setError("");
    try { const me = await clientApi<Principal>("/client/auth/me"); if (sequence.current.value === version) setPrincipal(me); }
    catch (failure) { if (sequence.current.value === version) { setPrincipal(null); setError(clientRequestMessage(failure)); } }
    finally { if (sequence.current.value === version) setChecking(false); }
  }, []);
  useEffect(() => {
    const control = sequence.current, timer = setTimeout(() => void revalidate(), 0);
    const focused = () => void revalidate(); window.addEventListener("focus", focused);
    return () => { clearTimeout(timer); control.value++; window.removeEventListener("focus", focused); };
  }, [revalidate]);
  return <main className="client-workspace-frame" style={{ minHeight: "100vh", padding: "clamp(16px, 3vw, 40px)" }}>
    <nav aria-label="个人附件导航" style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 20 }}><Link href="/ai-itrade">AI-iTrade 工作台</Link><Link href="/client">客户 Workspace</Link><Link href="/client/login">切换登录账号</Link></nav>
    <p>AIJ Foundation · 个人文件 · 本地隔离测试环境</p>
    {checking && <p role="status">正在核验真实客户会话…</p>}
    {error && <div role="alert"><p>{error}</p><button onClick={() => void revalidate()}>重新核验</button><p><Link href="/client/login">使用已有客户账号登录</Link></p></div>}
    {principal && <PersonalFilesPanel key={principal.id} contextKey={principal.id} currentUserLabel={principal.nickname || principal.email || principal.id} api={personalFilesApi} onUnauthorized={() => { sequence.current.value++; setPrincipal(null); setError("登录已失效，请重新登录。"); }} />}
  </main>;
}
