"use client";

import type { ITradeLoginMethod, ITradeLoginResult } from "@aij/contracts";
import Link from "next/link";
import { useCallback, useState } from "react";
import { ITradeLoginPreview } from "../_components/login-form/login-form";
import styles from "./login-preview-host.module.css";

/** Local interaction preview: no transport, credentials log, or authentication effect. */
export function LoginPreviewHost() {
  const [method, setMethod] = useState<ITradeLoginMethod>("email");
  const [attempts, setAttempts] = useState(0);
  const submit = useCallback(async (): Promise<ITradeLoginResult> => {
    setAttempts(value => value + 1);
    await new Promise(done => setTimeout(done, 1200));
    return { authenticated: false, error: { code: "PREVIEW_ONLY", message: "", correlationId: "TEST-FORM-PREVIEW" } };
  }, []);
  return <div className={styles.preview}>
    <div className={styles.note} role="note"><span><strong>合成表单交互预览</strong> · 不发送登录请求，不创建会话。手机号真实接入待验收。</span><span role="status">测试提交次数：{attempts}</span><Link href="/client/login">前往真实 AIJ 客户登录</Link></div>
    <ITradeLoginPreview method={method} pending={false} error={null} supportedMethods={["email", "phone"]} onMethodChange={setMethod} onSubmit={submit} />
  </div>;
}
