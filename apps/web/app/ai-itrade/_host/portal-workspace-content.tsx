"use client";
import type { ReactNode } from "react";
import { LakehouseCockpit } from "../_components/lakehouse-cockpit";
import { IndustryLakehouse } from "../_components/industry-databases/panel";
import type { LakehouseGovernanceApi, GovernanceExport } from "../_components/lakehouse-cockpit/types";
import type { ITradeEnterpriseContext } from "@aij/contracts";
import { OperatingCockpit } from "../_components/operating-cockpit";
import type { OperatingSummaryApi } from "../_components/operating-cockpit";
import { OperatingRecentRecords } from "../_components/operating-recent";
import { AnalysisCockpit } from "../_components/analysis-cockpit";
import type { DecisionApi, DecisionWord } from "../_components/analysis-reports/types";
import { AnalysisQuestionWorkspace } from "../_components/analysis-question-workspace";
import { RagKnowledgePortal, LakehouseWorkspace } from "../_components/knowledge-portal";
import type { BusinessOverviewApiV2, OpenOverviewRecordV2 } from "../_components/business-overview-extension/types";
import type { BusinessQuestionsApi, QuestionExport } from "../_components/business-questions/types";
import { EnterpriseKnowledgePanel } from "../_components/enterprise-knowledge";
import { UnifiedKnowledgePanel } from "../_components/unified-knowledge/panel";
import { SystemKnowledgePanel, type SystemKnowledgeApi } from "../_components/system-knowledge";
import type { EnterpriseKnowledgeApi } from "../_components/enterprise-knowledge/types";
import { KnowledgeIndexPanel } from "../_components/knowledge-index";
import type { KnowledgeIndexApi } from "../_components/knowledge-index/types";
import { IndexedKnowledgeQuestionsPanel } from "../_components/indexed-knowledge-questions";
import type { IndexedKnowledgeQuestionsApi } from "../_components/indexed-knowledge-questions/types";
import { IndustryCatalogPanel } from "../_components/industry-catalog";
import type { IndustryCatalogApi } from "../_components/industry-catalog/types";
import { CatalogCorrectionsPanel } from "../_components/catalog-corrections";
import type { CatalogCorrectionsApi } from "../_components/catalog-corrections/types";
import { CrossBorderCommunication } from "../_components/cross-border-communication/panel";
import { CommunicationCenter } from "../_components/communication-center/panel";
import type { CommunicationSettingsApi } from "../_components/communication-center/api";
import type { ChannelConnectionsApi } from "../_components/channel-connections/api";
import type { BusinessLanguage } from "../_components/communication-center/contract";
import type { LeadApi, LeadExport } from "../_components/leads/types";
import { hiddenPortalNavigationIds } from "./portal-display";
import type { PluginSettings } from "../../admin/plugins/ai-itrade/_components/plugin-settings/contract";

export type PortalWorkspaceModule = "dashboard" | "analysis" | "rag" | "lakehouse" | "communication";
export type PortalWorkspaceApis = {
  summary?: OperatingSummaryApi;
  overview: BusinessOverviewApiV2; decisions?: DecisionApi; questions: BusinessQuestionsApi; knowledge: EnterpriseKnowledgeApi; unifiedKnowledge?: EnterpriseKnowledgeApi;
  systemKnowledge?: SystemKnowledgeApi;
  indexes: KnowledgeIndexApi; indexedQuestions: IndexedKnowledgeQuestionsApi;
  governance: LakehouseGovernanceApi; catalog: IndustryCatalogApi; corrections: CatalogCorrectionsApi; leads: LeadApi;
  communicationSettings?: CommunicationSettingsApi;
  channelConnections?: ChannelConnectionsApi;
};
type Props = {
  module: PortalWorkspaceModule; context: ITradeEnterpriseContext; apis: PortalWorkspaceApis;
  settings?: PluginSettings; knowledgeQuestionsEnabled: boolean; industryCatalogEnabled: boolean; catalogCorrectionsEnabled: boolean;
  correctionRowId?: string; initialLeadId?: string; communicationView?: ReactNode;
  defaultBusinessLanguage?: BusinessLanguage;
  onNavigate: (href: string) => void; onOpenRecord: (record: OpenOverviewRecordV2) => void;
  onExportGovernance: (value: GovernanceExport) => void;
  onExportQuestion: (value: QuestionExport) => void; onExportLeads: (value: LeadExport) => void;
  onDecisionDownload?: (file: DecisionWord) => void;
};

/** UI composition only. Original fenced APIs, identity, sources, writes and audits stay with their owners. */
export function PortalWorkspaceContent(props: Props) {
  const { module, context, apis, onNavigate, onOpenRecord } = props;
  const { enterprise, host } = context, sessionKey = host.sessionKey!;
  const query = host.permissions.includes("workspace.knowledge.query"), manage = host.permissions.includes("workspace.knowledge.manage");
  const modelExecute = host.permissions.includes("workspace.ai.execute") && host.permissions.includes("workspace.ai.read");
  const knowledgePermissions = { ...enterprise.rights, manage, query };
  const hidden = hiddenPortalNavigationIds(props.settings);
  const navigationItems = host.navigationItems.filter(item => !hidden.includes(item.id));
  const canOpen = (href: string) => navigationItems.some(item => item.href === href);
  if (module === "dashboard") return <OperatingCockpit api={apis.overview} summaryApi={apis.summary} enterprise={enterprise}
    sessionKey={sessionKey} displayName={host.identity.displayName} navigationItems={navigationItems}
    onNavigate={onNavigate} onOpenRecord={onOpenRecord} operateAllowed={enterprise.rights.operate}
    recentRecords={snapshot => <OperatingRecentRecords api={apis.overview} enterprise={enterprise} sessionKey={sessionKey}
      snapshot={snapshot} navigationItems={navigationItems} onNavigate={onNavigate} onOpenRecord={onOpenRecord} />} />;
  if (module === "analysis") return <AnalysisCockpit api={apis.overview} enterprise={enterprise} sessionKey={sessionKey} onOpenRecord={onOpenRecord}
    decisions={apis.decisions} decisionPermissions={{ operate: enterprise.rights.operate, export: enterprise.rights.export,
      execute: host.permissions.includes("workspace.ai.execute"), readRun: host.permissions.includes("workspace.ai.read") }} onDecisionDownload={props.onDecisionDownload}
    onOpenRag={canOpen("/ai-itrade/rag") ? () => onNavigate("/ai-itrade/rag") : undefined}
    onOpenLakehouse={canOpen("/ai-itrade/lakehouse") ? () => onNavigate("/ai-itrade/lakehouse") : undefined}
    questions={<AnalysisQuestionWorkspace api={apis.questions} enterprise={enterprise} sessionKey={sessionKey}
      permissions={enterprise.rights} executeAllowed={host.permissions.includes("workspace.ai.execute")}
      readRunAllowed={host.permissions.includes("workspace.ai.read")} onExport={props.onExportQuestion}
      onOpenSource={row => onNavigate(row.href)}
      onOpenRag={canOpen("/ai-itrade/rag") ? () => onNavigate("/ai-itrade/rag") : undefined}
      onOpenLakehouse={canOpen("/ai-itrade/lakehouse") ? () => onNavigate("/ai-itrade/lakehouse") : undefined} />} />;
  if (module === "rag") {
    const savedQuestions = <UnifiedKnowledgePanel api={apis.unifiedKnowledge ?? apis.knowledge} enterprise={enterprise} sessionKey={sessionKey}
      permissions={knowledgePermissions} questionsEnabled={props.knowledgeQuestionsEnabled && modelExecute} />;
    return <RagKnowledgePortal enterprise={enterprise} sessionKey={sessionKey} systemKnowledgeEnabled={!!apis.systemKnowledge}
      onOpenLakehouse={canOpen("/ai-itrade/lakehouse") ? () => onNavigate("/ai-itrade/lakehouse") : undefined}
      questionView={apis.systemKnowledge ? <SystemKnowledgePanel api={apis.systemKnowledge} enterprise={enterprise} sessionKey={sessionKey}
        historyScope={JSON.stringify([host.project.id, host.identity.id, enterprise.id])}
        permissions={{ view: enterprise.rights.view, query, operate: enterprise.rights.operate,
          aiExecute: props.knowledgeQuestionsEnabled && host.permissions.includes("workspace.ai.execute"), aiRead: host.permissions.includes("workspace.ai.read") }} /> : savedQuestions}
      advancedView={apis.systemKnowledge ? savedQuestions : undefined}
      catalogView={<EnterpriseKnowledgePanel api={apis.knowledge} enterprise={enterprise} sessionKey={sessionKey}
        permissions={knowledgePermissions} questionsEnabled={props.knowledgeQuestionsEnabled && modelExecute} />}
      indexView={<KnowledgeIndexPanel api={apis.indexes} enterprise={enterprise} sessionKey={sessionKey} permissions={knowledgePermissions}
        questionView={<IndexedKnowledgeQuestionsPanel api={props.knowledgeQuestionsEnabled ? apis.indexedQuestions : null} enterprise={enterprise}
          sessionKey={sessionKey} memberId={host.identity.id} permissions={{ view: enterprise.rights.view, operate: enterprise.rights.operate, query, modelExecute }} />} />} />;
  }
  if (module === "lakehouse") {
    const batchView = <LakehouseWorkspace enterprise={enterprise} sessionKey={sessionKey}
    catalogApi={apis.catalog} indexApi={apis.indexes} permissions={knowledgePermissions}
    onOpenRag={canOpen("/ai-itrade/rag") ? () => onNavigate("/ai-itrade/rag") : undefined}
    catalogView={<IndustryCatalogPanel api={apis.catalog} enterprise={enterprise} sessionKey={sessionKey}
      enabled={props.industryCatalogEnabled} permissions={knowledgePermissions}
      onCorrectionRow={props.catalogCorrectionsEnabled ? rowId => onNavigate("/ai-itrade/lakehouse?correctionRowId=" + encodeURIComponent(rowId)) : undefined} />}
    correctionsView={props.catalogCorrectionsEnabled ? <CatalogCorrectionsPanel api={apis.corrections} enterprise={enterprise}
      sessionKey={sessionKey} rowId={props.correctionRowId ?? null} permissions={{ ...enterprise.rights, manage }}
      enabled={props.industryCatalogEnabled && props.catalogCorrectionsEnabled} /> : undefined} />;
    const routes: Record<string,string> = { trade: "/ai-itrade/trade-documents", marketing: "/ai-itrade/marketing", communication: "/ai-itrade/communication",
      rag: "/ai-itrade/rag", "rag/compliance": "/ai-itrade/rag", "rag/market": "/ai-itrade/rag", "rag/operations": "/ai-itrade/rag", analysis: "/ai-itrade/analysis" };
    return <IndustryLakehouse api={apis.catalog} enterpriseId={enterprise.id} sessionKey={sessionKey}
      enabled={props.industryCatalogEnabled} allowed={enterprise.rights.view && manage}
      renderGovernance={overview => <LakehouseCockpit industryOverview={overview} enterprise={enterprise} sessionKey={sessionKey} api={apis.governance}
      permissions={{ ...enterprise.rights, view: enterprise.rights.view && manage, manage }} batchView={batchView}
      initialBatch={!!props.correctionRowId} onExport={props.onExportGovernance}
      onOpenRag={canOpen("/ai-itrade/rag") ? () => onNavigate("/ai-itrade/rag") : undefined}
      onOpenBusiness={route => { const href = routes[route]; if (href && canOpen(href)) onNavigate(href); }} />} />;
  }
  if (!props.communicationView && apis.communicationSettings) return <CommunicationCenter api={apis.leads} settingsApi={apis.communicationSettings}
    channelConnectionsApi={apis.channelConnections}
    localChannels={process.env.NEXT_PUBLIC_ITRADE_LOCAL_CHANNELS === "true" && enterprise.synthetic === true}
    enterprise={enterprise} sessionKey={sessionKey} permissions={enterprise.rights} defaultBusinessLanguage={props.defaultBusinessLanguage}
    onOpenSource={lead => onOpenRecord({ kind: "marketing", id: lead.sourceRecordId, recordId: lead.sourceRecordId, href: "/ai-itrade/marketing?recordId=" + encodeURIComponent(lead.sourceRecordId) })} />;
  return props.communicationView ?? <CrossBorderCommunication api={apis.leads} enterprise={enterprise} sessionKey={sessionKey}
    permissions={enterprise.rights} onOpenSource={lead => onOpenRecord({ kind: "marketing", id: lead.sourceRecordId, recordId: lead.sourceRecordId, href: "/ai-itrade/marketing?recordId=" + encodeURIComponent(lead.sourceRecordId) })} />;
}
