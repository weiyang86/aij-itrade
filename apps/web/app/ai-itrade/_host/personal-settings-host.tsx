"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ITradeEnterpriseContext } from "@aij/contracts";
import { clientApi } from "../../components/client-api.mjs";
import { PersonalPreferencesPanel } from "../_components/personal-preferences/panel";
import { portalText, preferenceLanguageOptions } from "../_components/personal-preferences/dictionary";
import { MemberBillingPanel } from "../_components/member-billing/panel";
import { messages as billingMessages } from "../_components/member-billing/messages";
import billingStyles from "../_components/member-billing/billing.module.css";
import { BusinessLocaleProvider, useBusinessText } from "../_components/business-locale/context";
import { ITradeShell } from "../_components/shell/ITradeShell";
import { loadEnterpriseContext, loadEnterpriseDirectory } from "./adapters";
import { usePortalSession } from "./portal-session";
import { hiddenPortalNavigationIds } from "./portal-display";
type Session = NonNullable<ReturnType<typeof usePortalSession>["session"]>;

/** Independent self access. Same-identity focus checks hide, but never remount, the dirty form. */
export function PersonalSettingsHost({ initialTab }: { initialTab?: "billing" }) {
  const portal = usePortalSession(), s = portal.session, router = useRouter();
  const [logoutFailed, setLogoutFailed] = useState(false);
  const t = (name: Parameters<typeof portalText>[1]) => portalText(portal.locale, name);
  async function signOut() {
    portal.clear(); setLogoutFailed(false);
    try { await clientApi("/client/auth/logout", { method: "POST" }); router.replace("/ai-itrade/login"); }
    catch { setLogoutFailed(true); await portal.reload(); }
  }
  return <div aria-busy={portal.checking}>
    {portal.checking && <p role="status">{t("preferences.loading")}</p>}
    {(portal.error || logoutFailed) && <div role="alert" style={{ padding: 20 }}><p>{t(portal.error || "preferences.failed")}</p><button onClick={() => void portal.reload()}>{t("preferences.retry")}</button><p><Link href="/ai-itrade/login">{t("status.signIn")}</Link></p></div>}
    <div inert={portal.blocked} style={portal.blocked && s ? { visibility: "hidden" } : undefined}>
      {s && <BoundSettings key={JSON.stringify(s.identity)} session={s} initialTab={initialTab} locale={portal.locale} applied={portal.applied} signOut={() => void signOut()} />}
    </div>
  </div>;
}
function BoundSettings({ session: s, locale, applied, signOut, initialTab }: { session: Session; initialTab?: "billing"; locale: Session["preferences"]["uiLocale"]; applied: ReturnType<typeof usePortalSession>["applied"]; signOut: () => void }) {
  const [layout, setLayout] = useState<{ context: ITradeEnterpriseContext | null } | null>(null);
  const { projectId, memberId, sessionKey } = s.identity;
  useEffect(() => {
    let active = true, decided = false;
    const choose = (context: ITradeEnterpriseContext | null) => { if (active && !decided) { decided = true; setLayout({ context }); } };
    // Fix layout BEFORE mounting the form. A late optional shell cannot discard
    // a same-identity draft. No business enterprise is required for self access.
    const fallback = setTimeout(() => choose(null), 1500);
    void (async () => {
      try {
        const directory = await loadEnterpriseDirectory();
        if (directory.project.id !== projectId || directory.identity.id !== memberId || !directory.homeEnterpriseId) throw new Error();
        const value = await loadEnterpriseContext(directory.homeEnterpriseId);
        choose(value.host.identity.id === memberId && value.host.project.id === projectId && value.host.navigationItems.some(item => item.href === "/ai-itrade/settings") ? value : null);
      } catch { choose(null); }
      finally { clearTimeout(fallback); }
    })();
    return () => { active = false; clearTimeout(fallback); };
  }, [projectId, memberId, sessionKey]);
  const t = (name: Parameters<typeof portalText>[1]) => portalText(locale, name);
  if (!layout) return <p role="status">{t("preferences.loading")}</p>;
  const form = <SettingsTabs session={s} locale={locale} onApplied={applied} initialTab={initialTab} />;
  if (layout.context) return <ITradeShell loading={false} data={layout.context.host} error={null} activeHref="/ai-itrade/settings" enterpriseScope={layout.context.enterprise}
    locale={locale} portalDisplayName={s.context.portal.settings.projectDisplayName} hiddenNavigationIds={hiddenPortalNavigationIds(s.context.portal.settings)} onSignOut={signOut}
    language={{ value: locale, options: preferenceLanguageOptions }} onOpenLanguageSettings={() => {
      document.querySelector<HTMLButtonElement>("[data-preferences-tab]")?.click();
      requestAnimationFrame(() => document.querySelector<HTMLElement>("section[lang] select")?.focus());
    }}>{form}</ITradeShell>;
  // Reuse the independent personal-file host scaffold, without an invented scope.
  return <main className="client-workspace-frame" style={{ minHeight: "100vh", padding: "clamp(16px, 3vw, 40px)" }}>
    <nav style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 20 }}><Link href="/ai-itrade">AI-iTrade</Link><Link href="/client/files">{t("nav.personal-files")}</Link><button onClick={signOut}>{t("shell.signOut")}</button></nav>
    <BusinessLocaleProvider locale={locale}>{form}</BusinessLocaleProvider>
  </main>;
}

function SettingsTabs({ session, locale, onApplied, initialTab }: { session: Session; locale: Session["preferences"]["uiLocale"];
  onApplied: ReturnType<typeof usePortalSession>["applied"]; initialTab?: "billing" }) {
  const t = useBusinessText(billingMessages);
  const [tab, select] = useState<"preferences" | "billing">(initialTab ?? "preferences");
  return <div className={billingStyles.settings}>
    <nav className={billingStyles.settingsNav}>
      <button type="button" data-preferences-tab aria-pressed={tab === "preferences"} onClick={() => select("preferences")}>{t("个人偏好")}</button>
      <button type="button" aria-pressed={tab === "billing"} onClick={() => select("billing")}>{t("积分余额")}</button>
    </nav>
    <div hidden={tab !== "preferences"}><PersonalPreferencesPanel api={session.api} identity={session.identity} locale={locale} onApplied={onApplied} /></div>
    {tab === "billing" && <MemberBillingPanel />}
  </div>;
}
