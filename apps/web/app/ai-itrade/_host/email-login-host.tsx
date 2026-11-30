"use client";

import type { ITradeLoginInput } from "@aij/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { EmailLogin } from "../_components/email-login/email-login";
import { AccountEntryLinks } from "../_components/account-entry";
import { loginITradeClient } from "./adapters";
import styles from "./email-login-host.module.css";

/** Only AIJ's real login followed by a matching Cookie /me can confirm success. */
export function EmailLoginHost({ configured, synthetic }: { configured: boolean; synthetic: boolean }) {
  const router = useRouter();
  const submit = useCallback((input: ITradeLoginInput) => loginITradeClient(input, configured), [configured]);
  const authenticated = useCallback(() => { router.replace("/ai-itrade"); router.refresh(); }, [router]);
  const accountActions = useCallback((pending: boolean) => <AccountEntryLinks configured={configured} pending={pending} />, [configured]);
  return <div className={styles.host}>
    <div className={styles.note} role="note">
      <span>{synthetic ? "隔离测试环境 · 使用合成测试账号 · " : ""}邮箱密码登录；注册与找回复用 AIJ 账号入口，手机号登录尚未配置。</span>
      <Link href="/client/login">AIJ 客户入口</Link>
    </div>
    <EmailLogin pending={false} error={null} onSubmit={submit} onAuthenticated={authenticated} accountActions={accountActions} />
  </div>;
}
