"use client";

import { Alert, Button, Checkbox, Form, Input, Select, Space, Spin, Tag } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminSettingsRequest } from "./types";
import { mailFailure, parseMailSnapshot, type MailSettings, type MailSnapshot } from "./email-contract";
import styles from "./plugin-settings.module.css";

const endpoint = "/admin/plugins/ai-itrade/plugin-settings/email";
export function EmailSettings({ request, canManageSecrets }: { request: AdminSettingsRequest; canManageSecrets: boolean }) {
  const [snapshot, setSnapshot] = useState<MailSnapshot | null>(null);
  const [draft, setDraft] = useState<MailSettings | null>(null);
  const [usernameRef, setUsernameRef] = useState("");
  const [passwordRef, setPasswordRef] = useState("");
  const [clearUsername, setClearUsername] = useState(false);
  const [clearPassword, setClearPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const revision = useRef(0);
  const apply = useCallback((value: unknown) => {
    const saved = parseMailSnapshot(value);
    setSnapshot(saved); setDraft(saved.settings); setUsernameRef(""); setPasswordRef(""); setClearUsername(false); setClearPassword(false); setConflict(false);
  }, []);
  const failed = useCallback((failure: unknown) => {
    const result = mailFailure(failure);
    setError(result.message); setConflict(result.conflict);
    if (result.denied) { setSnapshot(null); setDraft(null); setUsernameRef(""); setPasswordRef(""); }
  }, []);
  const read = useCallback(async () => {
    const current = ++revision.current;
    setBusy(true); setError(""); setNotice("");
    try { const result = await request<unknown>(endpoint); if (revision.current === current) apply(result); }
    catch (failure) { if (revision.current === current) failed(failure); }
    finally { if (revision.current === current) setBusy(false); }
  }, [apply, failed, request]);
  useEffect(() => {
    const timer = setTimeout(() => void read(), 0);
    return () => { clearTimeout(timer); revision.current += 1; };
  }, [read]);
  async function save() {
    if (!snapshot || !draft || busy || conflict) return;
    const current = ++revision.current;
    setBusy(true); setError(""); setNotice("");
    try {
      const credentialRefs = { ...(clearUsername ? { username: null } : usernameRef ? { username: usernameRef } : {}),
        ...(clearPassword ? { password: null } : passwordRef ? { password: passwordRef } : {}) };
      const result = await request<unknown>(endpoint, "PUT", { settings: draft, expectedVersion: snapshot.version,
        ...(Object.keys(credentialRefs).length ? { credentialRefs } : {}) });
      if (revision.current === current) {
        const saved = parseMailSnapshot(result);
        if (saved.version !== snapshot.version + 1 || JSON.stringify(saved.settings) !== JSON.stringify(draft)) throw new Error("邮件配置响应不可用");
        apply(saved); setNotice("邮件配置已保存。公网投递尚未验证，保存不代表已送达。");
      }
    } catch (failure) { if (revision.current === current) failed(failure); }
    finally { if (revision.current === current) setBusy(false); }
  }
  const editable = !!snapshot?.canEdit && !busy;
  const secretsEditable = editable && canManageSecrets && snapshot?.canManageSecrets === true;
  function edit(patch: Partial<MailSettings>) { setDraft(value => value ? { ...value, ...patch } : null); setNotice(""); }
  return <section className={`admin-table-panel ${styles.panel} ${styles.mail}`} aria-label="注册邮件设置">
    <div className={styles.heading}><h2>注册与密码邮件</h2><Space wrap>
      <Tag color={snapshot?.settings.enabled ? "blue" : "default"}>{snapshot ? snapshot.settings.enabled ? "已启用配置" : "尚未启用" : "配置尚未读取"}</Tag>
      <Tag color="orange">公网投递未验证</Tag></Space></div>
    <p className="admin-help">用于邮箱验证与密码重置。本地测试服务仅支持 example.test，QQ 等公网邮箱需要真实 SMTP。运行环境须选择 SMTP 模式才使用此配置。</p>
    {error && <Alert type="error" showIcon role="alert" title={error} />}
    {notice && <div role="status"><Alert type="success" showIcon title={notice} /></div>}
    {busy && !snapshot && <div role="status" className={styles.loading}><Spin size="small" /> 正在读取邮件配置…</div>}
    <Space wrap className={styles.actions}><Button loading={busy} onClick={() => void read()}>重新读取邮件配置</Button>
      {snapshot && <span>保存版本：{snapshot.version === 0 ? "尚未保存" : `v${snapshot.version}`}</span>}</Space>
    {draft && snapshot && <Form layout="vertical" onFinish={() => void save()} requiredMark={false}>
      <Form.Item><Checkbox checked={draft.enabled} disabled={!editable} onChange={event => edit({ enabled: event.target.checked })}>启用真实 SMTP 配置</Checkbox></Form.Item>
      <div className={styles.fields}>
        <Form.Item label="SMTP 主机" htmlFor="mail-host" extra="填写邮件服务商提供的域名。"><Input id="mail-host" value={draft.host} maxLength={253} autoComplete="off" disabled={!editable} onChange={event => edit({ host: event.target.value })} placeholder="smtp.example.com" /></Form.Item>
        <Form.Item label="加密连接" htmlFor="mail-tls"><Select id="mail-tls" value={draft.port} disabled={!editable} options={[{ value: 465, label: "465 · TLS" }, { value: 587, label: "587 · STARTTLS（必须加密）" }]} onChange={(port: 465 | 587) => edit({ port, tlsMode: port === 465 ? "implicit" : "starttls" })} /></Form.Item>
        <Form.Item label="发件邮箱" htmlFor="mail-from" extra="单个邮箱地址，需由邮件服务商授权。"><Input id="mail-from" type="email" value={draft.from} maxLength={254} autoComplete="off" disabled={!editable} onChange={event => edit({ from: event.target.value })} /></Form.Item>
        <Form.Item label="客户网站地址" htmlFor="mail-origin" extra="验证链接使用的 HTTPS 网站地址，不含路径。"><Input id="mail-origin" value={draft.clientOrigin} maxLength={300} autoComplete="off" disabled={!editable} onChange={event => edit({ clientOrigin: event.target.value })} placeholder="https://trade.example.com" /></Form.Item>
        <Form.Item label={`SMTP 用户名引用 · ${snapshot.credentials.username ? "已配置" : "未配置"}`} htmlFor="mail-username-ref" extra="先在原密钥中心登记；留空保留当前引用。"><Input id="mail-username-ref" value={usernameRef} maxLength={200} autoComplete="off" disabled={!secretsEditable || clearUsername} onChange={event => { setUsernameRef(event.target.value); setNotice(""); }} placeholder="env://AIJ_SECRET_… 或 local://…" /><Checkbox checked={clearUsername} disabled={!secretsEditable} onChange={event => { setClearUsername(event.target.checked); setNotice(""); }}>清除用户名引用</Checkbox></Form.Item>
        <Form.Item label={`SMTP 密码引用 · ${snapshot.credentials.password ? "已配置" : "未配置"}`} htmlFor="mail-password-ref" extra="填写密钥引用，本表不接收明文密码或授权码。"><Input id="mail-password-ref" value={passwordRef} maxLength={200} autoComplete="off" disabled={!secretsEditable || clearPassword} onChange={event => { setPasswordRef(event.target.value); setNotice(""); }} placeholder="env://AIJ_SECRET_… 或 local://…" /><Checkbox checked={clearPassword} disabled={!secretsEditable} onChange={event => { setClearPassword(event.target.checked); setNotice(""); }}>清除密码引用</Checkbox></Form.Item>
      </div>
      {!secretsEditable && <p className="admin-help">更换凭据引用需要密钥管理权限，现有引用可保留。</p>}
      <Button type="primary" htmlType="submit" loading={busy} disabled={!editable || conflict}>保存邮件配置</Button>
    </Form>}
  </section>;
}
