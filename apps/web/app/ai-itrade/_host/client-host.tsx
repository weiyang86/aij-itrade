"use client";
import { businessText } from "../_components/business-locale/text";
import type { MessageValues } from "../_components/business-locale/text";
import { hostMessages } from "./messages";

import type { ITradeEnterpriseContext, ITradeEnterpriseDirectory, ITradeHostError, ITradeLoadState } from "@aij/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "../../components/client-api.mjs";
import { hostError, loadEnterpriseContext, loadEnterpriseDirectory } from "./adapters";
import { ITradeShell } from "../_components/shell/ITradeShell";
import { SyntheticShellPreview } from "../_components/shell/preview-fixture";
import { WorkbenchGallery } from "./workbench-gallery";
import { EnterpriseSelector, EnterpriseWorkspace } from "../_components/enterprise-workspace";
import styles from "./client-host.module.css";
import { usePortalSession } from "./portal-session";
import { hiddenPortalNavigationIds } from "./portal-display";
import { preferenceLanguageOptions } from "../_components/personal-preferences/dictionary";
import type { PreferenceIdentity } from "../_components/personal-preferences/types";
import { searchText, searchUrl } from "../_components/business-search/model";

type View = { directory: ITradeLoadState<ITradeEnterpriseDirectory>; context: ITradeLoadState<ITradeEnterpriseContext>; selectedEnterpriseId: string | null };
const pending = { loading: true, data: null, error: null } as const;
const empty = { loading: false, data: null, error: null } as const;
const denied: ITradeHostError = { code: "ACCESS_DENIED", message: "当前企业的授权已失效，请重新验证或联系管理员。", correlationId: null };

export function ITradeClientHost({ preview = false, allowPreview = false }: { preview?: boolean; allowPreview?: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ directory: pending, context: pending, selectedEnterpriseId: null });
  const [portalIdentity, setPortalIdentity] = useState<PreferenceIdentity | null>(null);
  const portal = usePortalSession(portalIdentity);
  const t = (text: string, values?: MessageValues) => businessText(portal.locale, hostMessages, text, values);
  const [previewIdentity, setPreviewIdentity] = useState<string | null>(null);
  const [search, setSearch] = useState({ key: "", value: "" });
  const generation = useRef({ value: 0 });
  const signingOut = useRef(false);
  const last = useRef<{ identity: string; project: string; selected: string | null } | null>(null);
  const load = useCallback(async (requested?: string, preserve = false) => {
    const version = ++generation.current.value, previous = last.current;
    // Clear both snapshots together before any request, including focus revalidation.
    setView({ directory: pending, context: pending, selectedEnterpriseId: requested ?? null });
    try {
      const me = await clientApi<{ id: string }>("/client/auth/me");
      const directory = await loadEnterpriseDirectory();
      if (version !== generation.current.value) return;
      if (directory.identity.id !== me.id) throw new Error("Identity changed during revalidation");
      const sameIdentity = previous?.identity === directory.identity.id && previous.project === directory.project.id;
      if (!sameIdentity) { setPreviewIdentity(null); setPortalIdentity(null); }
      const selected = preserve && sameIdentity ? previous.selected : requested ?? directory.homeEnterpriseId;
      const allowed = directory.enterprises.some(row => row.id === selected && row.rights.view);
      const directoryState = { loading: false, data: directory, error: null };
      last.current = { identity: directory.identity.id, project: directory.project.id, selected };
      if (!selected || !allowed) {
        setPreviewIdentity(null);
        setView({ directory: directoryState, context: selected ? { loading: false, data: null, error: denied } : empty, selectedEnterpriseId: selected });
        return;
      }
      setView({ directory: directoryState, context: pending, selectedEnterpriseId: selected });
      try {
        const context = await loadEnterpriseContext(selected);
        if (version !== generation.current.value) return;
        if (context.host.identity.id !== directory.identity.id || context.host.project.id !== directory.project.id || context.enterprise.id !== selected) throw new Error("Enterprise snapshot changed");
        setPortalIdentity(context.host.sessionKey ? { projectId: context.host.project.id, memberId: context.host.identity.id, sessionKey: context.host.sessionKey } : null);
        setPreviewIdentity(`${directory.project.id}:${directory.identity.id}`);
        setView({ directory: directoryState, context: { loading: false, data: context, error: null }, selectedEnterpriseId: selected });
      } catch (error) {
        if (version === generation.current.value) { setPreviewIdentity(null); setView({ directory: directoryState, context: { loading: false, data: null, error: hostError(error) }, selectedEnterpriseId: selected }); }
      }
    } catch (error) {
      if (version === generation.current.value) {
        setPortalIdentity(null);
        setPreviewIdentity(null);
        last.current = null;
        const failure = { loading: false, data: null, error: hostError(error) };
        setView({ directory: failure, context: failure, selectedEnterpriseId: null });
      }
    }
  }, []);
  useEffect(() => {
    const control = generation.current;
    const initial = setTimeout(() => void load(), 0);
    const focused = () => { if (!signingOut.current) void load(undefined, true); };
    window.addEventListener("focus", focused);
    return () => { clearTimeout(initial); control.value++; window.removeEventListener("focus", focused); };
  }, [load]);
  async function signOut() {
    portal.clear();
    setPortalIdentity(null);
    const version = ++generation.current.value;
    signingOut.current = true; last.current = null;
    setPreviewIdentity(null);
    setView({ directory: pending, context: pending, selectedEnterpriseId: null });
    let error: ITradeHostError = { code: "SESSION_REQUIRED", message: "已退出，请重新登录。", correlationId: null };
    try { await clientApi("/client/auth/logout", { method: "POST" }); } catch (failure) { error = hostError(failure); }
    signingOut.current = false;
    if (version !== generation.current.value) return;
    const failure = { loading: false, data: null, error };
    setView({ directory: failure, context: failure, selectedEnterpriseId: null });
  }
  const onRetry = () => void load();
  const enterpriseProps = { ...view, onSelect: (id: string) => void load(id), onRetry };
  const host = { loading: view.context.loading, data: view.context.data?.host ?? null, error: view.context.error };
  const searchKey = JSON.stringify([host.data?.sessionKey, view.context.data?.enterprise.id]);
  // Keep synthetic draft components mounted while a focus-triggered real session
  // check is pending (for example after a native file picker). Rejection still
  // removes the preview, and a changed trusted identity/project remounts it.
  if (preview && (host.data || (host.loading && previewIdentity))) return <div className={styles.host}><SyntheticShellPreview key={previewIdentity ?? "initial"}><WorkbenchGallery /></SyntheticShellPreview><Link className={styles.previewReturn} href="/ai-itrade">{t("返回真实工作台")}</Link></div>;
  return <div className={styles.host}>
    <ITradeShell {...host} activeHref="/ai-itrade" onRetry={onRetry} onSignOut={() => void signOut()}
      search={!host.loading && view.context.data && host.data?.navigationItems.some(item => item.href === "/ai-itrade/search")
        ? { value: search.key === searchKey ? search.value : "", onChange: value => setSearch({ key: searchKey, value }),
          onSubmit: value => { const q = searchText(value); router.push(searchUrl({ enterpriseId: view.context.data!.enterprise.id, ...(q ? { q } : {}) })); } } : undefined}
      locale={portal.locale} portalDisplayName={portal.session?.context.portal.settings.projectDisplayName}
      hiddenNavigationIds={hiddenPortalNavigationIds(portal.session?.context.portal.settings)}
      language={portal.session ? { value: portal.locale, options: preferenceLanguageOptions } : undefined}
      onOpenLanguageSettings={portal.session && !portal.blocked ? () => router.push("/ai-itrade/settings") : undefined}
      enterpriseScope={view.context.data?.enterprise} scopeControl={<EnterpriseSelector {...enterpriseProps} />}>
      {allowPreview && <div className={styles.previewNav}><span>{t("真实会话与授权 · 纯合成测试企业/记录 · 经营指标未接入")}</span><Link href="/ai-itrade/preview">{t("查看原型测试预览")}</Link></div>}
      <EnterpriseWorkspace {...enterpriseProps} />
    </ITradeShell>
    {!host.loading && !host.data && <Link className={styles.loginLink} href="/ai-itrade/login">{t("使用 AIJ 账号登录")}</Link>}
    {!host.loading && !host.data && view.directory.data && <Link className={styles.loginLink} href="/ai-itrade/settings">{t("个人设置（无需选择企业）")}</Link>}
  </div>;
}
