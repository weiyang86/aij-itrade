"use client";

import { Alert, Button, ConfigProvider, Form, Input, Spin } from "antd";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./itrade-admin-login.module.css";

import { adminApi as api, adminTheme as theme, AdminSessionData as Session, RequestFailure } from "./admin-api";
function Frame({ children }: { children: React.ReactNode }) {
  return <ConfigProvider theme={{...theme,token:{...theme.token,colorPrimary:'#175ac0',borderRadius:7}}}><main className={`auth-frame ${styles.frame}`}>
    <div className="auth-intro"><Link href="/" className="auth-brand" aria-label="AI-iTrade 首页">AI-iTrade<span>国际数字贸易</span></Link>
      <div className="auth-intro-copy"><p className="eyebrow">AI-iTrade 管理中心</p><h1>连接业务，<br />让贸易更高效。</h1><p>统一管理企业业务、知识与渠道，<br />在明确授权范围内协作与追踪。</p><div className={styles.features}><span>企业业务</span><span>AI 能力</span><span>安全治理</span></div></div>
      <p className="auth-footer">AI-iTrade · 管理员专用入口</p>
    </div>
    <div className="auth-panel">{children}</div>
  </main></ConfigProvider>;
}

// Directed source Form/Input/Button adaptation; no default password or browser token storage.
export function AdminLogin() {
  const router = useRouter(), [form] = Form.useForm();
  const [checking, setChecking] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<Session>("/auth/session").then(() => { if (active) router.replace("/admin"); }).catch(() => {
      if (active) setChecking(false);
    });
    return () => { active = false; };
  }, [router]);
  async function login(values: { username: string; password: string }) {
    setBusy(true); setError("");
    try {
      await api("/auth/browser-login", { method: "POST", headers: { "Content-Type": "application/json", "X-AIJ-Client": "web" }, body: JSON.stringify(values) });
      form.resetFields(["password"]); router.replace("/admin");
    } catch (failure) {
      setError(failure instanceof RequestFailure && failure.status === 401 ? "用户名或密码不正确，请重新输入。" : failure instanceof RequestFailure && failure.status === 403 ? "当前访问地址未获允许，请从本项目的登录地址进入。" : "暂时无法连接服务，请稍后重试。");
    } finally { setBusy(false); }
  }
  return <Frame><div className="auth-card"><p className="auth-kicker">AI-iTrade / ADMIN</p><h2>登录管理中心</h2><p className="auth-description">使用本项目管理员账号，继续管理工作。</p>
    {checking ? <div role="status" className="auth-loading"><Spin /><span>正在确认登录状态…</span></div> : <>
      {error && <div role="alert" className="auth-alert"><Alert type="error" showIcon title={error} /></div>}
      <Form form={form} name="admin-login" layout="vertical" onFinish={login} requiredMark={false} autoComplete="on">
        <Form.Item label="用户名" name="username" rules={[{ required: true, message: "请输入用户名" }, { max: 64, message: "用户名过长" }]}><Input autoComplete="username" autoFocus maxLength={64} disabled={busy} /></Form.Item>
        <Form.Item label="密码" name="password" rules={[{ required: true, message: "请输入密码" }]}><Input.Password autoComplete="current-password" maxLength={72} disabled={busy} /></Form.Item>
        <Button type="primary" htmlType="submit" block loading={busy}>登录</Button>
      </Form>
      <p className="auth-help">没有管理员账号？请联系项目负责人。</p>
    </>}
  </div></Frame>;
}
