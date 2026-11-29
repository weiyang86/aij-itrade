"use client";

import { useId } from "react";
import Link from "next/link";
import styles from "./account-entry.module.css";

export type AccountEntryLinksProps = {
  configured: boolean;
  pending?: boolean;
};

/** Navigation only. Existing ClientAuth pages own every account operation. */
export function AccountEntryLinks({ configured, pending = false }: AccountEntryLinksProps) {
  const id = useId();
  const available = configured === true && !pending;
  const unavailable = !configured
    ? "账号服务尚未配置，注册与密码找回暂不可用。"
    : pending ? "正在提交登录请求，完成后可注册或找回密码。" : "";

  return <div className={styles.entry}>
    <nav className={styles.links} aria-label="客户账号操作"
      aria-describedby={`${id}-account-help${unavailable ? ` ${id}-account-status` : ""}`}>
      <span>还没有账号？</span>
      {available ? <>
        <Link className={styles.action} href="/client/register" prefetch={false}>立即注册</Link>
        <Link className={styles.action} href="/client/forgot-password" prefetch={false}>忘记密码</Link>
      </> : <>
        <span className={styles.action} role="link" aria-disabled="true">立即注册</span>
        <span className={styles.action} role="link" aria-disabled="true">忘记密码</span>
      </>}
    </nav>
    <p className={styles.note} id={`${id}-account-help`}>
      注册后需验证邮箱再登录；注册不会自动加入 Workspace 或获得企业权限。
    </p>
    <p className={styles.status} id={`${id}-account-status`} role="status" aria-live="polite" aria-atomic="true">{unavailable}</p>
  </div>;
}
