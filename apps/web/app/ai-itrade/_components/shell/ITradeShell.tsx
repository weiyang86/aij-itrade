"use client";

import { useCallback, useState } from "react";
import type { MouseEvent } from "react";
import type { ITradeNavigationItem } from "@aij/contracts";
import { shellState } from "./model";
import { ShellIcon } from "./Icon";
import type { ShellIconName } from "./Icon";
import { ShellPopover } from "./Popover";
import { shellBrandMark } from "./assets";
import type { ITradeShellViewProps } from "./types";
import styles from "./shell.module.css";

const symbols: Record<string, ShellIconName> = { overview: "home", dashboard: "home", marketing: "marketing", campaigns: "marketing", inbox: "bell", trade: "trade", analysis: "analysis", communication: "chat", rag: "knowledge", lakehouse: "database", settings: "settings" };

export function ITradeShell(props: ITradeShellViewProps) {
  const state = shellState(props);
  if (state.kind !== "ready") return <div className={styles.shell}>
    <aside className={styles.sidebar} aria-label="主导航"><Brand /></aside>
    <main className={styles.main} aria-busy={state.kind === "loading"}>
      <div className={styles.status} role={state.kind === "error" || state.kind === "denied" ? "alert" : "status"}>
        <h1>{state.title}</h1>
        {props.error && <><p>{props.error.message}</p>{props.error.correlationId && <p>关联 ID：{props.error.correlationId}</p>}</>}
        {state.kind === "empty" && <p>请联系管理员确认当前账号的访问范围。</p>}
        {state.kind !== "loading" && <button type="button" className={styles.control} disabled={!props.onRetry} title={props.onRetry ? "重新验证访问范围" : "宿主尚未接入重试"} onClick={props.onRetry}>重新加载</button>}
      </div>
    </main>
  </div>;
  // A new account, scope, page or enterprise discards disclosure state immediately.
  return <ReadyShell key={JSON.stringify([state.data.identity.id, state.data.currentScope.kind, state.data.currentScope.id, props.activeHref, props.enterpriseScope?.id])} {...props} state={state} />;
}

function Brand() {
  return <div className={styles.brand} aria-label="AI-iTrade Brain 国际数字贸易智能平台">
    {/* Embedded original asset has no remote optimization/fetch requirement. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className={styles.brandMark} src={shellBrandMark} alt="" width={44} height={44} />
    <div><strong>AI-iTrade Brain</strong><small>国际数字贸易智能平台</small></div>
  </div>;
}

function ReadyShell(props: ITradeShellViewProps & { state: Extract<ReturnType<typeof shellState>, { kind: "ready" }> }) {
  const { data, navigation, activeId } = props.state;
  const [popover, setPopover] = useState<string | null>(null);
  const close = useCallback(() => setPopover(null), []);
  const enterprise = props.enterpriseScope?.id && props.enterpriseScope.name ? props.enterpriseScope : null;
  const scopeLabel = enterprise ? "当前企业" : "当前空间";
  const scopeName = enterprise?.name || data.currentScope.name || "未选择当前范围";
  const scopeKind = data.currentScope.kind === "project" ? "项目" : "工作空间";
  const language = props.language?.options.find(option => option.value === props.language?.value);
  const noticeCount = typeof props.noticeCount === "number" && Number.isFinite(props.noticeCount) ? Math.max(0, Math.floor(props.noticeCount)) : null;
  const navigate = (event: MouseEvent<HTMLAnchorElement>, item: ITradeNavigationItem) => {
    if (props.onNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
      event.preventDefault(); close(); props.onNavigate(item);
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
  return <div className={styles.shell}>
    <aside className={styles.sidebar} aria-label="主导航">
      <Brand />
      <nav className={styles.navigation} aria-label="业务导航">{navigation.filter(item => item.id !== "settings").map(navLink)}</nav>
      {navigation.some(item => item.id === "settings") && <nav className={styles.sidebarFooter} aria-label="系统设置">{navigation.filter(item => item.id === "settings").map(navLink)}</nav>}
    </aside>
    <div className={styles.workspace}>
      <header className={styles.topbar}>
        <form className={styles.search} role="search" autoComplete="off" onSubmit={event => { event.preventDefault(); if (props.search?.onSubmit) props.search.onSubmit(props.search.value); }}>
          <ShellIcon name="search" />
          <input type="search" aria-label="搜索企业、文档、客户或问题" placeholder="搜索企业、文档、客户或问题…" value={props.search?.value ?? ""}
            disabled={!props.search?.onSubmit} title={props.search?.onSubmit ? "输入关键词后按 Enter 搜索" : "全局搜索尚未接入"} onChange={event => props.search?.onChange(event.target.value)} />
        </form>
        <div className={styles.toolbar}>
          <div className={styles.scopeAnchor}>
            <ShellPopover {...popoverProps("scope")} label={`${scopeLabel}：${scopeName}`} trigger={<><span className={styles.scopeName}>{scopeName}</span><ShellIcon name="chevron-down" /></>}>
              <p className={styles.popoverTitle}>{scopeLabel}</p><p className={styles.company}>{scopeName}</p>
              <p className={styles.popoverTitle}>项目：{data.project.name}</p><p className={styles.popoverTitle}>{scopeKind}：{data.currentScope.name || "未选择当前范围"}</p>
              {!enterprise && <p className={styles.popoverTitle}>企业映射尚未配置</p>}
              <button disabled type="button" title="双端数据尚未接入">双端数据 · 尚未接入</button>
            </ShellPopover>
          </div>
          {props.language?.onChange && language ? <ShellPopover {...popoverProps("language")} label="切换界面语言" trigger={<><ShellIcon name="globe" /><span>{language.mark}</span><ShellIcon name="chevron-down" /></>}>
            <p className={styles.popoverTitle}>界面语言</p>
            {props.language.options.map(option => <button type="button" key={option.value} aria-pressed={option.value === props.language?.value} onClick={() => { close(); props.language?.onChange?.(option.value); }}>{option.label}</button>)}
          </ShellPopover> : <button type="button" className={styles.control} disabled title="界面语言切换尚未接入" aria-label="界面语言切换尚未接入"><ShellIcon name="globe" /><span>简</span></button>}
          <button type="button" className={styles.bell} disabled={!props.onOpenNotices} title={props.onOpenNotices ? "打开通知" : "通知尚未接入"}
            aria-label={`通知${noticeCount === null ? "" : `，${noticeCount} 条`}${props.onOpenNotices ? "" : "，尚未接入"}`} onClick={props.onOpenNotices}><ShellIcon name="bell" />{noticeCount !== null && noticeCount > 0 && <span aria-hidden="true" className={styles.noticeCount}>{noticeCount > 99 ? "99+" : noticeCount}</span>}</button>
          <ShellPopover {...popoverProps("profile")} label={`账号：${data.identity.displayName}，${data.currentScope.role}`} className={styles.profile} trigger={<>
            <span className={styles.avatar} aria-hidden="true">{Array.from(data.identity.displayName)[0] || "?"}</span>
            <span className={styles.profileText}><strong>{data.identity.displayName}</strong><small>{data.currentScope.role}</small></span>
          </>}>
            <p className={styles.popoverTitle}>{data.identity.displayName} · {data.currentScope.role}</p>
            <p className={styles.popoverTitle}>{scopeLabel}：{scopeName}</p>
            <button type="button" disabled title="已保存的分析尚未接入">已保存的分析 · 尚未接入</button>
            {navigation.filter(item => item.id === "settings").map(item => item.href.startsWith("#") && !props.onNavigate
              ? <button key={item.id} type="button" disabled title="系统设置预览动作尚未接入">{item.label} · 尚未接入</button>
              : <a key={item.id} href={item.href} onClick={event => navigate(event, item)}>{item.label}</a>)}
            <button type="button" disabled title="双端数据尚未接入">双端数据 · 尚未接入</button>
            <button type="button" disabled={!props.onSignOut} title={props.onSignOut ? "退出当前账号" : "退出登录尚未接入"} onClick={() => { close(); props.onSignOut?.(); }}>切换账号 / 退出登录{!props.onSignOut && " · 尚未接入"}</button>
          </ShellPopover>
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.currentScope}><span>{scopeLabel}</span><strong>{scopeName}</strong>{!enterprise && <small>企业映射尚未配置</small>}{props.scopeControl}</div>
        <div className={styles.content}>{props.children}</div>
      </main>
    </div>
  </div>;
}

export type { ITradeShellViewProps, ITradeEnterpriseScope } from "./types";
