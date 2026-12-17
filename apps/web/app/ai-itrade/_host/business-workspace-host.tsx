"use client";
import { businessText } from "../_components/business-locale/text";
import type { MessageValues } from "../_components/business-locale/text";
import { hostMessages, moduleIntroductions } from "./messages";
import { BusinessSearchPanel, createBusinessSearchApi, searchText, searchUrl, type SearchQuery } from "../_components/business-search";
import { TradePdfEvidencePanel, createTradePdfEvidenceApi } from "../_components/trade-pdf-evidence";
import { TradePdfImportPanel, createTradePdfImportApi } from "../_components/trade-pdf-import";
import { PdfKnowledgePanel, createPdfKnowledgeApi } from "../_components/pdf-knowledge";
import { IndustryCatalogPanel, createIndustryCatalogApi } from "../_components/industry-catalog";
import { CatalogCorrectionsPanel, createCatalogCorrectionsApi } from "../_components/catalog-corrections";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ITradeEnterpriseContext, ITradeEnterpriseDirectory, ITradeHostError } from "@aij/contracts";
import { clientApi } from "../../components/client-api.mjs";
import { hostError, loadEnterpriseContext, loadEnterpriseDirectory } from "./adapters";
import { ITradeShell } from "../_components/shell/ITradeShell";
import { EnterpriseSelector } from "../_components/enterprise-workspace";
import { MarketingCustomerWorkspace } from "./marketing-customer-workspace";
import { createMarketingPlanApi } from "../_components/marketing-plan";
import { createMarketingTasksApi, downloadMarketingTaskSnapshot } from "../_components/marketing-workbench/marketing-tasks-api";
import { createMarketingGenerationApi, deliverMarketingResultExport, type MarketingResultExport } from "../_components/marketing-workbench/marketing-generation-api";
import type { MarketingOutputRepresentation } from "../_components/marketing-output";
import { createLakehouseGovernanceApi } from "./lakehouse-governance-api";
import type { GovernanceExport } from "../_components/lakehouse-cockpit/types";
import { SideEffectFence } from "./side-effect-fence";
import { createAnalysisDecisionsApi } from "./analysis-decisions-api";
import type { DecisionWord } from "../_components/analysis-reports/types";
import { TradeDocumentsPanel } from "../_components/trade-workbench/trade-documents-panel";
import { createTradeDocumentsApi, uploadBusinessFile, downloadTradeFile } from "./trade-documents-api";
import { createTradeReportsApi } from "./trade-reports-api";
import { createTradeRecognitionApi } from "../_components/trade-workbench/recognition-api";
import { createTradeAnalysisApi } from "../_components/trade-workbench/trade-analysis/api";
import { BusinessOverviewV2, createBusinessOverviewApiV2 } from "../_components/business-overview-extension";
import { createOperatingSummaryApi } from "../_components/operating-cockpit";
import { createMarketingCollaborationApi } from "../_components/marketing-collaboration";
import { MarketingCollaborationHost } from "./marketing-collaboration-host";
import { TradeCollaborationHost } from "./trade-collaboration-host";
import { createTradeCollaborationApi } from "../_components/trade-collaboration";
import { SharedKnowledgeQuestionsPanel, createSharedKnowledgeQuestionsApi, type SharedKnowledgeExport } from "../_components/shared-knowledge-questions";
import { BusinessQuestionsPanel, createBusinessQuestionsApi } from "../_components/business-questions";
import type { QuestionExport } from "../_components/business-questions/types";
import { ClientInbox, type InboxApi } from "../../components/client-inbox";
import { MarketingPublicationStage } from "./b8-client-modules/marketing-publication-stage";
import { createCampaignApi } from "../_components/campaign-workbench/campaign-api";
import { createCampaignPublicationApi } from "../_components/campaign-publication";
import { createLeadApi, type LeadExport } from "../_components/leads";
import { createCommunicationSettingsApi } from "../_components/communication-center/api";
import { createChannelConnectionsApi } from "../_components/channel-connections/api";
import { EnterpriseKnowledgePanel, createEnterpriseKnowledgeApi } from "../_components/enterprise-knowledge";
import { createSystemKnowledgeApi } from "../_components/system-knowledge";
import { createWebsiteBuilderApi } from "../_components/website-builder/api";
import { WebsiteBuilderPanel } from "../_components/website-builder/panel";
import { ApplicationCenter } from "../_components/app-center/panel";
import { KnowledgeIndexPanel, createKnowledgeIndexApi } from "../_components/knowledge-index";
import { RetainedTabs } from "../_components/knowledge-portal/retained-tabs";
import { IndexedKnowledgeQuestionsPanel, createIndexedKnowledgeQuestionsApi } from "../_components/indexed-knowledge-questions";
import { createMarketingPlanGenerationApi } from "../_components/marketing-plan-generation";
import { TradeNewsPanel, createTradeNewsApi, type TradeNewsExport } from "../_components/trade-news";
import { TradeNewsFeedPanel, createNewsFeedApi } from "../_components/trade-news-feed/panel";
import { KnowledgeSharingPanel, createKnowledgeSharingApi } from "../_components/knowledge-sharing";
import { BusinessReviewCenter, createBusinessReviewApi } from "../_components/business-review-center";
import type { TradeFileDownload } from "../_components/trade-workbench/documents-types";
import styles from "./client-host.module.css";
import { usePortalSession } from "./portal-session";
import { hiddenPortalNavigationIds } from "./portal-display";
import { portalText, preferenceLanguageOptions } from "../_components/personal-preferences/dictionary";
import { portalNavigationUrl } from "./portal-navigation";
import { PortalWorkspaceContent, type PortalWorkspaceModule } from "./portal-workspace-content";

const marketingApi = createMarketingTasksApi(clientApi);
type Snapshot = { directory: ITradeEnterpriseDirectory; context: ITradeEnterpriseContext };

type BusinessWorkspaceHostProps = {
  module?: PortalWorkspaceModule | "app-center" | "website-builder" | "search" | "trade-pdf" | "reviews" | "industry-catalog" | "pdf-knowledge" | "marketing" | "trade" | "inbox" | "campaigns" | "overview" | "questions" | "knowledge" | "collaboration" | "trade-news" | "knowledge-sharing" | "shared-knowledge-questions" | "trade-collaboration";
  initialRecordId?: string; initialCampaignId?: string; initialPublicationId?: string; initialLeadId?: string; initialEnterpriseId?: string;
  initialSearchQuery?: Partial<SearchQuery>;
  initialCorrectionRowId?: string;
  knowledgeQuestionsEnabled?: boolean;
  industryCatalogEnabled?: boolean;
  catalogCorrectionsEnabled?: boolean;
};

/** A changed URL enterprise selector starts a fresh original authorization lifecycle. */
export function BusinessWorkspaceHost(props: BusinessWorkspaceHostProps) {
  return <ScopedBusinessWorkspaceHost key={JSON.stringify([props.module ?? "marketing", props.initialEnterpriseId ?? null])} {...props} />;
}

/** Reuses the real AIJ session and enterprise read paths. Cached UI is inert during revalidation. */
function ScopedBusinessWorkspaceHost({ module = "marketing", initialRecordId, initialCampaignId, initialPublicationId, initialLeadId, initialEnterpriseId, initialCorrectionRowId, initialSearchQuery, knowledgeQuestionsEnabled = false, industryCatalogEnabled = false, catalogCorrectionsEnabled = false }: BusinessWorkspaceHostProps) {
  const router = useRouter();
  const activeHref = module === "website-builder" ? "/ai-itrade/website-builder" : module === "dashboard" ? "/ai-itrade" : module === "analysis" ? "/ai-itrade/analysis" : module === "rag" ? "/ai-itrade/rag" : module === "lakehouse" ? "/ai-itrade/lakehouse" : module === "communication" ? "/ai-itrade/communication" : module === "search" ? "/ai-itrade/search" : module === "trade-pdf" ? "/ai-itrade/trade-pdf" : module === "reviews" ? "/ai-itrade/reviews" : module === "industry-catalog" ? "/ai-itrade/industry-catalog" : module === "pdf-knowledge" ? "/ai-itrade/pdf-knowledge" : module === "shared-knowledge-questions" ? "/ai-itrade/shared-knowledge-questions" : module === "trade-collaboration" ? "/ai-itrade/trade-collaboration" : module === "knowledge-sharing" ? "/ai-itrade/knowledge-sharing" : module === "trade-news" ? "/ai-itrade/trade-news" : module === "collaboration" ? "/ai-itrade/marketing-collaboration" : module === "marketing" ? "/ai-itrade/marketing" : module === "trade" ? "/ai-itrade/trade-documents"
    : module === "campaigns" ? "/ai-itrade/campaigns" : module === "overview" ? "/ai-itrade/business-overview" : module === "questions" ? "/ai-itrade/business-questions" : module === "knowledge" ? "/ai-itrade/enterprise-knowledge" : module === "app-center" ? "/ai-itrade/app-center" : "/ai-itrade/notifications";
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [headerSearch, setHeaderSearch] = useState({ key: "", value: "" });
  const [knowledgeView, setKnowledgeView] = useState<"library" | "index" | "questions">("library");
  useEffect(() => {
    if (module !== "knowledge") return;
    const select = () => setKnowledgeView(window.location.hash === "#knowledge-index" ? "index"
      : window.location.hash === "#indexed-knowledge-questions" ? "questions" : "library");
    select(); window.addEventListener("hashchange", select);
    return () => window.removeEventListener("hashchange", select);
  }, [module]);
  const portal = usePortalSession(snapshot ? { projectId: snapshot.context.host.project.id, memberId: snapshot.context.host.identity.id, sessionKey: snapshot.context.host.sessionKey! } : null);
  const t = (text: string, values?: MessageValues) => businessText(portal.locale, hostMessages, text, values);
  const [checking, setChecking] = useState(true), [error, setError] = useState<ITradeHostError | null>(null);
  const sequence = useRef({ value: 0 }), previous = useRef<Snapshot | null>(null);
  const signingOut = useRef(false);
  const [fence] = useState(() => new SideEffectFence());
  const [accessEvents] = useState(() => new EventTarget());
  const accessDenied = useCallback(() => accessEvents.dispatchEvent(new Event("revalidate")), [accessEvents]);
  const websiteBuilderApi = useMemo(() => createWebsiteBuilderApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const businessSearchApi = useMemo(() => createBusinessSearchApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const pdfEvidenceApi = useMemo(() => createTradePdfEvidenceApi(clientApi, fence, downloadTradeFile, accessDenied), [fence, accessDenied]);
  const marketingGenerationApi = useMemo(() => createMarketingGenerationApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const marketingPlanApi = useMemo(() => createMarketingPlanApi(clientApi, fence,
    value => downloadTradeFile({ blob: new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" }),
      originalName: `marketing-plan-${value.plan.planId}-r${value.version.revision}.json` }), accessDenied), [fence, accessDenied]);
  const exportMarketingResult = useCallback((value: MarketingResultExport) => deliverMarketingResultExport(fence, value), [fence]);
  const exportMarketingOutput = useCallback((value: MarketingResultExport, representation: MarketingOutputRepresentation) =>
    deliverMarketingResultExport(fence, value, representation), [fence]);
  const tradeApi = useMemo(() => createTradeDocumentsApi(fence, accessDenied), [fence, accessDenied]);
  const tradeReportsApi = useMemo(() => createTradeReportsApi(fence, accessDenied), [fence, accessDenied]);
  const tradeRecognitionApi = useMemo(() => createTradeRecognitionApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const tradeAnalysisApi = useMemo(() => createTradeAnalysisApi(clientApi, fence, accessDenied, tradeReportsApi), [fence, accessDenied, tradeReportsApi]);
  const overviewApi = useMemo(() => createBusinessOverviewApiV2(clientApi, fence, accessDenied), [fence, accessDenied]);
  const summaryApi = useMemo(() => createOperatingSummaryApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const decisionsApi = useMemo(() => createAnalysisDecisionsApi(fence, accessDenied), [fence, accessDenied]);
  const downloadDecision = useCallback((file: DecisionWord) => fence.deliver(file, downloadTradeFile), [fence]);
  const collaborationApi = useMemo(() => createMarketingCollaborationApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const tradeCollaborationApi = useMemo(() => createTradeCollaborationApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const tradePdfApi = useMemo(() => createTradePdfImportApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const pdfApi = useMemo(() => createPdfKnowledgeApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const governanceApi = useMemo(() => createLakehouseGovernanceApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const exportGovernance = useCallback((value: GovernanceExport) => fence.deliver(value, snapshot => {
    const url = URL.createObjectURL(new Blob([snapshot.csv], { type: snapshot.contentType }));
    const anchor = document.createElement("a");
    try { anchor.href = url; anchor.download = snapshot.filename; anchor.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  }), [fence]);
  const catalogApi = useMemo(() => createIndustryCatalogApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const correctionsApi = useMemo(() => createCatalogCorrectionsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const sharedQuestionsApi = useMemo(() => createSharedKnowledgeQuestionsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const exportSharedQuestion = useCallback((value: SharedKnowledgeExport) => fence.deliver(value, data => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    try { anchor.href = url; anchor.download = "shared-knowledge-question.json"; anchor.click(); } finally { URL.revokeObjectURL(url); }
  }), [fence]);
  const questionsApi = useMemo(() => createBusinessQuestionsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const exportQuestion = useCallback((value: QuestionExport) => fence.deliver(value, snapshot => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "business-question.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }), [fence]);
  const campaignApi = useMemo(() => createCampaignApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const publicationApi = useMemo(() => createCampaignPublicationApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const leadsApi = useMemo(() => createLeadApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const communicationSettingsApi = useMemo(() => createCommunicationSettingsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const channelConnectionsApi = useMemo(() => createChannelConnectionsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const sharingApi = useMemo(() => createKnowledgeSharingApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const reviewsApi = useMemo(() => createBusinessReviewApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const tradeNewsApi = useMemo(() => createTradeNewsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const exportTradeNews = useCallback((value: TradeNewsExport) => fence.deliver(value, data => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    try { anchor.href = url; anchor.download = "trade-news.json"; anchor.click(); } finally { URL.revokeObjectURL(url); }
  }), [fence]);
  const knowledgeApi = useMemo(() => createEnterpriseKnowledgeApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const unifiedKnowledgeApi = useMemo(() => createEnterpriseKnowledgeApi(clientApi, fence, accessDenied, true), [fence, accessDenied]);
  const systemKnowledgeApi = useMemo(() => createSystemKnowledgeApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const newsFeedApi = useMemo(() => createNewsFeedApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const knowledgeIndexApi = useMemo(() => createKnowledgeIndexApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const indexedQuestionsApi = useMemo(() => createIndexedKnowledgeQuestionsApi(clientApi, fence, accessDenied), [fence, accessDenied]);
  const planGenerationApi = useMemo(() => createMarketingPlanGenerationApi(clientApi, fence, undefined, accessDenied), [fence, accessDenied]);
  const exportLeads = useCallback((value: LeadExport) => fence.deliver(value, snapshot => {
    const url = URL.createObjectURL(new Blob([snapshot.csv], { type: snapshot.contentType }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = snapshot.filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }), [fence]);
  const inboxApi: InboxApi = useCallback(async <T,>(path: string, options?: RequestInit): Promise<T> => {
    const version = fence.begin();
    try { return fence.issue({ value: await clientApi<T>(path, options) }, version).value; }
    catch (failure) {
      fence.issue({}, version);
      if (failure && typeof failure === "object" && "status" in failure && [401, 403].includes(Number(failure.status))) {
        fence.invalidate(); accessDenied();
      }
      throw failure;
    }
  }, [fence, accessDenied]);
  const downloadTrade = useCallback((value: TradeFileDownload) => fence.deliver(value, downloadTradeFile), [fence]);
  const uploadTrade = useCallback(async (file: File, progress?: (event: { loaded: number; total: number | null }) => void, signal?: AbortSignal) => {
    const ticket = fence.begin();
    try { return fence.issue(await uploadBusinessFile(file, progress, signal), ticket); }
    catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) accessDenied();
      throw error;
    }
  }, [accessDenied, fence]);
  const uploadPdf = useCallback(async (file: File, progress?: (event: { loaded: number; total: number | null }) => void, signal?: AbortSignal) => {
    const version = fence.begin();
    try { return fence.issue(await uploadBusinessFile(file, progress, signal), version); }
    catch (failure) {
      fence.issue({}, version);
      if (failure && typeof failure === "object" && "status" in failure && [401,403].includes(Number(failure.status))) { fence.invalidate(); accessDenied(); }
      throw failure;
    }
  }, [fence, accessDenied]);
  const scopedMarketingApi = useMemo(() => ({ ...marketingApi, exportSnapshot: async (...args: Parameters<typeof marketingApi.exportSnapshot>) => {
    const generation = fence.begin(); return fence.issue(await marketingApi.exportSnapshot(...args), generation);
  } }), [fence]);
  const campaignTasksApi = useMemo(() => {
    async function read<T extends object>(operation: () => Promise<T>): Promise<T> {
      const version = fence.begin();
      try { return fence.issue(await operation(), version); }
      catch (failure) {
        fence.issue({}, version);
        if (failure && typeof failure === "object" && "status" in failure && [401, 403].includes(Number(failure.status))) { fence.invalidate(); accessDenied(); }
        throw failure;
      }
    }
    return { ...marketingApi, list: (...args: Parameters<typeof marketingApi.list>) => read(() => marketingApi.list(...args)),
      detail: (...args: Parameters<typeof marketingApi.detail>) => read(() => marketingApi.detail(...args)) };
  }, [fence, accessDenied]);
  const exportMarketing = useCallback((value: Parameters<typeof downloadMarketingTaskSnapshot>[0]) => fence.deliver(value, downloadMarketingTaskSnapshot), [fence]);
  const load = useCallback(async (requested?: string) => {
    fence.invalidate();
    const version = ++sequence.current.value;
    setChecking(true); setError(null);
    try {
      const me = await clientApi<{ id: string }>("/client/auth/me");
      const directory = await loadEnterpriseDirectory();
      if (version !== sequence.current.value) return;
      if (directory.identity.id !== me.id) throw new Error("Identity changed during revalidation");
      const old = previous.current;
      const sameIdentity = old?.directory.identity.id === directory.identity.id && old.directory.project.id === directory.project.id;
      if (!sameIdentity) setSnapshot(null);
      const selected = requested ?? (sameIdentity ? old.context.enterprise.id : initialEnterpriseId ?? directory.homeEnterpriseId);
      if (!selected || !directory.enterprises.some(row => row.id === selected && row.rights.view)) throw Object.assign(new Error("Enterprise access denied"), { status: 403 });
      const context = await loadEnterpriseContext(selected);
      if (version !== sequence.current.value) return;
      if (context.host.identity.id !== me.id || context.host.project.id !== directory.project.id || context.enterprise.id !== selected ||
        !context.host.sessionKey || !context.host.navigationItems.some(item => item.href === activeHref)) throw Object.assign(new Error("Business access denied"), { status: 403 });
      const current = { directory, context }; previous.current = current; fence.activate(); setSnapshot(current);
      window.history.replaceState(window.history.state, "", portalNavigationUrl(window.location.pathname + window.location.search + window.location.hash, selected));
    } catch (failure) {
      if (version === sequence.current.value) { previous.current = null; setSnapshot(null); setError(hostError(failure)); }
    } finally { if (version === sequence.current.value) setChecking(false); }
  }, [fence, activeHref, initialEnterpriseId]);
  useEffect(() => {
    const revalidate = () => { if (!signingOut.current) void load(); };
    accessEvents.addEventListener("revalidate", revalidate);
    return () => accessEvents.removeEventListener("revalidate", revalidate);
  }, [load, accessEvents]);
  useEffect(() => {
    const control = sequence.current, timer = setTimeout(() => void load(), 0);
    const focused = () => { if (!signingOut.current) void load(); }; window.addEventListener("focus", focused);
    return () => { clearTimeout(timer); control.value++; fence.invalidate(); window.removeEventListener("focus", focused); };
  }, [load, fence]);
  async function signOut() {
    portal.clear();
    signingOut.current = true;
    fence.invalidate();
    sequence.current.value++; previous.current = null; setSnapshot(null); setChecking(true);
    try {
      await clientApi("/client/auth/logout", { method: "POST" });
      router.replace("/ai-itrade/login");
    } catch (error) {
      signingOut.current = false;
      setChecking(false);
      setError(hostError(error));
    }
  }
  const context = snapshot?.context, enterprise = context?.enterprise;
  const marketingEnterpriseId = enterprise?.id;
  const openMarketingCampaign = useCallback((campaignId: string) => {
    if (marketingEnterpriseId) router.push("/ai-itrade/campaigns?" + new URLSearchParams({ enterpriseId: marketingEnterpriseId, campaignId }));
  }, [router, marketingEnterpriseId]);
  const switchEnterprise = (id: string) => {
    if (checking || !snapshot?.directory.enterprises.some(item => item.id === id && item.rights.view)) return;
    fence.invalidate(); sequence.current.value++; setChecking(true);
    router.push(portalNavigationUrl(activeHref, id));
  };
  const searchKey = JSON.stringify([context?.host.sessionKey, enterprise?.id]);
  const searchEnabled = !!context?.host.navigationItems.some(item => item.href === "/ai-itrade/search") && !checking;
  return <div className={styles.host}>
    {checking && <p role="status" className={styles.previewNav}>{t("正在重新核验会话与企业权限，操作暂不可用…")}</p>}
    <div inert={checking && !!snapshot} aria-busy={checking} style={checking && snapshot ? { visibility: "hidden" } : undefined}>
      <ITradeShell data={context?.host ?? null} loading={!snapshot && checking} error={error} activeHref={activeHref} theme={module === "lakehouse" ? "lakehouse" : module === "analysis" ? "analysis" : module === "dashboard" || module === "communication" ? "dashboard" : undefined}
        fillViewport={module === "website-builder"}
        onNavigate={item => { if (!checking && enterprise) router.push(portalNavigationUrl(item.href, enterprise.id)); }}
        search={searchEnabled && enterprise ? { value: headerSearch.key === searchKey ? headerSearch.value : "",
          onChange: value => setHeaderSearch({ key: searchKey, value }), onSubmit: value => {
            const q = searchText(value); router.push(searchUrl({ enterpriseId: enterprise.id, ...(q ? { q } : {}) }));
          } } : undefined}
        locale={portal.locale} portalDisplayName={portal.session?.context.portal.settings.projectDisplayName}
        hiddenNavigationIds={hiddenPortalNavigationIds(portal.session?.context.portal.settings)}
        language={portal.session ? { value: portal.locale, options: preferenceLanguageOptions } : undefined}
        onOpenLanguageSettings={portal.session && !portal.blocked ? () => router.push("/ai-itrade/settings") : undefined}
        enterpriseScope={enterprise} onRetry={() => void load()} onSignOut={() => void signOut()}
        onOpenNotices={context?.host.navigationItems.some(item => item.href === "/ai-itrade/notifications")
          ? () => { router.push("/ai-itrade/notifications"); } : undefined}
        scopeControl={snapshot ? <EnterpriseSelector directory={{ loading: false, data: snapshot.directory, error: null }}
          context={{ loading: false, data: snapshot.context, error: null }} selectedEnterpriseId={snapshot.context.enterprise.id}
          onSelect={switchEnterprise} onRetry={() => void load()} /> : undefined}>
        {portal.error && <div role="alert"><p>{portalText(portal.locale, portal.error)}</p><Link href="/ai-itrade/settings">{portalText(portal.locale, "preferences.title")}</Link></div>}
        {!["app-center", "marketing", "website-builder", "campaigns", "collaboration", "trade", "trade-pdf", "trade-collaboration", "trade-news", "rag"].includes(module) && module !== "lakehouse" && module !== "analysis" && module !== "dashboard" && module !== "communication" && <p className={styles.previewNav}>{t("已授权企业业务")} · {t(moduleIntroductions[module] ?? "上传资料，查看分析与处理结果。")}</p>}
        {context && module === "app-center" && <ApplicationCenter key={searchKey} />}
        {context && enterprise && ["dashboard", "analysis", "rag", "lakehouse", "communication"].includes(module) && <PortalWorkspaceContent
          key={searchKey} module={module as PortalWorkspaceModule} context={context}
          apis={{ overview: overviewApi, summary: summaryApi, decisions: decisionsApi, questions: questionsApi, knowledge: knowledgeApi, unifiedKnowledge: unifiedKnowledgeApi, systemKnowledge: systemKnowledgeApi, indexes: knowledgeIndexApi,
            indexedQuestions: indexedQuestionsApi, governance: governanceApi, catalog: catalogApi, corrections: correctionsApi, leads: leadsApi, communicationSettings: communicationSettingsApi, channelConnections: channelConnectionsApi }}
          defaultBusinessLanguage={portal.session?.preferences.defaultBusinessLanguage}
          settings={portal.session?.context.portal.settings} knowledgeQuestionsEnabled={knowledgeQuestionsEnabled}
          industryCatalogEnabled={industryCatalogEnabled} catalogCorrectionsEnabled={catalogCorrectionsEnabled}
          correctionRowId={initialEnterpriseId === enterprise.id ? initialCorrectionRowId : undefined} initialLeadId={initialLeadId}
          onNavigate={href => { if (!checking) router.push(portalNavigationUrl(href, enterprise.id)); }}
          onOpenRecord={record => { if (checking) return; const target = new URL(record.href, window.location.origin);
            if ("campaignId" in record) target.searchParams.set("campaignId", record.campaignId);
            router.push(portalNavigationUrl(target.pathname + target.search, enterprise.id)); }}
          onExportQuestion={exportQuestion} onDecisionDownload={downloadDecision} onExportLeads={exportLeads} onExportGovernance={exportGovernance} />}
        {context && enterprise && module === "search" && <BusinessSearchPanel key={searchKey} api={businessSearchApi}
          identityKey={searchKey} enterpriseId={enterprise.id} initialQuery={enterprise.id === initialEnterpriseId ? initialSearchQuery : undefined}
          onQueryChange={query => { if (!checking) window.history.replaceState(null, "", searchUrl({ enterpriseId: enterprise.id, ...query })); }}
          onOpen={target => { if (!checking && target.enterpriseId === enterprise.id) router.push(target.href); }} />}
        {context && enterprise && module === "reviews" && <BusinessReviewCenter api={reviewsApi}
          identity={{ projectId: context.host.project.id, memberId: context.host.identity.id, sessionKey: context.host.sessionKey! }}
          enterprise={enterprise} capabilities={{
            marketing: { read: enterprise.rights.view, operate: enterprise.rights.operate,
              review: context.host.permissions.includes("plugin.ai-itrade.campaign.review") },
            knowledge: { read: enterprise.rights.operate && context.host.permissions.includes("workspace.knowledge.query")
                && context.host.permissions.includes("plugin.ai-itrade.knowledge-sharing.review"),
              operate: enterprise.rights.operate, review: context.host.permissions.includes("plugin.ai-itrade.knowledge-sharing.review") },
          }} />}
        {context && enterprise && module === "overview" && <BusinessOverviewV2 api={overviewApi} enterprise={enterprise} sessionKey={context.host.sessionKey!}
          onOpenRecord={record => { const target = new URL(record.href, window.location.origin); target.searchParams.set("enterpriseId", enterprise.id);
            if ("campaignId" in record) target.searchParams.set("campaignId", record.campaignId);
            router.push(`${target.pathname}${target.search}`); }} />}
        {context && enterprise && module === "collaboration" && <MarketingCollaborationHost key={JSON.stringify([context.host.sessionKey, enterprise.id])}
          api={collaborationApi} tasksApi={campaignTasksApi} enterprise={enterprise} sessionKey={context.host.sessionKey!}
          memberId={context.host.identity.id} initialRecordId={initialRecordId}
          permissions={{ ...enterprise.rights, assign: context.host.permissions.includes("plugin.ai-itrade.marketing.assign") }} />}
        {context && enterprise && module === "trade-collaboration" && <TradeCollaborationHost key={JSON.stringify([context.host.sessionKey, enterprise.id])}
          api={tradeCollaborationApi} documentsApi={tradeApi} enterprise={enterprise} sessionKey={context.host.sessionKey!}
          memberId={context.host.identity.id} initialRecordId={initialRecordId}
          permissions={{ ...enterprise.rights, assign: context.host.permissions.includes("plugin.ai-itrade.trade-document.assign") }} />}
        {context && enterprise && module === "trade-pdf" && <TradePdfImportPanel api={tradePdfApi} recognitionReader={tradeRecognitionApi} enterprise={enterprise}
          identityKey={JSON.stringify([context.host.sessionKey, context.host.identity.id, enterprise.id, enterprise.rights])}
          permissions={{ view: enterprise.rights.view, operate: enterprise.rights.operate }} upload={uploadPdf}
          onOpenRecord={recordId => router.push("/ai-itrade/trade-documents?" + new URLSearchParams({ enterpriseId: enterprise.id, recordId }).toString())} />}
        {context && enterprise && module === "pdf-knowledge" && <PdfKnowledgePanel api={pdfApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} memberId={context.host.identity.id} upload={uploadPdf}
          permissions={{ ...enterprise.rights, manage: context.host.permissions.includes("workspace.knowledge.manage") }} />}
        {context && enterprise && module === "industry-catalog" && <><IndustryCatalogPanel api={catalogApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} enabled={industryCatalogEnabled}
          onCorrectionRow={catalogCorrectionsEnabled ? rowId => router.push("/ai-itrade/industry-catalog?" + new URLSearchParams({ enterpriseId: enterprise.id, correctionRowId: rowId })) : undefined}
          permissions={{ ...enterprise.rights, manage: context.host.permissions.includes("workspace.knowledge.manage"), query: context.host.permissions.includes("workspace.knowledge.query") }} />
          {catalogCorrectionsEnabled && <CatalogCorrectionsPanel api={correctionsApi} enterprise={enterprise}
            rowId={initialEnterpriseId === enterprise.id ? initialCorrectionRowId ?? null : null} sessionKey={context.host.sessionKey!}
            enabled={industryCatalogEnabled && catalogCorrectionsEnabled}
            permissions={{ ...enterprise.rights, manage: context.host.permissions.includes("workspace.knowledge.manage") }} />}</>}
        {context && enterprise && module === "shared-knowledge-questions" && <SharedKnowledgeQuestionsPanel api={sharedQuestionsApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} memberId={context.host.identity.id} permissions={{ ...enterprise.rights,
            view: enterprise.rights.view && context.host.permissions.includes("workspace.knowledge.query"),
            operate: enterprise.rights.operate && context.host.permissions.includes("workspace.knowledge.query") && context.host.permissions.includes("workspace.ai.execute") && context.host.permissions.includes("workspace.ai.read") }}
          onExport={exportSharedQuestion} />}
        {context && enterprise && module === "questions" && <BusinessQuestionsPanel api={questionsApi} enterprise={enterprise} sessionKey={context.host.sessionKey!}
          permissions={enterprise.rights} executeAllowed={context.host.permissions.includes("workspace.ai.execute")}
          readRunAllowed={context.host.permissions.includes("workspace.ai.read")} onExport={exportQuestion} />}
        {context && module === "inbox" && <ClientInbox api={inboxApi} identityKey={context.host.sessionKey!} onSessionExpired={accessDenied} />}
        {context && enterprise && module === "knowledge-sharing" && <KnowledgeSharingPanel api={sharingApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} memberId={context.host.identity.id} permissions={{ ...enterprise.rights,
            manage: context.host.permissions.includes("workspace.knowledge.manage"), query: context.host.permissions.includes("workspace.knowledge.query"),
            review: context.host.permissions.includes("plugin.ai-itrade.knowledge-sharing.review"), publish: context.host.permissions.includes("plugin.ai-itrade.knowledge-sharing.publish") }} />}
        {context && enterprise && module === "trade-news" && <><TradeNewsFeedPanel key={JSON.stringify([context.host.sessionKey, enterprise.id])} api={newsFeedApi} enterpriseId={enterprise.id} canSave={enterprise.rights.operate && context.host.permissions.includes("workspace.knowledge.manage")} onAsk={() => router.push("/ai-itrade/rag?" + new URLSearchParams({ enterpriseId: enterprise.id }))} /><details style={{ marginTop: 24 }}><summary>既有资料咨询与历史记录</summary><TradeNewsPanel api={tradeNewsApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} memberId={context.host.identity.id} permissions={{ ...enterprise.rights,
            operate: enterprise.rights.operate && context.host.permissions.includes("workspace.ai.execute") && context.host.permissions.includes("workspace.ai.read") }} onExport={exportTradeNews} /></details></>}
        {context && enterprise && module === "knowledge" && <RetainedTabs key={searchKey} label={t("企业知识功能")} active={knowledgeView} onChange={id => {
          const view = id === "index" ? "index" : id === "questions" ? "questions" : "library";
          setKnowledgeView(view);
          const hash = view === "index" ? "#knowledge-index" : view === "questions" ? "#indexed-knowledge-questions" : "#knowledge-library";
          window.history.replaceState(null, "", hash);
        }} tabs={[
          { id: "library", label: t("本人资料与问答"), view: <EnterpriseKnowledgePanel api={knowledgeApi} enterprise={enterprise}
          sessionKey={context.host.sessionKey!} permissions={{ ...enterprise.rights,
            manage: context.host.permissions.includes("workspace.knowledge.manage"), query: context.host.permissions.includes("workspace.knowledge.query") }}
          questionsEnabled={knowledgeQuestionsEnabled && context.host.permissions.includes("workspace.ai.execute") && context.host.permissions.includes("workspace.ai.read")} /> },
          { id: "index", label: t("分块索引"), view: <section id="knowledge-index" aria-label={t("分块索引")}><KnowledgeIndexPanel api={knowledgeIndexApi}
            enterprise={enterprise} sessionKey={context.host.sessionKey!} permissions={{ view: enterprise.rights.view,
              operate: enterprise.rights.operate, manage: context.host.permissions.includes("workspace.knowledge.manage"),
              query: context.host.permissions.includes("workspace.knowledge.query") }} /></section> },
          { id: "questions", label: t("分块问答"), view: <section id="indexed-knowledge-questions" aria-label={t("分块问答")}><IndexedKnowledgeQuestionsPanel
            api={knowledgeQuestionsEnabled ? indexedQuestionsApi : null} enterprise={enterprise} sessionKey={context.host.sessionKey!}
            memberId={context.host.identity.id} permissions={{ view: enterprise.rights.view, operate: enterprise.rights.operate,
              query: context.host.permissions.includes("workspace.knowledge.query"),
              modelExecute: context.host.permissions.includes("workspace.ai.execute") && context.host.permissions.includes("workspace.ai.read") }} /></section> },
        ]} />}
        {context && enterprise?.rights.operate && module === "website-builder" && <WebsiteBuilderPanel key={searchKey}
          enterprise={enterprise} api={websiteBuilderApi}
          canUseAi={context.host.permissions.includes("workspace.ai.execute") && context.host.permissions.includes("workspace.ai.read")} />}
        {context && enterprise && module === "campaigns" && <MarketingPublicationStage key={searchKey} initialCampaignId={initialCampaignId}
          workspace={{ api: campaignApi, tasksApi: campaignTasksApi, generationApi: marketingGenerationApi,
            identityKey: context.host.sessionKey!, enterprise, permissions: enterprise.rights, initialCampaignId }}
          publication={{ api: publicationApi, enterprise, sessionKey: context.host.sessionKey!, permissions: { ...enterprise.rights, publish: context.host.permissions.includes("plugin.ai-itrade.campaign.publish") },
            initialPublication: initialPublicationId && initialCampaignId ? { id: initialPublicationId, campaignId: initialCampaignId } : undefined }}
          leads={{ api: leadsApi, enterprise, sessionKey: context.host.sessionKey!, permissions: enterprise.rights, onExport: exportLeads, initialLeadId }} />}
        {context && enterprise && module === "marketing" && <MarketingCustomerWorkspace key={searchKey} api={scopedMarketingApi} sessionKey={context.host.sessionKey!}
          campaignsApi={campaignApi} publicationApi={publicationApi} fence={fence} onOpenCampaign={openMarketingCampaign}
          canPublish={enterprise.rights.operate && context.host.permissions.includes("plugin.ai-itrade.campaign.publish")}
          planGeneration={{ api: planGenerationApi }}
          channels={{ api: planGenerationApi, onExport: exportMarketingOutput, copyAvailable: true }}
          defaultBusinessLanguage={portal.session?.preferences.defaultBusinessLanguage}
          enterprise={{ id: enterprise.id, name: enterprise.name, canEdit: enterprise.rights.operate, canExport: enterprise.rights.export }}
          initialTaskId={initialRecordId} onExport={exportMarketing} generation={{ api: marketingGenerationApi, onExport: exportMarketingResult, onOutputExport: exportMarketingOutput,
            executeAllowed: context.host.permissions.includes("workspace.ai.execute"), readRunAllowed: context.host.permissions.includes("workspace.ai.read") }}
          plan={{ api: marketingPlanApi, rights: { canView: enterprise.rights.view, canOperate: enterprise.rights.operate,
            canExport: enterprise.rights.export, canExecute: context.host.permissions.includes("workspace.ai.execute"),
            canReadRun: context.host.permissions.includes("workspace.ai.read") } }} />}
        {context && enterprise && module === "trade" && <TradeDocumentsPanel api={tradeApi} upload={uploadTrade} onDownload={downloadTrade}
          pdfImport={tradePdfApi}
          onOpenPdfImport={() => router.push("/ai-itrade/trade-pdf?" + new URLSearchParams({ enterpriseId: enterprise.id }))}
          enterprise={{ id: enterprise.id, name: enterprise.name }} permissions={enterprise.rights} sessionKey={context.host.sessionKey!} initialRecordId={initialRecordId}
          reports={{ api: tradeReportsApi, onExport: downloadTrade, renderEvidence: report => <TradePdfEvidencePanel api={pdfEvidenceApi}
            identityKey={searchKey} enterpriseId={enterprise.id} recordId={report.recordId} reportId={report.id} permissions={enterprise.rights}
            unsupportedMessage={report.snapshot.formatVersion !== 2 ? "证据包仅支持含已接受AI识别的原JSON v2人工复核报告。"
              : report.snapshot.source.sourceMode !== "file" ? "本报告为文本来源，未绑定文字PDF。" : undefined} /> }}
          recognition={{ api: tradeRecognitionApi, executeAllowed: context.host.permissions.includes("workspace.ai.execute"),
            readRunAllowed: context.host.permissions.includes("workspace.ai.read") }}
          analysis={{ api: tradeAnalysisApi, executeAllowed: context.host.permissions.includes("workspace.ai.execute"),
            readRunAllowed: context.host.permissions.includes("workspace.ai.read") }} />}
      </ITradeShell>
    </div>
    {!snapshot && !checking && <Link className={styles.loginLink} href="/ai-itrade/login">使用 AIJ 账号登录</Link>}
  </div>;
}
