"use client";

import { useCallback, type ReactNode } from "react";
import type { ITradeHostError, ITradeLoginInput, ITradeLoginResult } from "@aij/contracts";
import { ITradeLoginPreview } from "../login-form/login-form";
import type { LoginFormOptions } from "../login-form/model";

/** Mirrors ClientLoginDto and ClientAuthService input limits, not authentication. */
export const AIJ_EMAIL_LOGIN_SERVER_POLICY = Object.freeze({
  emailMaxLength: 254, lowercaseEmail: true, passwordMaxUtf8Bytes: 72,
}) satisfies NonNullable<LoginFormOptions["serverPolicy"]>;

export type EmailLoginProps = {
  pending: boolean;
  error: ITradeHostError | null;
  onSubmit: (input: ITradeLoginInput) => Promise<ITradeLoginResult>;
  onAuthenticated: () => void;
  onRejected?: (error: ITradeHostError) => void;
  /** Change when the host replaces the login context; drops drafts and old results. */
  resetKey?: string | number;
  accountActions?: (pending: boolean) => ReactNode;
  agreementUrl?: string | null;
};

/** Controlled Brain composition. The host owns the real adapter and session. */
export function EmailLogin({ pending, error, onSubmit, onAuthenticated, onRejected, resetKey, accountActions, agreementUrl }: EmailLoginProps) {
  const onResult = useCallback((result: ITradeLoginResult) => {
    if (result.authenticated === true) onAuthenticated();
    else onRejected?.(result.error);
  }, [onAuthenticated, onRejected]);

  return <ITradeLoginPreview key={resetKey} method="email" supportedMethods={["email"]}
    pending={pending} error={error} onSubmit={onSubmit} onResult={onResult}
    passwordMinLength={1} passwordMaxLength={72} serverPolicy={AIJ_EMAIL_LOGIN_SERVER_POLICY} accountActions={accountActions} agreementUrl={agreementUrl} />;
}
