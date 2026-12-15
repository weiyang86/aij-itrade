"use client";

import { useCallback, useState } from "react";
import type { MouseEvent } from "react";
import type { ITradeNavigationItem } from "@aij/contracts";
import { shellNavigationGroups, shellState } from "./model";
import { ShellIcon } from "./Icon";
import type { ShellIconName } from "./Icon";
import { ShellPopover } from "./Popover";
import { shellBrandMark } from "./assets";
import type { ITradeShellViewProps } from "./types";
import styles from "./shell.module.css";
import { portalBrandName } from "./display-brand";
import { localizePortalNavigation, portalText } from "../personal-preferences/dictionary";
import type { PortalMessageKey } from "../personal-preferences/dictionary";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { BillingProfileEntry } from "../member-billing/panel";
import { BusinessLocaleProvider } from "../business-locale/context";

const symbols: Record<string, ShellIconName> = { overview: "home", dashboard: "home", marketing: "marketing", "website-builder": "marketing", campaigns: "marketing", "marketing-collaboration": "marketing",
  inbox: "bell", trade: "trade", "trade-pdf": "trade", "trade-collaboration": "trade", "trade-news": "trade",
  analysis: "analysis", "business-overview": "analysis", "business-questions": "analysis", "business-search": "search", reviews: "settings",
  knowledge: "knowledge", "knowledge-sharing": "knowledge", "shared-knowledge-questions": "knowledge", "pdf-knowledge": "knowledge", "industry-catalog": "database",
  communication: "chat", rag: "knowledge", lakehouse: "database", settings: "settings" };

export function ITradeShell(props: ITradeShellViewProps) {
  return <BusinessLocaleProvider locale={props.locale ?? "zh"}><LocalizedShell {...props} /></BusinessLocaleProvider>;
}

function LocalizedShell(props: ITradeShellViewProps) {
  const state = shellState(props);
  const t = (key: PortalMessageKey) => portalText(props.locale, key);
  const statusKeys: Record<string, PortalMessageKey> = { "正在验证会话与访问范围…": "status.loading", "暂无访问权限": "status.denied", "请先登录": "status.signIn", "暂时无法载入工作台": "status.error", "暂无可访问的空间": "status.empty", "未选择当前范围": "status.noScope", "暂无已授权的导航入口": "status.noNavigation", "当前页面未获授权": "status.pageDenied" };
  if (state.kind !== "ready") return <div className={styles.shell} data-itrade-shell lang={props.locale ?? "zh"}>
    <aside className={styles.sidebar} aria-label={t("shell.mainNavigation")}><Brand locale={props.locale} displayName={props.portalDisplayName} /></aside>
    <main className={styles.main} aria-busy={state.kind === "loading"}>
      <div className={styles.status} role={state.kind === "error" || state.kind === "denied" ? "alert" : "status"}>
        <h1>{t(statusKeys[state.title] ?? "status.error")}</h1>
        {props.error && <><p>{props.error.message}</p>{props.error.correlationId && <p>{t("shell.correlationId")}：{props.error.correlationId}</p>}</>}
        {state.kind === "empty" && <p>{t("shell.noAccessHint")}</p>}
        {state.kind !== "loading" && <button type="button" className={styles.control} disabled={!props.onRetry} title={t(props.onRetry ? "shell.retryHint" : "shell.retryUnavailable")} onClick={props.onRetry}>{t("shell.retry")}</button>}
      </div>
    </main>
  </div>;
  // A new account, scope, page or enterprise discards disclosure state immediately.
  return <ReadyShell key={JSON.stringify([state.data.identity.id, state.data.currentScope.kind, state.data.currentScope.id, props.activeHref, props.enterpriseScope?.id])} {...props} state={state} />;
}

function Brand({ locale, displayName }: { locale?: PreferenceLanguage; displayName?: string }) {
  const subtitle = portalBrandName(displayName) || portalText(locale, "shell.brandSubtitle");
  return <div className={styles.brand} aria-label={`AI-iTrade Brain ${subtitle}`}>
    {/* Embedded original asset has no remote optimization/fetch requirement. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className={styles.brandMark} src={shellBrandMark} alt="" width={44} height={44} />
    <div><strong>AI-iTrade Brain</strong><small>{subtitle}</small></div>
  </div>;
}

function ReadyShell(props: ITradeShellViewProps & { state: Extract<ReturnType<typeof shellState>, { kind: "ready" }> }) {
  const { data, navigation: authorizedNavigation, activeId } = props.state;
  const navigation = localizePortalNavigation(authorizedNavigation.filter(item => !props.hiddenNavigationIds?.includes(item.id)), props.locale);
  const t = (key: PortalMessageKey, values?: Readonly<Record<string, string | number>>) => portalText(props.locale, key, values);
  const [popover, setPopover] = useState<string | null>(null);
  const close = useCallback(() => setPopover(null), []);
  const enterprise = props.enterpriseScope?.id && props.enterpriseScope.name ? props.enterpriseScope : null;
  const scopeLabel = t(enterprise ? "shell.currentEnterprise" : "shell.currentSpace");
  const scopeName = enterprise?.name || data.currentScope.name || t("shell.noScope");
  const scopeKind = t(data.currentScope.kind === "project" ? "shell.project" : "shell.workspace");
  const language = props.language?.options.find(option => option.value === props.language?.value);
  const noticeCount = typeof props.noticeCount === "number" && Number.isFinite(props.noticeCount) ? Math.max(0, Math.floor(props.noticeCount)) : null;
  const navigate = (event: MouseEvent<HTMLAnchorElement>, item: ITradeNavigationItem) => {
    if (props.onNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
      const original = authorizedNavigation.find(value => value.id === item.id && value.href === item.href);
      if (!original) return;
      event.preventDefault(); close(); props.onNavigate(original);
    }
  };
  const navLink = (item: ITradeNavigationItem) => {
    const content = <><ShellIcon name={symbols[item.id] ?? "home"} /><span className={styles.navLabel}>{item.label}</span></>;
    const shared = { className: styles.navLink, title: item.label, "aria-label": item.label, "aria-current": item.id === activeId ? "page" as const : undefined };
    return item.href.startsWith("#") && !props.onNavigate
      ? <button key={item.id} type="button" {...shared} disabled title={`${item.label}：预览动作尚未接入`}>{content}</button>
      : <a key={item.id} {...shared} href={item.href} onClick={event => navigate(event, item)}>{content}</a>;
  };
  const popoverProps = (name: string) => ({ open: popover === name, onOpen: () => setPopover(name), onClose: close });
  return <div className={styles.shell} data-itrade-shell data-itrade-theme={props.theme} lang={props.locale ?? "zh"}>
    <aside className={styles.sidebar} aria-label={t("shell.mainNavigation")}>
      <Brand locale={props.locale} displayName={props.portalDisplayName} />
      <nav className={styles.navigation} aria-label={t("shell.businessNavigation")}>{shellNavigationGroups(navigation.filter(item => item.id !== "settings")).map(group => group.children.length
        ? <details className={styles.navGroup} key={group.item.id} open={group.item.id === activeId || group.children.some(item => item.id === activeId)}>
          <summary className={styles.navGroupTitle} title={group.item.label} aria-label={group.item.label}>
            <ShellIcon name={symbols[group.item.id] ?? "home"} /><span className={styles.navLabel}>{group.item.label}</span><span className={styles.groupChevron}><ShellIcon name="chevron-down" /></span>
          </summary><div className={styles.navGroupChildren}>{navLink(group.item)}{group.children.map(navLink)}</div>
        </details> : navLink(group.item))}</nav>
      {navigation.some(item => item.id === "settings") && <nav className={styles.sidebarFooter} aria-label={t("shell.settingsNavigation")}>{navigation.filter(item => item.id === "settings").map(navLink)}</nav>}
    </aside>
    <div className={styles.workspace}>
      <header className={styles.topbar}>
        <form className={styles.search} role="search" autoComplete="off" onSubmit={event => { event.preventDefault(); if (props.search?.onSubmit) props.search.onSubmit(props.search.value); }}>
          <ShellIcon name="search" />
          <input type="search" aria-label={t("shell.search")} placeholder={t("shell.searchPlaceholder")} value={props.search?.value ?? ""}
            disabled={!props.search?.onSubmit} title={t(props.search?.onSubmit ? "shell.searchHint" : "shell.searchUnavailable")} onChange={event => props.search?.onChange(event.target.value)} />
        </form>
        <div className={styles.toolbar}>
          <div className={styles.scopeAnchor}>
            <ShellPopover {...popoverProps("scope")} label={`${scopeLabel}：${scopeName}`} trigger={<><span className={styles.scopeName}>{scopeName}</span><span className={styles.scopeCompact}>{scopeLabel}</span><ShellIcon name="chevron-down" /></>}>
              <p className={styles.popoverTitle}>{scopeLabel}</p><p className={styles.company}>{scopeName}</p>
              <p className={styles.popoverTitle}>{t("shell.project")}：{portalBrandName(props.portalDisplayName) || portalBrandName(data.project.name) || t("shell.brandSubtitle")}</p><p className={styles.popoverTitle}>{scopeKind}：{data.currentScope.name || t("shell.noScope")}</p>
              {!enterprise && <p className={styles.popoverTitle}>{t("shell.noEnterprise")}</p>}
              {(props.theme === "lakehouse" || props.theme === "analysis" || props.theme === "dashboard") && props.scopeControl ? <div className={styles.scopePicker}>{props.scopeControl}</div>
                : <button disabled type="button" title={`${t("shell.dualData")} · ${t("shell.unavailable")}`}>{t("shell.dualData")} · {t("shell.unavailable")}</button>}
            </ShellPopover>
          </div>
          {props.onOpenLanguageSettings ? <button type="button" className={styles.control} aria-label={t("shell.switchLanguage")} onClick={props.onOpenLanguageSettings}><ShellIcon name="globe" /><span>{language?.mark ?? "简"}</span></button>
          : props.language?.onChange && language ? <ShellPopover {...popoverProps("language")} label={t("shell.switchLanguage")} trigger={<><ShellIcon name="globe" /><span>{language.mark}</span><ShellIcon name="chevron-down" /></>}>
            <p className={styles.popoverTitle}>{t("shell.uiLanguage")}</p>
            {props.language.options.map(option => <button type="button" key={option.value} aria-pressed={option.value === props.language?.value} onClick={() => { close(); props.language?.onChange?.(option.value); }}>{option.label}</button>)}
          </ShellPopover> : <button type="button" className={styles.control} disabled title={t("shell.languageUnavailable")} aria-label={t("shell.languageUnavailable")}><ShellIcon name="globe" /><span>简</span></button>}
          {!props.hiddenNavigationIds?.includes("inbox") && <button type="button" className={styles.bell} disabled={!props.onOpenNotices} title={t(props.onOpenNotices ? "shell.openNotifications" : "shell.notificationsUnavailable")}
            aria-label={`${t("shell.notifications")}${noticeCount === null ? "" : `，${t("shell.notificationCount", { count: noticeCount })}`}${props.onOpenNotices ? "" : `，${t("shell.unavailable")}`}`} onClick={props.onOpenNotices}><ShellIcon name="bell" />{noticeCount !== null && noticeCount > 0 && <span aria-hidden="true" className={styles.noticeCount}>{noticeCount > 99 ? "99+" : noticeCount}</span>}</button>}
          <ShellPopover {...popoverProps("profile")} label={`${t("shell.account")}：${data.identity.displayName}，${data.currentScope.role}`} className={styles.profile} trigger={<>
            <span className={styles.avatar} aria-hidden="true">{Array.from(data.identity.displayName)[0] || "?"}</span>
            <span className={styles.profileText}><strong>{data.identity.displayName}</strong><small>{data.currentScope.role}</small></span>
          </>}>
            <p className={styles.popoverTitle}>{data.identity.displayName} · {data.currentScope.role}</p>
            <p className={styles.popoverTitle}>{scopeLabel}：{scopeName}</p>
            {navigation.some(item => item.id === "settings" && item.href.split("?")[0] === "/ai-itrade/settings") && <BillingProfileEntry />}
            <button type="button" disabled title={`${t("shell.savedAnalysis")} · ${t("shell.unavailable")}`}>{t("shell.savedAnalysis")} · {t("shell.unavailable")}</button>
            {navigation.filter(item => item.id === "settings").map(item => item.href.startsWith("#") && !props.onNavigate
              ? <button key={item.id} type="button" disabled title={t("shell.previewUnavailable")}>{item.label} · {t("shell.unavailable")}</button>
              : <a key={item.id} href={item.href} onClick={event => navigate(event, item)}>{item.label}</a>)}
            <button type="button" disabled title={`${t("shell.dualData")} · ${t("shell.unavailable")}`}>{t("shell.dualData")} · {t("shell.unavailable")}</button>
            <button type="button" disabled={!props.onSignOut} title={t(props.onSignOut ? "shell.signOutHint" : "shell.signOutUnavailable")} onClick={() => { close(); props.onSignOut?.(); }}>{t("shell.signOut")}{!props.onSignOut && ` · ${t("shell.unavailable")}`}</button>
          </ShellPopover>
        </div>
      </header>
      <main className={[styles.main, props.fillViewport ? styles.fillMain : "", props.theme === "lakehouse" ? styles.lakehouseMain : props.theme === "analysis" ? styles.analysisMain : props.theme === "dashboard" ? styles.dashboardMain : ""].join(" ")}>
        {(props.theme === "lakehouse" || props.theme === "analysis" || props.theme === "dashboard") && props.scopeControl ? null : props.scopeControl ? <details className={styles.scopeSelector}>
          <summary>{scopeLabel} · {scopeName}<span>{t("shell.switchEnterprise")}</span></summary>
          <div>{props.scopeControl}</div>
        </details> : <div className={styles.currentScope}><span>{scopeLabel}</span><strong>{scopeName}</strong>{!enterprise && <small>{t("shell.noEnterprise")}</small>}</div>}
        <div className={styles.content}>{props.children}</div>
      </main>
    </div>
  </div>;
}

export type { ITradeShellViewProps, ITradeEnterpriseScope } from "./types";
