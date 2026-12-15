import { TradeNewsFeedService } from "./trade-news-feed/service";
import { TradeNewsFeedController, TradeNewsSettingsController } from "./trade-news-feed/controllers";
import { LakehouseGovernanceController } from "./lakehouse-governance/lakehouse-governance.controller";
import { LakehouseGovernanceService } from "./lakehouse-governance/lakehouse-governance.service";
import { ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY } from "./lakehouse-governance/store";
import { SqlLakehouseGovernanceRepository } from "./lakehouse-governance.repository";
import { AdminAccessReviewService } from "./admin-access-review/admin-access-review.service";
import { ADMIN_ACCESS_REVIEW_ACCESS, ADMIN_ACCESS_REVIEW_GRANTS } from "./admin-access-review/ports";
import { ITradeAdminAccessReviewOwner } from "./admin-access-review-owner.bridge";
import { AdminAccessReviewController, AdminAccessReviewExceptionFilter } from "./admin-access-review.controller";
import { AdminWorkspaceGrantsController } from "../../client-workspaces/admin-workspace-grants.controller";
import { AdminWorkspaceGrantsService } from "../../client-workspaces/admin-workspace-grants.service";
import { PdfKnowledgeController, PdfKnowledgeService, PdfKnowledgeParser } from "./pdf-knowledge";
import { TradePdfImportController, TradePdfImportService, ITRADE_TRADE_PDF_OWNER } from "./trade-pdf-import";
import { ITradeTradePdfOwner } from "./trade-pdf-owner.bridge";
import { TradePdfEvidenceController, TradePdfEvidenceService, ITRADE_TRADE_PDF_EVIDENCE_OWNER } from "./trade-pdf-evidence";
import { ITradeTradePdfEvidenceOwner } from "./trade-pdf-evidence-owner.bridge";
import { EnterpriseBusinessAuditController, EnterpriseBusinessAuditService, ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER } from "./enterprise-business-audit";
import { ITradeEnterpriseBusinessAuditOwner } from "./enterprise-business-audit-owner.bridge";
import { EnterpriseAuditExportController } from "./enterprise-audit-export.controller";
import { EnterpriseAuditExportService, ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER } from "./enterprise-audit-export";
import { ITradeEnterpriseAuditExportOwner } from "./enterprise-audit-export-owner.bridge";
import { AuditQueryService } from "../../audit-log/audit-query.service";
import { BusinessSearchController, BusinessSearchService, ITRADE_BUSINESS_SEARCH_OWNERS, type BusinessSearchKind } from "./business-search";
import { marketingTaskVisibility } from "./marketing-tasks/marketing-tasks.service";
import { tradeDocumentVisibility } from "./trade-documents/trade-documents.service";
import type { BusinessAccessPort } from "./business-access";
import { AdminCampaignLeadsController, AdminCampaignLeadsDirectoryController } from "./admin-campaign-leads/admin-campaign-leads.controller";
import { AdminCampaignLeadsService } from "./admin-campaign-leads/admin-campaign-leads.service";
import { ITRADE_ADMIN_PUBLICATION_VALIDITY } from "./admin-campaign-leads/access.port";
import { ITradeAdminPublicationValidity } from "./admin-publication-validity.bridge";
import { IndustryCatalogController, IndustryCatalogService, SqlIndustryCatalogRepository, ITRADE_INDUSTRY_CATALOG_OWNER, ITRADE_INDUSTRY_CATALOG_PARSER, ITRADE_INDUSTRY_CATALOG_REPOSITORY } from "./industry-catalog";
import { CatalogCorrectionsController, CatalogCorrectionsService, SqlCatalogCorrectionsRepository, ITRADE_CATALOG_CORRECTIONS_REPOSITORY } from "./catalog-corrections";
import { parseKnowledgeCsvRows } from "../aij-ai/knowledge-csv-parser";
import { ConfigurationService } from "../../configuration/configuration.service";
import { PluginSettingsController, PluginSettingsService, ITRADE_PLUGIN_SETTINGS_OWNER } from "./plugin-settings";
import { EmailSettingsController } from "./email-settings/controller";
import { EmailSettingsService } from "./email-settings/service";
import { EmailSettingsOwner } from "./email-settings/owner.port";
import { CommunicationSettingsService } from "./communication-settings/service";
import { CommunicationSettingsAdminController, CommunicationSettingsClientController } from "./communication-settings/controllers";
import { ITRADE_COMMUNICATION_SETTINGS_OWNER } from "./communication-settings/owner.port";
import {
  ChannelConnectionsService, ChannelConnectionsRepository,
  ChannelConnectionsAdminController, ChannelConnectionsClientController,
} from "./channel-connections";
import { PersonalPreferencesController, PersonalPreferencesService, PersonalPreferencesRepository, ITRADE_PERSONAL_PREFERENCES_ACCESS } from "./personal-preferences";
import { ITradePersonalPreferencesAccess } from "./personal-preferences-access.bridge";
import { ITradePortalSettingsController } from "./portal-settings.controller";
import { EnterpriseLedgerController, EnterpriseLedgerService, EnterpriseLedgerEntryGuard, EnterpriseLedgerExceptionFilter,
  FoundationEnterpriseLedgerAccess, ENTERPRISE_LEDGER_ACCESS } from "./enterprise-ledger";
import { ITradePdfKnowledgeOwner } from "./pdf-knowledge-owner.bridge";
import { SharedKnowledgeQuestionsController, SharedKnowledgeQuestionsService } from "./shared-knowledge-questions";
import { ITradeSharedKnowledgeQuestionsOwner } from "./shared-knowledge-questions-owner.bridge";
import { TradeCollaborationController, TradeCollaborationService } from "./trade-collaboration";
import { Module } from "@nestjs/common";
import { AiCenterAdministrativeReadOwner } from "../aij-ai/ai-center-administrative-read";
import { ITradeAdminModelOwnerBridge } from "./admin-model-owner.bridge";
import { AdminModelOperationsController } from "./admin-model-operations/admin-model-operations.controller";
import { AdminModelOperationsService } from "./admin-model-operations/admin-model-operations.service";
import { ITradeTradeNewsOwnerBridge } from "./trade-news-owner.bridge";
import { TradeNewsController } from "./trade-news/trade-news.controller";
import { TradeNewsService } from "./trade-news/trade-news.service";
import { KnowledgeSharingController, KnowledgeSharingService, SqlKnowledgeSharingRepository } from "./knowledge-sharing";
import { ITradeKnowledgeSharingAccess, ITradeOriginalSharingSources } from "./knowledge-sharing-owner.bridge";
import { ModuleRef } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { AuthService } from "../../auth/auth.service";
import { ManagementAccessService } from "../../rbac/management-access.service";
import { PermissionsService } from "../../rbac/permissions.service";
import { AdminWorkspaceAccessService } from "../../client-workspaces/admin-workspace-access.service";
import { AuditProjectContext } from "../../audit-log/audit-project-context";
import { ITradeAdminBusinessAccess } from "./admin-access";
import { ITradeAdminScopeController } from "./admin-access/admin-scope.controller";
import { AdminLedgerService } from "./admin-ledger/admin-ledger.service";
import { MarketingLedgerController, TradeLedgerController } from "./admin-ledger/admin-ledger.controller";
import { ClientAuthService } from "../../client-auth/client-auth.service";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { PrismaService } from "../../prisma/prisma.service";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import { AiCenterRunService } from "../aij-ai/ai-center-run.service";
import { tradeFixedInputPolicy } from "./model-execution/trade-model-input-policy";
import { ITradeTradeDocumentModelService } from "./model-execution/trade-model-v2.service";
import { ITradeAnalysisDocumentModelService } from "./model-execution/trade-analysis-model-v2.service";
import { NotificationDeliveryService } from "../aij-notification/notification-delivery.service";
import { IN_APP_TASK_NOTICE } from "../aij-notification/in-app";
import type { BusinessScope } from "./business-access/types";
import { ITradeMarketingModelService } from "./model-execution";
import { ITradeBusinessAccessService } from "./business-access";
import { MarketingTasksController } from "./marketing-tasks/marketing-tasks.controller";
import { MarketingTasksService } from "./marketing-tasks/marketing-tasks.service";
import { MarketingCollaborationController, MarketingCollaborationService } from "./marketing-collaboration";
import { MarketingGenerationController } from "./marketing-generation/marketing-generation.controller";
import { MarketingGenerationService } from "./marketing-generation/marketing-generation.service";
import { TradeReportsController } from "./trade-reports/trade-reports.controller";
import { TradeReportsService } from "./trade-reports/trade-reports.service";
import { ITradeBusinessFiles } from "./business-files";
import { TradeDocumentsController } from "./trade-documents/trade-documents.controller";
import { TradeDocumentsService } from "./trade-documents/trade-documents.service";
import { TradeRecognitionController } from "./trade-recognition/trade-recognition.controller";
import { TradeRecognitionService } from "./trade-recognition/trade-recognition.service";
import { TradeAnalysisController } from "./trade-analysis/trade-analysis.controller";
import { TradeAnalysisService } from "./trade-analysis/trade-analysis.service";
import { BusinessOverviewService } from "./business-overview/business-overview.service";
import { BusinessOverviewController } from "./business-overview.controller";
import { MemberBillingAdminController, MemberBillingController } from "./member-billing/controller";
import { MemberBillingService } from "./member-billing/service";
import { OperatingCalendarService } from "./operating-calendar/operating-calendar.service";
import { OperatingSummaryController } from "./operating-summary.controller";
import { OperatingSummaryService } from "./operating-summary/operating-summary.service";
import { BusinessQuestionsController } from "./business-questions/business-questions.controller";
import { AnalysisDecisionsController } from "./analysis-decisions/analysis-decisions.controller";
import { ITradeAnalysisDecisionModelService } from "./model-execution/analysis-decision-model.service";
import { BusinessQuestionsService } from "./business-questions/business-questions.service";
import { ITradeQuestionSnapshotService } from "./question-runtime/overview-snapshot.service";
import { ITradeBusinessQuestionModelService } from "./model-execution/business-question-model.service";
import { CampaignsController } from "./campaigns/campaigns.controller";
import { CampaignsService } from "./campaigns/campaigns.service";
import { CampaignReviewController } from "./campaign-review/campaign-review.controller";
import { CampaignReviewService } from "./campaign-review/campaign-review.service";
import { CampaignPublicationController, PublicCampaignController } from "./campaign-publication/campaign-publication.controller";
import { CampaignPublicationService } from "./campaign-publication/campaign-publication.service";
import { ITradePublicCampaignAccess } from "./campaign-public-access.service";
import { LeadsController, PublicLeadsController } from "./leads/leads.controller";
import { LeadsService } from "./leads/leads.service";
import type { PublicLeadRequest } from "./leads/leads.ports";
import { EnterpriseKnowledgeController, EnterpriseKnowledgeService } from "./enterprise-knowledge";
import { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime/enterprise-knowledge-runtime.service";
import { EnterpriseKnowledgeRuntimeController } from "./enterprise-knowledge-runtime/enterprise-knowledge-runtime.controller";
import { ITradeEnterpriseKnowledgeModelService } from "./enterprise-knowledge-runtime/enterprise-knowledge-model.service";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { ITradeAdminController, ITradeClientController, ITradeEnterpriseController, ITradeHealthController } from "./ai-itrade.controller";
import { ITradeHostService } from "./ai-itrade.service";
import { ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITradeEnterpriseRepository } from "./enterprise-repository";
import { ITradeEnterpriseService } from "./enterprise-service";
import { KnowledgeIndexController, KnowledgeIndexService, SqlKnowledgeIndexRepository, ITRADE_KNOWLEDGE_INDEX_REPOSITORY, ITRADE_KNOWLEDGE_INDEX_SOURCES } from "./knowledge-index";
import { MarketingPlanController, MarketingPlanService, MarketingPlanRepository, ITRADE_MARKETING_PLAN_STORE, ITRADE_MARKETING_PLAN_SOURCES, ITRADE_MARKETING_PLAN_MODEL } from "./marketing-plan";
import { ITradeSavedKnowledgeSources } from "./saved-knowledge-sources.bridge";
import { ITradeKnowledgeIndexSources } from "./knowledge-index-source.bridge";
import { ITradeMarketingPlanSources } from "./marketing-plan-source.bridge";
import { ITradeMarketingPlanModelService } from "./model-execution/marketing-plan-model.service";
import { IndexedKnowledgeQuestionsController, IndexedKnowledgeQuestionsService, ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER } from "./indexed-knowledge-questions";
import { ITradeIndexedKnowledgeQuestionsOwner } from "./indexed-knowledge-questions-owner.bridge";
import { MarketingPlanGenerationController, MarketingPlanGenerationService, ITRADE_PLAN_GENERATION_OWNER } from "./marketing-plan-generation";
import { ITRADE_GENERATION_PLAN_BINDINGS, ITradeGenerationPlanBindings } from "./marketing-generation-plan.bridge";
import { ClientFilesService } from "../../files/client-files.service";
import { ITradeFixedAgentModelService } from "./model-execution/fixed-agent-model.service";
import { SystemKnowledgeController } from "./system-knowledge/controller";
import { SystemKnowledgeService } from "./system-knowledge/service";
import { SystemKnowledgeSourcesService } from "./system-knowledge/sources.service";
import { ITRADE_SYSTEM_KNOWLEDGE_OWNERS, ITRADE_SYSTEM_KNOWLEDGE_MODEL, ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL, type SystemKnowledgeChatModel, type SystemKnowledgeModelInput, type SystemKnowledgeOwners } from "./system-knowledge/ports";
import { SYSTEM_KNOWLEDGE_SPECIFICATION } from "./system-knowledge/prompt";
import { SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION } from "./system-knowledge/chat-prompt";
import { knowledgeChatInputPolicy } from "./model-execution/knowledge-chat-input-policy";

/** Config-only hosts can boot without identity secrets. Guards fail closed until the host enables AIJ identity. */
import { WebsiteBuilderController } from "./website-builder/controller";
import { WebsiteBuilderService } from "./website-builder/service";
import { websiteModelProvider } from "./website-builder/model";

@Module({
  imports: [PluginRuntimeAccessModule],
  controllers: [MemberBillingController, MemberBillingAdminController, WebsiteBuilderController, OperatingSummaryController, SystemKnowledgeController, EmailSettingsController, TradeNewsFeedController, TradeNewsSettingsController, CommunicationSettingsAdminController, CommunicationSettingsClientController, ChannelConnectionsAdminController, ChannelConnectionsClientController, LakehouseGovernanceController, EnterpriseAuditExportController, IndexedKnowledgeQuestionsController, MarketingPlanGenerationController, KnowledgeIndexController, MarketingPlanController, CatalogCorrectionsController, EnterpriseBusinessAuditController, TradePdfEvidenceController, BusinessSearchController, TradePdfImportController, AdminCampaignLeadsController, AdminCampaignLeadsDirectoryController, AdminAccessReviewController, AdminWorkspaceGrantsController, PluginSettingsController, PersonalPreferencesController, ITradePortalSettingsController, IndustryCatalogController, EnterpriseLedgerController, PdfKnowledgeController, SharedKnowledgeQuestionsController, TradeCollaborationController, KnowledgeSharingController, TradeNewsController, AdminModelOperationsController, MarketingCollaborationController, ITradeHealthController, ITradeAdminController, ITradeClientController, ITradeEnterpriseController, MarketingTasksController, TradeDocumentsController, MarketingGenerationController, TradeReportsController, ITradeAdminScopeController, MarketingLedgerController, TradeLedgerController, TradeRecognitionController, CampaignsController, CampaignReviewController, CampaignPublicationController, PublicCampaignController, LeadsController, PublicLeadsController, EnterpriseKnowledgeController, EnterpriseKnowledgeRuntimeController, TradeAnalysisController, BusinessOverviewController, BusinessQuestionsController, AnalysisDecisionsController],
  providers: [MemberBillingService, WebsiteBuilderService, websiteModelProvider, OperatingSummaryService, OperatingCalendarService, TradeNewsFeedService, LakehouseGovernanceService, { provide: ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY, useFactory: () => new SqlLakehouseGovernanceRepository() }, BusinessSearchService, AdminAccessReviewService, AdminAccessReviewExceptionFilter,
    KnowledgeIndexService, MarketingPlanService,
    SystemKnowledgeService, SystemKnowledgeSourcesService,
    { provide: ITRADE_SYSTEM_KNOWLEDGE_OWNERS,
      inject: [ModuleRef, CampaignsService, LeadsService, BusinessQuestionsService, EnterpriseKnowledgeService, "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", ConfigService],
      useFactory: (modules: ModuleRef, campaigns: CampaignsService, leads: LeadsService, questions: BusinessQuestionsService,
        knowledge: EnterpriseKnowledgeService, knowledgeOwner: ITradeKnowledgeOwnerBridge, config: ConfigService): SystemKnowledgeOwners => ({
        fileProjectId: () => config.getOrThrow<string>("projectId"),
        files: { list: (...args) => modules.get(ClientFilesService, { strict: false }).list(...args) },
        campaigns, leads, questions, knowledge, knowledgeOwner,
      }) },
    { provide: ITRADE_SYSTEM_KNOWLEDGE_MODEL, inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
        new ITradeFixedAgentModelService<SystemKnowledgeModelInput>(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins, SYSTEM_KNOWLEDGE_SPECIFICATION) },
    { provide: ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL, inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService): SystemKnowledgeChatModel =>
        new ITradeFixedAgentModelService<Parameters<SystemKnowledgeChatModel["submit"]>[1]>(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submitFixedAgent(member, workspace, agent, input, knowledgeChatInputPolicy, correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins, SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION) },
    IndexedKnowledgeQuestionsService, MarketingPlanGenerationService,
    { provide: ITradeIndexedKnowledgeQuestionsOwner, inject: ["ITRADE_BUSINESS_ACCESS", KnowledgeIndexService, "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", EnterpriseKnowledgeRuntimeService],
      useFactory: (access: BusinessAccessPort, indexes: KnowledgeIndexService, knowledge: ITradeKnowledgeOwnerBridge, runtime: EnterpriseKnowledgeRuntimeService) =>
        new ITradeIndexedKnowledgeQuestionsOwner(access, indexes, knowledge, runtime) },
    { provide: ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER, useExisting: ITradeIndexedKnowledgeQuestionsOwner },
    { provide: "ITRADE_INDEXED_KNOWLEDGE_SOURCE_RESOLVER", useExisting: ITradeIndexedKnowledgeQuestionsOwner },
    { provide: ITRADE_GENERATION_PLAN_BINDINGS, inject: [MarketingPlanService], useFactory: (plans: MarketingPlanService) => new ITradeGenerationPlanBindings(plans) },
    { provide: ITRADE_PLAN_GENERATION_OWNER, useExisting: MarketingGenerationService },
    { provide: ITRADE_KNOWLEDGE_INDEX_REPOSITORY, useFactory: () => new SqlKnowledgeIndexRepository() },
    { provide: ITRADE_MARKETING_PLAN_STORE, useFactory: () => new MarketingPlanRepository() },
    { provide: ITradeSavedKnowledgeSources, inject: ["ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", SqlKnowledgeSharingRepository, ModuleRef, ConfigService],
      useFactory: (owner: ITradeKnowledgeOwnerBridge, publications: SqlKnowledgeSharingRepository, modules: ModuleRef, config: ConfigService) =>
        new ITradeSavedKnowledgeSources(owner, publications, {
          permissionsInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(...args),
          assertWritePermissionInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(...args),
        }, () => config.getOrThrow<string>("projectId")) },
    { provide: ITRADE_KNOWLEDGE_INDEX_SOURCES, inject: [ITradeSavedKnowledgeSources, "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", ModuleRef],
      useFactory: (saved: ITradeSavedKnowledgeSources, owner: ITradeKnowledgeOwnerBridge, modules: ModuleRef) =>
        new ITradeKnowledgeIndexSources(saved, owner, {
          permissionsInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(...args),
          assertWritePermissionInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(...args),
        }) },
    { provide: ITRADE_MARKETING_PLAN_SOURCES, inject: [ITradeSavedKnowledgeSources, ModuleRef],
      useFactory: (saved: ITradeSavedKnowledgeSources, modules: ModuleRef) => new ITradeMarketingPlanSources(saved, {
        permissionsInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(...args),
      }) },
    { provide: ITRADE_MARKETING_PLAN_MODEL, inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) => new ITradeMarketingPlanModelService(prisma, {
        submit: (member, workspace, agent, input, cid) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, cid),
        read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
      }, plugins) },
    EnterpriseBusinessAuditService,
    EnterpriseAuditExportService,
    { provide: ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER, inject: ["ITRADE_ADMIN_BUSINESS_ACCESS", ModuleRef],
      useFactory: (access: ITradeAdminBusinessAccess, modules: ModuleRef) =>
        new ITradeEnterpriseAuditExportOwner(access, () => modules.get(AuditQueryService, { strict: false })) },
    { provide: ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER, inject: ["ITRADE_ADMIN_BUSINESS_ACCESS", ModuleRef],
      useFactory: (access: ITradeAdminBusinessAccess, modules: ModuleRef) =>
        new ITradeEnterpriseBusinessAuditOwner(access, () => modules.get(AuditQueryService, { strict: false })) },
    TradePdfEvidenceService,
    { provide: ITRADE_TRADE_PDF_EVIDENCE_OWNER, inject: ["ITRADE_BUSINESS_ACCESS", TradeReportsService, ITRADE_TRADE_PDF_OWNER, TradeDocumentsService],
      useFactory: (access: BusinessAccessPort, reports: TradeReportsService, pdf: ITradeTradePdfOwner, documents: TradeDocumentsService) =>
        new ITradeTradePdfEvidenceOwner(access, reports, pdf, documents) },
    { provide: ITRADE_BUSINESS_SEARCH_OWNERS, useValue: {
      visibility: (scope: BusinessScope, kind: BusinessSearchKind) => kind === "marketing-task"
        ? marketingTaskVisibility(scope) : tradeDocumentVisibility(scope),
    } },
    TradePdfImportService, AdminCampaignLeadsService,
    { provide: ITRADE_ADMIN_PUBLICATION_VALIDITY, inject: [CampaignPublicationService],
      useFactory: (owner: CampaignPublicationService) => new ITradeAdminPublicationValidity(owner) },
    { provide: ITRADE_TRADE_PDF_OWNER, inject: ["ITRADE_BUSINESS_ACCESS", ITradeBusinessFiles, TradeDocumentsService, ConfigService, ModuleRef],
      useFactory: (access: BusinessAccessPort, files: ITradeBusinessFiles, documents: TradeDocumentsService, config: ConfigService, modules: ModuleRef) =>
        new ITradeTradePdfOwner(access, files, documents, { webUrl: () => config.getOrThrow<string>("webUrl"),
          fileProjectId: () => config.getOrThrow<string>("projectId"), assertOperate: scope =>
            modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(scope.tx, scope.memberId,
              scope.workspaceId, "plugin.ai-itrade.enterprise.operate") }) },
    { provide: ITradeAdminAccessReviewOwner, inject: [PrismaService, ModuleRef, ConfigService, PluginRuntimeAccessService, AuditProjectContext],
      useFactory: (prisma: PrismaService, modules: ModuleRef, config: ConfigService, plugins: PluginRuntimeAccessService, projects: AuditProjectContext) =>
        new ITradeAdminAccessReviewOwner(prisma, modules, config, plugins, projects) },
    { provide: ADMIN_ACCESS_REVIEW_ACCESS, useExisting: ITradeAdminAccessReviewOwner },
    { provide: ADMIN_ACCESS_REVIEW_GRANTS, useExisting: ITradeAdminAccessReviewOwner },
    { provide: AdminWorkspaceGrantsService, inject: [ITradeAdminAccessReviewOwner], useFactory: (owner: ITradeAdminAccessReviewOwner) => ({
      list: (...args: Parameters<AdminWorkspaceGrantsService["list"]>) => owner.originalGrantWriter().list(...args),
      update: (...args: Parameters<AdminWorkspaceGrantsService["update"]>) => owner.originalGrantWriter().update(...args),
    }) },
    PluginSettingsService, EmailSettingsService, CommunicationSettingsService,
    ChannelConnectionsService, ChannelConnectionsRepository,
    PersonalPreferencesService, PersonalPreferencesRepository,
    { provide: EmailSettingsOwner, inject: [ModuleRef], useFactory: (modules: ModuleRef) => ({
      read: (...args: Parameters<ConfigurationService["readITradeEmailSettings"]>) => modules.get(ConfigurationService, { strict: false }).readITradeEmailSettings(...args),
      save: (...args: Parameters<ConfigurationService["saveITradeEmailSettings"]>) => modules.get(ConfigurationService, { strict: false }).saveITradeEmailSettings(...args),
    }) },
    { provide: ITRADE_COMMUNICATION_SETTINGS_OWNER, inject: [ModuleRef], useFactory: (modules: ModuleRef) => ({
      read: (request: Parameters<ConfigurationService["readITradeCommunicationSettings"]>[0]) => modules.get(ConfigurationService, { strict: false }).readITradeCommunicationSettings(request),
      save: (...args: Parameters<ConfigurationService["saveITradeCommunicationSettings"]>) => modules.get(ConfigurationService, { strict: false }).saveITradeCommunicationSettings(...args),
      readInTransaction: (...args: Parameters<ConfigurationService["readITradeCommunicationSettingsInTransaction"]>) => modules.get(ConfigurationService, { strict: false }).readITradeCommunicationSettingsInTransaction(...args),
    }) },
    { provide: ITRADE_PLUGIN_SETTINGS_OWNER, inject: [ModuleRef], useFactory: (modules: ModuleRef) => ({
      read: (request: Parameters<ConfigurationService["readITradePortalSettings"]>[0]) => modules.get(ConfigurationService, { strict: false }).readITradePortalSettings(request),
      save: (...args: Parameters<ConfigurationService["saveITradePortalSettings"]>) => modules.get(ConfigurationService, { strict: false }).saveITradePortalSettings(...args),
    }) },
    { provide: ITRADE_PERSONAL_PREFERENCES_ACCESS, inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) => new ITradePersonalPreferencesAccess(prisma, {
        assertSessionInTransaction: (...args) => modules.get(ClientAuthService, { strict: false }).assertSessionInTransaction(...args),
      }, plugins, { readITradePortalSettingsInTransaction: (...args) => modules.get(ConfigurationService, { strict: false }).readITradePortalSettingsInTransaction(...args) }) },
    CatalogCorrectionsService,
    { provide: ITRADE_CATALOG_CORRECTIONS_REPOSITORY, useFactory: () => new SqlCatalogCorrectionsRepository() },
    IndustryCatalogService,
    { provide: ITRADE_INDUSTRY_CATALOG_OWNER, useExisting: "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER" },
    { provide: ITRADE_INDUSTRY_CATALOG_PARSER, useValue: { parseRows: parseKnowledgeCsvRows } },
    { provide: ITRADE_INDUSTRY_CATALOG_REPOSITORY, useFactory: () => new SqlIndustryCatalogRepository() },
    PdfKnowledgeService, PdfKnowledgeParser, SharedKnowledgeQuestionsService, TradeCollaborationService, KnowledgeSharingService, SqlKnowledgeSharingRepository, TradeNewsService, AdminModelOperationsService, MarketingCollaborationService, ITradeHostService, ITradeAdminGuard, ITradeClientGuard, ITradeEnterpriseClientGuard, ITradePrivateGuard, ITradeEnterpriseRepository, ITradeEnterpriseService, MarketingTasksService, TradeDocumentsService, MarketingGenerationService, TradeReportsService, ITradeBusinessFiles,
    AuditProjectContext, AdminLedgerService, TradeRecognitionService, CampaignsService, CampaignReviewService, TradeAnalysisService, BusinessOverviewService, BusinessQuestionsService, ITradeQuestionSnapshotService,
    CampaignPublicationService, LeadsService, EnterpriseKnowledgeService, EnterpriseKnowledgeRuntimeService,
    EnterpriseLedgerService, EnterpriseLedgerEntryGuard, EnterpriseLedgerExceptionFilter,
    { provide: ENTERPRISE_LEDGER_ACCESS,
      inject: [PrismaService, ModuleRef, ConfigService, PluginRuntimeAccessService, AuditProjectContext],
      useFactory: (prisma: PrismaService, modules: ModuleRef, config: ConfigService, plugins: PluginRuntimeAccessService, projects: AuditProjectContext) => {
        let original: AdminWorkspaceAccessService | undefined;
        const owner = () => original ??= new AdminWorkspaceAccessService(prisma,
          modules.get(ManagementAccessService, { strict: false }), modules.get(PermissionsService, { strict: false }),
          modules.get(AuthService, { strict: false }), config, modules.get(WorkspaceContextService, { strict: false }), projects);
        return new FoundationEnterpriseLedgerAccess(prisma, {
          run: (...args) => owner().run(...args), scope: (...args) => owner().scope(...args),
          assertInTransaction: (...args) => owner().assertInTransaction(...args),
          assertOrganizationWorkspacesInTransaction: (...args) => owner().assertOrganizationWorkspacesInTransaction(...args),
        }, plugins);
      } },
    { provide: "ITRADE_PDF_KNOWLEDGE_OWNER", inject: ["ITRADE_BUSINESS_ACCESS", "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", ITradeBusinessFiles, ConfigService],
      useFactory: (access: ITradeBusinessAccessService, owner: ITradeKnowledgeOwnerBridge, files: ITradeBusinessFiles, config: ConfigService) =>
        new ITradePdfKnowledgeOwner(access, owner, files, () => config.getOrThrow<string>("projectId")) },
    { provide: "ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER", inject: ["ITRADE_BUSINESS_ACCESS", "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", EnterpriseKnowledgeRuntimeService, SqlKnowledgeSharingRepository, KnowledgeSharingService, ModuleRef],
      useFactory: (access: ITradeBusinessAccessService, owner: ITradeKnowledgeOwnerBridge, runtime: EnterpriseKnowledgeRuntimeService, repository: SqlKnowledgeSharingRepository, sharing: KnowledgeSharingService, modules: ModuleRef) =>
        new ITradeSharedKnowledgeQuestionsOwner(access, owner, runtime, repository, sharing, {
          permissionsInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(...args),
        }) },
    { provide: "ITRADE_KNOWLEDGE_SHARING_REPOSITORY", useExisting: SqlKnowledgeSharingRepository },
    { provide: "ITRADE_KNOWLEDGE_SHARING_ACCESS", inject: ["ITRADE_BUSINESS_ACCESS", ModuleRef, "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER"],
      useFactory: (access: ITradeBusinessAccessService, modules: ModuleRef, owner: ITradeKnowledgeOwnerBridge) => new ITradeKnowledgeSharingAccess(access, {
        permissionsInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(...args),
      }, () => owner.assertAvailable()) },
    { provide: "ITRADE_ORIGINAL_KNOWLEDGE_SOURCE", inject: ["ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", SqlKnowledgeSharingRepository],
      useFactory: (owner: ITradeKnowledgeOwnerBridge, repository: SqlKnowledgeSharingRepository) => new ITradeOriginalSharingSources(owner, repository) },
    { provide: "ITRADE_TRADE_NEWS_OWNER", inject: ["ITRADE_BUSINESS_ACCESS", "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", EnterpriseKnowledgeRuntimeService],
      useFactory: (access: ITradeBusinessAccessService, owner: ITradeKnowledgeOwnerBridge, runtime: EnterpriseKnowledgeRuntimeService) =>
        new ITradeTradeNewsOwnerBridge(access, owner, runtime) },
    { provide: "ITRADE_ADMIN_MODEL_OPERATIONS_OWNER", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService, "ITRADE_ADMIN_BUSINESS_ACCESS"],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService, business: ITradeAdminBusinessAccess) =>
        new ITradeAdminModelOwnerBridge(new AiCenterAdministrativeReadOwner(prisma, {
          database: operation => modules.get(ManagementAccessService, { strict: false }).database(operation),
        }, { authorizeInTransaction: (...args) => modules.get(PermissionsService, { strict: false }).authorizeInTransaction(...args) }, {
          assertSessionInTransaction: (...args) => modules.get(AuthService, { strict: false }).assertSessionInTransaction(...args),
        }, plugins), business) },
    { provide: "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER", inject: [ModuleRef], useFactory: (modules: ModuleRef) => new ITradeKnowledgeOwnerBridge(modules) },
    { provide: "ITRADE_KNOWLEDGE_RUNTIME_OWNER", useExisting: "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER" },
    { provide: "ITRADE_KNOWLEDGE_RUNTIME_MODEL", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) => new ITradeEnterpriseKnowledgeModelService(prisma, {
        submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
        read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
      }, plugins) },
    { provide: "ITRADE_CAMPAIGN_PUBLICATION_REVIEW", useExisting: CampaignReviewService },
    { provide: "ITRADE_PUBLISHED_CAMPAIGN", useExisting: CampaignPublicationService },
    { provide: "ITRADE_PUBLIC_CAMPAIGN_ACCESS", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) => new ITradePublicCampaignAccess(prisma, plugins, {
        assertWritePermissionInTransaction: (...args) => modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(...args),
      }) },
    { provide: "ITRADE_LEAD_RATE_LIMIT", inject: [ModuleRef], useFactory: (modules: ModuleRef) => ({
      assertAllowed: (request: PublicLeadRequest & { ip?: string; params?: { slug?: string }; socket?: { remoteAddress?: string } }) =>
        modules.get(ClientAuthService, { strict: false }).assertPublicLeadRateLimit({ ip: request.ip ?? request.socket?.remoteAddress ?? "unavailable",
          slug: request.params?.slug ?? "", correlationId: request.correlationId }),
    }) },
    { provide: "ITRADE_QUESTION_SNAPSHOT", useExisting: ITradeQuestionSnapshotService },
    {
      provide: "ITRADE_BUSINESS_QUESTION_MODEL", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
        new ITradeBusinessQuestionModelService(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins),
    },
    { provide: "ITRADE_ANALYSIS_REPORT_READER", useExisting: TradeAnalysisService },
    { provide: "ITRADE_ANALYSIS_DECISION_MODEL", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
        new ITradeAnalysisDecisionModelService(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins) },
    { provide: "ITRADE_TRADE_DOCUMENT_WRITER", useExisting: TradeDocumentsService },
    {
      provide: "ITRADE_TRADE_ANALYSIS_MODEL", inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
        new ITradeAnalysisDocumentModelService(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submitFixedAgent(member, workspace, agent, input, tradeFixedInputPolicy(agent), correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins),
    },
    {
      provide: "ITRADE_RECOGNITION_NOTIFIER", inject: [ModuleRef, ConfigService],
      useFactory: (modules: ModuleRef, config: ConfigService) => ({
        request: async (scope: BusinessScope, recognitionId: string, correlationId?: string) => {
          if (config.get<string>("AI_ITRADE_IN_APP_TASK_NOTICES_ENABLED") !== "true") return;
          const key = "itrade:recognition-reviewed:" + recognitionId;
          await modules.get(NotificationDeliveryService, { strict: false }).requestDelivery(scope.tx,
            { channelType: "in_app", contentType: "text", recipientId: scope.memberId, messageId: key, ...IN_APP_TASK_NOTICE }, key, correlationId);
        },
      }),
    },
    {
      provide: "ITRADE_TRADE_MODEL",
      inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
      useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
        new ITradeTradeDocumentModelService(prisma, {
          submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submitFixedAgent(member, workspace, agent, input, tradeFixedInputPolicy(agent), correlationId),
          read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
        }, plugins),
    },
    {
      provide: "ITRADE_ADMIN_BUSINESS_ACCESS",
      inject: [PrismaService, ModuleRef, ConfigService, PluginRuntimeAccessService, AuditProjectContext],
      useFactory: (prisma: PrismaService, modules: ModuleRef, config: ConfigService, plugins: PluginRuntimeAccessService, projects: AuditProjectContext) => {
        // Resolve the original identity owners only for a protected Admin request, preserving config-only hosts.
        let original: AdminWorkspaceAccessService | undefined;
        const owner = () => original ??= new AdminWorkspaceAccessService(prisma,
          modules.get(ManagementAccessService, { strict: false }), modules.get(PermissionsService, { strict: false }),
          modules.get(AuthService, { strict: false }), config, modules.get(WorkspaceContextService, { strict: false }), projects);
        return new ITradeAdminBusinessAccess(prisma, {
          run: (...args) => owner().run(...args), scope: (...args) => owner().scope(...args),
          assertInTransaction: (...args) => owner().assertInTransaction(...args),
          assertOrganizationWorkspacesInTransaction: (...args) => owner().assertOrganizationWorkspacesInTransaction(...args),
        }, plugins, { authorizeInTransaction: (...args) => modules.get(PermissionsService, { strict: false }).authorizeInTransaction(...args) });
      },
    },
    { provide: "ITRADE_BUSINESS_FILES", useExisting: ITradeBusinessFiles }, {
    provide: "ITRADE_MARKETING_MODEL",
    inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
    useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
      new ITradeMarketingModelService(prisma, {
        submit: (member, workspace, agent, input, correlationId) => modules.get(AiCenterRunService, { strict: false }).submit(member, workspace, agent, input, correlationId),
        read: (member, workspace, id) => modules.get(AiCenterRunService, { strict: false }).read(member, workspace, id),
      }, plugins),
  }, {
    provide: "ITRADE_BUSINESS_ACCESS",
    inject: [PrismaService, ModuleRef, PluginRuntimeAccessService],
    useFactory: (prisma: PrismaService, modules: ModuleRef, plugins: PluginRuntimeAccessService) =>
      new ITradeBusinessAccessService(prisma, {
        assertSessionInTransaction: (tx, claims) => modules.get(ClientAuthService, { strict: false }).assertSessionInTransaction(tx, claims),
      }, {
        assertWritePermissionInTransaction: (tx, member, workspace, permission) =>
          modules.get(WorkspaceContextService, { strict: false }).assertWritePermissionInTransaction(tx, member, workspace, permission),
      }, plugins),
  }]
})
export class ITradeRuntimeModule {}
