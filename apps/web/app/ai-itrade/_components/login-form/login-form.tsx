"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import Image from "next/image";
import { BusinessLocaleProvider, useBusinessText } from "../business-locale/context";
import { preferenceLanguageOptions } from "../personal-preferences/dictionary";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { callingCodes, emailMaxLength, LoginFormModel, nextLoginMethod, passwordLimits } from "./model";
import type { LoginFormOptions } from "./model";
import { loginMessages } from "./messages";
import { loginHtmlLang, readLoginLocale, writeLoginLocale } from "./login-locale";
import { prototypeLogo } from "./prototype-brand";
import styles from "./login-form.module.css";

export type { LoginFormOptions } from "./model";
const subscribeHydration = () => () => {};
const clientHydrated = () => true;
const serverHydrated = () => false;
const emptySubscribe = () => () => {};

function Glyph({ name }: { name: "email" | "phone" | "marketing" | "trade" | "analysis" | "chat" | "eye" | "eyeOff" }) {
  const paths = {
    email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
    phone: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M10.5 18h3" /></>,
    marketing: <><path d="M4 12a8 8 0 0 1 5-7l3-2 3 2a8 8 0 0 1 5 7v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M12 9v5m-2 0h4" /></>,
    trade: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 8h8m-6 0v4l2 2 2-2V8m-5 9h6" /></>,
    analysis: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="m7 15 3-4 3 2 3-5m-3 0h3v3" /></>,
    chat: <><path d="M20 11a7.5 7.5 0 0 1-7.5 7.5H9l-5 2v-4a7.5 7.5 0 0 1 4.5-13h4A7.5 7.5 0 0 1 20 11Z" /><path d="M8 11h.01m4 0h.01m4 0h.01" /></>,
    eye: <><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.5" /></>,
    eyeOff: <><path d="M3 3l18 18M10 6.3c.6-.2 1.3-.3 2-.3 6 0 9.5 6 9.5 6a15.6 15.6 0 0 1-3 3.4M6.2 8.3A16.6 16.6 0 0 0 2.5 12s3.5 6 9.5 6c1.4 0 2.6-.3 3.7-.8" /><path d="M10.2 10.2a2.5 2.5 0 1 0 3.6 3.6" /></>,
  };
  return <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

/** Form/card only. All real authentication and session confirmation belong to its host. */
type LoginFormContent = {
  accountActions?: (pending: boolean) => ReactNode;
  /** Omit for a form without an agreement, or pass null while the agreement is unavailable. */
  agreementUrl?: string | null;
};
export function ITradeLoginForm(props: LoginFormOptions & LoginFormContent) {
  const t = useBusinessText(loginMessages);
  const { accountActions, agreementUrl, ...formOptions } = props;
  // Keep credentials inert until React can intercept submit (no native GET fallback).
  const hydrated = useSyncExternalStore(subscribeHydration, clientHydrated, serverHydrated);
  const [model] = useState(() => new LoginFormModel(formOptions));
  const [agreementRejected, setAgreementRejected] = useState(false);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const id = useId();
  const identifierRef = useRef<HTMLInputElement>(null);
  const dialRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const agreementRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const emailTabRef = useRef<HTMLButtonElement>(null);
  const phoneTabRef = useRef<HTMLButtonElement>(null);
  const { method, pending, error, supportedMethods } = props;
  const { onSubmit, onMethodChange, passwordMinLength, passwordMaxLength, serverPolicy, onResult } = props;
  const supportedKey = supportedMethods.join();
  useLayoutEffect(() => {
    model.configure({ method, pending, error, supportedMethods: supportedKey.split(",") as LoginFormOptions["supportedMethods"],
      onSubmit, onMethodChange, passwordMinLength, passwordMaxLength, serverPolicy, onResult });
  }, [model, method, pending, error, supportedKey, onSubmit, onMethodChange, passwordMinLength, passwordMaxLength, serverPolicy, onResult]);
  useEffect(() => () => model.dispose(), [model]);
  useEffect(() => {
    const refs = { identifier: identifierRef, dial: dialRef, password: passwordRef, error: errorRef };
    if (state.focus && state.focusVersion) refs[state.focus].current?.focus();
  }, [state.focus, state.focusVersion]);

  const validMethod = state.supportedMethods.includes(state.method);
  const activeTab = validMethod ? state.method : state.supportedMethods[0];
  const disabled = !hydrated || state.pending || !validMethod;
  const limits = passwordLimits(props);
  const unavailable = !state.supportedMethods.length ? t("登录服务暂未开放。")
    : !validMethod ? t("当前登录方式尚未开放，请选择可用方式。")
      : !onSubmit ? t("登录服务尚未接入，暂时无法提交。") : "";
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!state.canSwitch) return;
    const next = nextLoginMethod(event.key, state.method, state.supportedMethods);
    if (!next) return;
    event.preventDefault();
    model.chooseMethod(next);
    (next === "email" ? emailTabRef : phoneTabRef).current?.focus();
  }
  const fieldError = (field: "identifier" | "dial" | "password") => state.fieldErrors[field]
    ? <span id={`${id}-${field}-error`} className={styles.fieldError}>{state.fieldErrors[field]}</span> : null;
  const methodNote = props.methodAvailabilityNote !== undefined
    ? props.methodAvailabilityNote
    : (!state.supportedMethods.includes("phone") ? t("手机号登录尚未配置，请使用邮箱登录。") : "");
  const passwordHelp = `${t("{min}–{max} 个字符，空格原样保留。", { min: limits.min, max: limits.max })}${
    serverPolicy ? ` ${t("UTF-8 编码最多 {bytes} 字节。", { bytes: serverPolicy.passwordMaxUtf8Bytes })}` : ""}`;
  const passwordAction = t(state.showPassword ? "隐藏密码" : "显示密码");
  const agreementError = !!agreementUrl && agreementRejected;

  return <section className={styles.card} aria-labelledby={`${id}-title`}>
    <div className={styles.title}><h1 id={`${id}-title`}>{t("登录工作台")}</h1><p>{t("面向中小企业的数字贸易工作台")}</p></div>
    <div className={styles.methods} role="tablist" aria-label={t("账号验证方式")}>
      {(["email", "phone"] as const).map(item => <button key={item} id={`${id}-tab-${item}`}
        ref={item === "email" ? emailTabRef : phoneTabRef} type="button" role="tab"
        aria-controls={`${id}-panel`} aria-selected={validMethod && state.method === item}
        tabIndex={item === activeTab ? 0 : -1}
        disabled={!state.supportedMethods.includes(item) || (!state.canSwitch && item !== state.method)}
        aria-describedby={!state.supportedMethods.includes(item) && methodNote ? `${id}-method-note` : undefined}
        title={!state.supportedMethods.includes(item) ? t("此登录方式尚未开放") : undefined}
        onKeyDown={onTabKey} onClick={() => model.chooseMethod(item)}>
        <Glyph name={item} />{item === "email" ? t("邮箱") : t("手机号")}
      </button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={validMethod ? `${id}-tab-${state.method}` : `${id}-title`}>
      <form className={styles.form} noValidate aria-busy={state.pending} aria-describedby={`${id}-availability`}
        onSubmit={event => {
          event.preventDefault();
          if (!hydrated) return;
          if (agreementUrl && model.getSnapshot().canSubmit && !agreementRef.current?.checked) {
            setAgreementRejected(true);
            agreementRef.current?.focus();
            return;
          }
          void model.submit();
        }}>
        <div ref={errorRef} tabIndex={-1} className={state.error ? styles.error : styles.srOnly}
          role="alert" aria-atomic="true">
          {state.error && <><p>{state.error.message}</p>{state.error.correlationId && <details><summary>{t("查看问题关联 ID")}</summary><code>{state.error.correlationId}</code></details>}</>}
        </div>
        {methodNote && <p id={`${id}-method-note`} className={styles.hint}>{methodNote}</p>}
        {state.method === "phone" ? <>
          <div className={styles.phoneField}>
            <label className={styles.field} htmlFor={`${id}-dial`}><span>{t("国家或地区区号")}</span>
              <input ref={dialRef} id={`${id}-dial`} name="dial" type="tel" autoComplete="tel-country-code"
                list={`${id}-dial-options`} maxLength={4} value={state.dial} disabled={disabled}
                aria-invalid={!!state.fieldErrors.dial} aria-describedby={`${id}-phone-help${state.fieldErrors.dial ? ` ${id}-dial-error` : ""}`}
                onChange={event => model.changeField("dial", event.target.value)} />
              <datalist id={`${id}-dial-options`}>{callingCodes.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</datalist>
              {fieldError("dial")}
            </label>
            <label className={styles.field} htmlFor={`${id}-identifier`}><span>{t("手机号码")}</span>
              <input ref={identifierRef} id={`${id}-identifier`} name="identifier" type="tel" inputMode="tel" autoComplete="tel-national"
                placeholder={t("请输入手机号码")} maxLength={40} required value={state.identifier} disabled={disabled}
                aria-invalid={!!state.fieldErrors.identifier} aria-describedby={`${id}-phone-help${state.fieldErrors.identifier ? ` ${id}-identifier-error` : ""}`}
                onChange={event => model.changeField("identifier", event.target.value)} />
              {fieldError("identifier")}
            </label>
          </div>
          <p className={styles.hint} id={`${id}-phone-help`}>{t("区号可手动输入。也可输入 + 或 00 开头的完整国际号码（7–15 位数字），此时忽略左侧区号；不含本地拨号前缀。")}</p>
        </> : <label className={styles.field} htmlFor={`${id}-identifier`}><span>{t("邮箱地址")}</span>
          <input ref={identifierRef} id={`${id}-identifier`} name="identifier" type="email" autoComplete="email"
            placeholder={t("请输入邮箱地址")} maxLength={emailMaxLength(props)} required value={state.identifier} disabled={disabled}
            aria-invalid={!!state.fieldErrors.identifier} aria-describedby={state.fieldErrors.identifier ? `${id}-identifier-error` : undefined}
            onChange={event => model.changeField("identifier", event.target.value)} />
          {fieldError("identifier")}
        </label>}
        <div className={styles.field}>
          <label htmlFor={`${id}-password`}>{t("密码")}</label>
          <div className={styles.passwordField}>
            <input ref={passwordRef} id={`${id}-password`} name="password" type={state.showPassword ? "text" : "password"}
              autoComplete="current-password" placeholder={t("请输入密码")} required minLength={limits.min} maxLength={limits.max}
              value={state.password} disabled={disabled} aria-invalid={!!state.fieldErrors.password}
              aria-describedby={`${id}-password-help${state.fieldErrors.password ? ` ${id}-password-error` : ""}`}
              onChange={event => model.changeField("password", event.target.value)} />
            <button type="button" className={styles.passwordToggle} disabled={disabled} aria-controls={`${id}-password`}
              aria-label={passwordAction} title={passwordAction} onClick={() => model.showPassword(!model.getSnapshot().showPassword)}>
              <Glyph name={state.showPassword ? "eyeOff" : "eye"} />
            </button>
          </div>
          {fieldError("password")}
        </div>
        <p className={styles.hint} id={`${id}-password-help`}>{passwordHelp}</p>
        {agreementUrl !== undefined && <>
          <div className={styles.agreement}>
            <input ref={agreementRef} id={`${id}-agreement`} type="checkbox" required={!!agreementUrl} disabled={disabled || !agreementUrl}
              aria-labelledby={`${id}-agreement-copy`} aria-invalid={agreementError || undefined}
              aria-describedby={agreementError || agreementUrl === null ? `${id}-agreement-note` : undefined} onChange={() => setAgreementRejected(false)} />
            <span id={`${id}-agreement-copy`}>
              <label htmlFor={`${id}-agreement`}>{t("同意")}</label>
              {agreementUrl ? <a href={agreementUrl} target="_blank" rel="noopener noreferrer">{t("《国际数字贸易智能平台用户协议》")}</a>
                : <span>{t("《国际数字贸易智能平台用户协议》")}</span>}
            </span>
            {agreementUrl === null && <small id={`${id}-agreement-note`}>{t("协议待发布")}</small>}
          </div>
          {agreementError && <p id={`${id}-agreement-note`} className={styles.fieldError} role="alert">{t("请先阅读并同意用户协议。")}</p>}
        </>}
        <button className={styles.submit} type="submit" disabled={!hydrated || !state.canSubmit}>{state.pending ? t("正在提交…") : t("登录")}<span aria-hidden="true">→</span></button>
        <noscript><p className={styles.hint}>{t("请启用 JavaScript 后使用登录表单。")}</p></noscript>
        <p id={`${id}-availability`} className={styles.hint}>{unavailable}</p>
        <p className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{state.pending ? t("正在提交登录请求，请稍候。") : state.notice || Object.values(state.fieldErrors).filter(Boolean).join(" ")}</p>
      </form>
    </div>
    {accountActions ? accountActions(state.pending) : <>
      <div className={styles.alternate}><span>{t("还没有账号？")}</span><button type="button" disabled aria-describedby={`${id}-actions-help`}>{t("立即注册")}</button><button type="button" disabled aria-describedby={`${id}-actions-help`}>{t("忘记密码")}</button></div>
      <p className={styles.actionNote} id={`${id}-actions-help`}>{t("注册与密码找回尚未开放，请联系管理员。")}</p>
    </>}
  </section>;
}

function LoginLanguageSwitcher({ locale, onChange }: { locale: PreferenceLanguage; onChange: (next: PreferenceLanguage) => void }) {
  const t = useBusinessText(loginMessages);
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = preferenceLanguageOptions.find(option => option.value === locale) ?? preferenceLanguageOptions[0];
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return <div className={styles.language} ref={root}>
    <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-languages`}
      aria-label={t("切换界面语言")} onClick={() => setOpen(value => !value)}>{current.label}⌄</button>
    {open && <div id={`${id}-languages`} className={styles.languageMenu} role="listbox" aria-label={t("界面语言")}>
      {preferenceLanguageOptions.map(option => <button key={option.value} type="button" role="option"
        aria-selected={option.value === locale}
        onClick={() => { onChange(option.value); setOpen(false); }}>{option.label}</button>)}
    </div>}
  </div>;
}

function AuthLayoutChrome({ locale, onChangeLocale, children }: {
  locale: PreferenceLanguage; onChangeLocale: (next: PreferenceLanguage) => void; children: ReactNode;
}) {
  const id = useId();
  const t = useBusinessText(loginMessages);
  return <main className={styles.page} lang={loginHtmlLang(locale)}>
    <header className={styles.header}>
      <div className={styles.brand}><Image src={prototypeLogo} width={44} height={44} unoptimized alt="" /><span><strong>AI-iTrade Brain</strong><small>{t("国际数字贸易智能平台")}</small></span></div>
      <LoginLanguageSwitcher locale={locale} onChange={onChangeLocale} />
    </header>
    <div className={styles.layout}>
      <aside className={styles.story} aria-labelledby={`${id}-story`}>
        <div><span className={styles.environment}><span aria-hidden="true" />{t("国际数字贸易智能平台")}</span>
          <h2 id={`${id}-story`}>{t("连接全球市场，")}<br />{t("协同处理贸易业务")}</h2>
          <p>{t("面向中小企业，在同一个平台开展数字营销、贸易处理、经营分析和跨境沟通。")}</p>
        </div>
        <div className={styles.platforms}>{([
          ["marketing", "AI 数字营销"], ["trade", "AI 数字贸易"], ["analysis", "AI 分析决策"], ["chat", "跨境沟通"],
        ] as const).map(([name, label]) => <span key={name}><Glyph name={name} />{t(label)}</span>)}</div>
      </aside>
      {children}
    </div>
    <footer className={styles.footer}>AI-iTrade Brain <span aria-hidden="true">·</span> {t("国际数字贸易智能平台")}</footer>
  </main>;
}

/** Standalone composition for the coordinator's route; no transport or simulated login. */
export function ITradeAuthLayout({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(emptySubscribe, readLoginLocale, () => "zh" as PreferenceLanguage);
  const [selectedLocale, setSelectedLocale] = useState<PreferenceLanguage | null>(null);
  const locale = selectedLocale ?? stored;
  function changeLocale(next: PreferenceLanguage) {
    writeLoginLocale(next);
    setSelectedLocale(next);
  }
  return <BusinessLocaleProvider locale={locale}>
    <AuthLayoutChrome locale={locale} onChangeLocale={changeLocale}>{children}</AuthLayoutChrome>
  </BusinessLocaleProvider>;
}

export function ITradeLoginPreview(props: LoginFormOptions & LoginFormContent) {
  return <ITradeAuthLayout><ITradeLoginForm {...props} /></ITradeAuthLayout>;
}
