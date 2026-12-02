"use client";

// Targeted adaptation of AIJ Foundation admin-navigation.tsx / admin-shell.tsx.
// Source SHA and retained usage restrictions: ./SOURCE_NOTICE.md.
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { bindShellDrawer } from "./drawer";
import { groupAuthorizedMenus, prepareShellMenus, shellMenuTrail } from "./menu-tree";
import type { ITradeAdminFrameProps, ShellMenuNode } from "./types";
import styles from "./itrade-admin-frame.module.css";

function MenuIcon({ group = false, deep = false }: { group?: boolean; deep?: boolean }) {
  return <span className={group ? styles.itFolder : deep ? styles.itNode : styles.itPageIcon} aria-hidden="true" />;
}

type MenuItemProps = {
  node: ShellMenuNode;
  activeIds: ReadonlySet<string>;
  currentId: string | undefined;
  depth: number;
  onNavigate: () => void;
};

function MenuItem({ node, activeIds, currentId, depth, onNavigate }: MenuItemProps) {
  const childrenId = useId();
  const [expandedOverride, setExpandedOverride] = useState<boolean>();
  const hasChildren = node.children.length > 0;
  const active = activeIds.has(node.id);
  const expanded = expandedOverride ?? (depth === 0 || active);
  const chevron = <span className={styles.itChevron} aria-hidden="true" />;
  return <li className={depth === 0 ? styles.itRootItem : styles.itNestedItem}>
    <div className={styles.itRow} data-active={active || undefined}>
      {node.path && <Link className={styles.itLink} href={node.path} prefetch={false}
        aria-current={currentId === node.id ? "page" : undefined} onNavigate={onNavigate}>
        <MenuIcon deep={depth >= 2} /><span className={styles.itMenuTitle}>{node.title}</span>
      </Link>}
      {hasChildren && <button type="button" className={node.path ? styles.itDisclosure : styles.itGroup}
        aria-label={node.path ? `${expanded ? "折叠" : "展开"}${node.title}子菜单` : undefined}
        aria-controls={childrenId} aria-expanded={expanded} onClick={() => setExpandedOverride(!expanded)}>
        {!node.path && <><MenuIcon group /><span className={styles.itMenuTitle}>{node.title}</span></>}{chevron}
      </button>}
    </div>
    {hasChildren && <ul id={childrenId} className={styles.itChildren} hidden={!expanded} data-active={active || undefined}>
      {node.children.map(child => <MenuItem key={child.id} node={child} activeIds={activeIds} currentId={currentId}
        depth={depth + 1} onNavigate={onNavigate} />)}
    </ul>}
  </li>;
}

export function ITradeAdminFrame(props: ITradeAdminFrameProps) {
  const menus = useMemo(() => groupAuthorizedMenus(prepareShellMenus(props.menus)), [props.menus]);
  // Remount ephemeral navigation state when the host replaces its visible snapshot.
  return <FrameContent key={JSON.stringify([props.pathname, menus, props.identityLabel])} {...props} menus={menus} />;
}

function FrameContent({ menus: safeMenus, pathname, identityLabel, children, onLogout,
  logoutDisabled = false, logoutPending = false, footerNote, sectionTitle = "管理工作台" }: ITradeAdminFrameProps) {
  const trail = shellMenuTrail(safeMenus, pathname.startsWith('/admin/plugins/ai-itrade/') ? '/admin/plugins/ai-itrade' : pathname);
  const activeIds = new Set(trail.map(node => node.id));
  const currentId = trail[trail.length - 1]?.id;
  const navigationKey = JSON.stringify([pathname, safeMenus]);
  const [navOpen, setNavOpen] = useState(false);
  const sidebarId = useId(), mainId = useId();
  const sidebar = useRef<HTMLElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const closeNavigation = useCallback((restoreFocus: boolean) => {
    setNavOpen(false);
    // Focus after React removes inert from the workspace containing the toggle.
    if (restoreFocus) requestAnimationFrame(() => toggle.current?.focus());
  }, []);
  useEffect(() => {
    if (!navOpen || !sidebar.current) return;
    return bindShellDrawer({ sidebar: sidebar.current, close: closeNavigation });
  }, [navOpen, closeNavigation]);
  const navigate = () => closeNavigation(navOpen);
  return <div className={styles.itFrame}>
    <a className={styles.itSkip} href={`#${mainId}`}>跳到页面内容</a>
    <aside ref={sidebar} id={sidebarId} className={`${styles.itSidebar}${navOpen ? ` ${styles.itSidebarOpen}` : ""}`}
      role={navOpen ? "dialog" : undefined} aria-modal={navOpen || undefined} aria-label="后台导航" tabIndex={-1}>
      <div className={styles.itBrand}>
        <span className={styles.itLogomark} aria-hidden="true"><i /><i /><i /></span>
        <span className={styles.itBrandLabel}><strong>AI-iTrade</strong><small>国际数字贸易 · 管理中心</small></span>
        <button type="button" className={styles.itClose} aria-label="关闭管理导航" onClick={() => closeNavigation(true)}>×</button>
      </div>
      <nav className={styles.itNavigation} aria-label="管理导航">
        {safeMenus.length ? <ul className={styles.itTree} key={navigationKey}>
          {safeMenus.map(node => <MenuItem key={node.id} node={node} activeIds={activeIds} currentId={currentId} depth={0} onNavigate={navigate} />)}
        </ul> : <p className={styles.itEmpty}>暂无获准菜单</p>}
      </nav>
      {footerNote && <div className={styles.itFooter}>{footerNote}</div>}
    </aside>
    {navOpen && <button type="button" className={styles.itBackdrop} tabIndex={-1} aria-label="关闭管理导航遮罩" onClick={() => closeNavigation(true)} />}
    <div className={styles.itWorkspace} inert={navOpen}>
      <header className={styles.itTopbar}>
        <div className={styles.itTopbarTitle}>
          <button ref={toggle} type="button" className={styles.itToggle} aria-label="打开管理导航"
            aria-controls={sidebarId} aria-expanded={navOpen} aria-haspopup="dialog" onClick={() => setNavOpen(true)}>☰</button>
          <nav className={styles.itBreadcrumb} aria-label="面包屑" title={[sectionTitle, ...trail.map(node => node.title)].filter(Boolean).join(" / ")}>
            <ol className={styles.itCrumbs}>
              {sectionTitle && <li className={styles.itCrumb}>{sectionTitle}</li>}
              {trail.map((node, index) => <li className={styles.itCrumb} key={node.id}>
                {node.path && index < trail.length - 1
                  ? <Link className={styles.itCrumbLink} href={node.path} prefetch={false} onNavigate={navigate}>{node.title}</Link>
                  : <span className={index === trail.length - 1 ? styles.itCurrentCrumb : undefined}>{node.title}</span>}
              </li>)}
            </ol>
          </nav>
        </div>
        <div className={styles.itIdentity}>
          {identityLabel && <span className={styles.itIdentityLabel} title={identityLabel}>{identityLabel}</span>}
          <button type="button" className={styles.itLogout} disabled={logoutDisabled || logoutPending} aria-busy={logoutPending || undefined}
            onClick={() => { if (!logoutDisabled && !logoutPending) void onLogout(); }}>{logoutPending ? "正在退出…" : "退出登录"}</button>
        </div>
      </header>
      <main id={mainId} className={styles.itMain} tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
