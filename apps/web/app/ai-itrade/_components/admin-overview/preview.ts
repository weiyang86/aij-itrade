import type { ITradeProjectOverview } from "@aij/contracts";
import { overviewContextKey } from "./model";
import type { ITradeAdminOverviewDisplay, ITradeAdminOverviewProps } from "./model";

/** Synthetic fixture only. Never merge into a real host response or infer authorization from it. */
export const syntheticAdminOverviewFixture: ITradeProjectOverview = {
  project: { id: "test-project", name: "AI-iTrade 国际数字贸易智脑平台（测试）" },
  plugin: { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" },
  currentScope: { kind: "project", id: "test-project", name: "合成测试项目范围", role: "", permissions: [] },
  availableInterfaces: [],
};
export const syntheticAdminOverviewPreviewModel: ITradeAdminOverviewDisplay = {
  contextKey: overviewContextKey(syntheticAdminOverviewFixture, "synthetic-preview-v1"),
  provenance: "synthetic-preview", visibility: "project",
  identityDisplay: "项目管理员（合成测试身份）", environmentLabel: "主环境（测试预览）",
  stats: { enabledAccounts: 12, enterpriseSamples: 4, pendingReviews: 3, enabledChannels: 2 },
  businessCounts: { marketingTasks: 16, campaignLeads: 8, tradeDocuments: 6, analysisRuns: 5, channelEvents: 9 },
  authorizedEnterpriseRows: [
    { id: "test-enterprise-1", name: "合成测试企业一", view: true, operate: true, export: false },
    { id: "test-enterprise-2", name: "合成测试企业二", view: true, operate: false, export: false },
  ],
  recentOperations: [
    { id: "TEST-003", event: "更新项目配置", actor: "测试管理员", occurredAtLabel: "2026/11/27 14:30（测试）", status: "成功", tone: "success" },
    { id: "TEST-002", event: "提交业务审核", actor: "测试运营人员", occurredAtLabel: "2026/11/27 14:20（测试）", status: "待审核", tone: "pending" },
    { id: "TEST-001", event: "渠道联调记录", actor: "测试管理员", occurredAtLabel: "2026/11/27 14:10（测试）", status: "失败", tone: "failure" },
  ],
  // A visual preview grants no live actions. The host must opt in with real authorization.
  hostFilteredActions: [],
};
export const syntheticAdminOverviewPreviewProps: ITradeAdminOverviewProps = {
  loading: false, error: null, data: syntheticAdminOverviewFixture,
  contextRevision: "synthetic-preview-v1", display: syntheticAdminOverviewPreviewModel,
  correlationId: "TEST-PREVIEW-ONLY",
};
