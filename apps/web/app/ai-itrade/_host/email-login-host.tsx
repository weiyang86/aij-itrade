"use client";

import type { ITradeLoginInput } from "@aij/contracts";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { EmailLogin } from "../_components/email-login/email-login";
import { AccountEntryLinks } from "../_components/account-entry";
import { loginITradeClient } from "./adapters";
import styles from "./email-login-host.module.css";

/** Only AIJ's real login followed by a matching Cookie /me can confirm success. */
export function EmailLoginHost({ configured, agreementUrl }: { configured: boolean; agreementUrl: string | null }) {
  const router = useRouter();
  const submit = useCallback((input: ITradeLoginInput) => loginITradeClient(input, configured), [configured]);
  const authenticated = useCallback(() => { router.replace("/ai-itrade"); router.refresh(); }, [router]);
  const accountActions = useCallback((pending: boolean) => <AccountEntryLinks configured={configured} pending={pending} />, [configured]);
  return <div className={styles.host}>
    <EmailLogin pending={false} error={null} onSubmit={submit} onAuthenticated={authenticated} accountActions={accountActions} agreementUrl={agreementUrl} />
  </div>;
}
