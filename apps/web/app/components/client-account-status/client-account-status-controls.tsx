"use client";

import { useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { AccountStatusModel, accountStatusTarget } from "./model";
import type { ClientAccountStatusControlsProps } from "./types";
import styles from "./client-account-status.module.css";

/** Exported view permits actual React SSR and handler tests without a second state implementation. */
export function ClientAccountStatusView({ member, canManage, model, id }: Pick<ClientAccountStatusControlsProps, "member" | "canManage"> & { model: AccountStatusModel; id: string }) {
  const state = model.getSnapshot();
  const target = accountStatusTarget(member, canManage);
  if (!canManage) return null;
  if (!target) return <p className={styles.note} role="status">{
    member.status === "pending_verification" || (member.status === "disabled" && !member.emailVerified)
      ? "账号尚未完成邮箱验证，不能通过启用账号完成验证；无邮箱的旧身份也不能在此启用。"
      : "当前账号状态不支持停用或启用。"
  }</p>;
  const disabling = target === "disabled";
  const blocked = !state.ready || state.pending || state.result !== null;
  return <section className={styles.panel} aria-label="客户账号状态管理" aria-busy={state.pending}>
    <h3 className={styles.title}>{disabling ? "停用客户账号" : "启用客户账号"}</h3>
    <p className={styles.note}>当前客户：<strong>{member.nickname}</strong></p>
    <p id={`${id}-impact`} className={styles.note}>{disabling
      ? "停用后将撤销当前项目会话，客户不能继续登录。账号状态变更也会使其他项目的旧令牌失效。"
      : "启用后客户可重新登录；不会恢复已撤销的当前项目会话、其他旧会话或权限。"}</p>
    <form onSubmit={event => { event.preventDefault(); void model.submit(); }}>
      <label className={styles.label} htmlFor={`${id}-password`}>当前管理员密码</label>
      <input id={`${id}-password`} className={styles.password} type="password" autoComplete="current-password"
        value={state.password} maxLength={72} disabled={blocked} aria-describedby={`${id}-impact ${id}-password-help`}
        aria-invalid={state.error ? true : undefined}
        onChange={event => model.changePassword(event.currentTarget.value)} />
      <p id={`${id}-password-help`} className={styles.help}>请核验你自己的管理员密码，长度 1–72 个字符且 UTF-8 不超过 72 字节。</p>
      <button type="submit" className={disabling ? styles.danger : styles.primary} disabled={blocked}>
        {state.pending ? "正在核验并提交…" : disabling ? "确认停用账号" : "确认启用账号"}
      </button>
    </form>
    {state.error && <p className={styles.error} role="alert">{state.error}</p>}
    {state.result && <p className={styles.success} role="status">{state.result.changed
      ? state.result.status === "disabled" ? `账号已停用，已撤销当前项目 ${state.result.revokedSessions} 个会话。` : "账号已启用，请重新登录；旧会话和权限不会恢复。"
      : "账号已处于目标状态，没有重复变更。"}</p>}
    <span className={styles.help} role="status" aria-live="polite">{state.pending ? "提交期间请勿切换客户账号，完成后刷新客户状态。" : ""}</span>
  </section>;
}

function ScopedControls(props: ClientAccountStatusControlsProps) {
  const [model] = useState(() => new AccountStatusModel(props));
  const id = useId();
  useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useLayoutEffect(() => { model.activate(); return () => model.dispose(); }, [model]);
  useLayoutEffect(() => { model.configure(props); }, [model, props]);
  return <ClientAccountStatusView member={props.member} canManage={props.canManage} model={model} id={id} />;
}

export function ClientAccountStatusControls(props: ClientAccountStatusControlsProps) {
  // Any context change destroys the secret and invalidates the previous request before mounting the new form.
  const scope = JSON.stringify([props.member.id, props.member.status, props.member.emailVerified, props.canManage]);
  return <ScopedControls key={scope} {...props} />;
}
