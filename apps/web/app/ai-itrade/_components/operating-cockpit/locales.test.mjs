import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { detail as savedReport } from "../analysis-reports/test-fixtures.mjs";
import { snapshot, details } from "../business-overview-extension/test-fixtures.mjs";

import { require } from "./locales-runtime.mjs";
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { localizeMessage } = require("../business-overview/ui-text.ts");
const { metricDefinitions } = require("../business-overview/metric-text.ts");
const { OperatingCockpitView, OperatingCockpit } = require("./index.tsx");
const { createOperatingWorkspaceController } = require("../operating-workspace/state.ts");
const { AnalysisCockpitView } = require("../analysis-cockpit/cockpit.tsx");
const { SavedDecision } = require("../analysis-reports/reports.tsx");
const { EnterpriseKnowledgeView } = require("../enterprise-knowledge/panel.tsx");
const { createEnterpriseKnowledgeController } = require("../enterprise-knowledge/state.ts");
const { KnowledgeIndexView } = require("../knowledge-index/panel.tsx");
const { createKnowledgeIndexController } = require("../knowledge-index/state.ts");
const { LakehouseCockpitView } = require("../lakehouse-cockpit/cockpit.tsx");
const { createGovernanceController } = require("../lakehouse-cockpit/state.ts");
const { BusinessSearchView } = require("../business-search/panel.tsx");
const { createBusinessSearchController } = require("../business-search/state.ts");
const { CrossBorderCommunicationView } = require("../cross-border-communication/panel.tsx");
const { createCommunicationController } = require("../cross-border-communication/state.ts");
const { renderWithHooks } = await import("../business-overview/test-render.mjs");

const locales = ["zh", "en", "id", "th", "vi"];
const enterprise = { id: "enterprise-A", name: "经营概览", synthetic: true };
const permissions = { view: true, operate: true, query: true, manage: true, export: true };
const markup = (locale, Component, props) => renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(Component, props)));
const tableText = (module, source, locale, values) => businessText(locale, require(`../${module}/messages.ts`).messages, source, values).replaceAll("&", "&amp;");

test("real React SSR in five locales renders original controller unit-fixture facts, scope and guidance without changing the snapshot", async () => {
  const overview = snapshot(); overview.metrics = overview.metrics.map(m => ({ ...m, definition: metricDefinitions[m.id] }));
  let reads = 0;
  const api = { overview: async () => { reads++; return overview; }, details: async query => details(query, overview) };
  const controller = createOperatingWorkspaceController({ api, enterpriseId: enterprise.id, synthetic: true });
  await controller.start(); const state = controller.getSnapshot(), saved = JSON.stringify(state);
  const props = { api, enterprise, sessionKey: "session-A", displayName: "统计范围", navigationItems: [], operateAllowed: true, recentRecords: () => null };
  for (const locale of locales) {
    const html = markup(locale, OperatingCockpitView, { props, state, controller });
    for (const source of ["经营概览", "统计范围 ", "AI 经营建议", "统计口径", "时间：{value0} · 去重：{value1}"]) {
      const text = tableText("operating-cockpit", source, locale, { value0: overview.metrics[0].timeField, value1: overview.metrics[0].dedupKey });
      assert.ok(html.includes(text), `${locale}: ${source}`);
    }
    assert.ok(html.includes(`<strong>${enterprise.name}</strong>`), "enterprise name remains original even when it is a UI key");
    assert.ok(html.includes("统计范围"), "display name remains original");
    assert.ok(html.includes(tableText("operating-cockpit", metricDefinitions["marketing-tasks"], locale)));
    const analysis = markup(locale, AnalysisCockpitView, { props: { ...props, questions: null }, state, controller });
    for (const source of ["AI 分析决策", "当前业务事实", "当前统计范围与说明"])
      assert.ok(analysis.includes(tableText("analysis-cockpit", source, locale)), `${locale}: ${source}`);
    assert.equal(JSON.stringify(state), saved); assert.equal(controller.getSnapshot(), state);
  }
  assert.equal(reads, 1); controller.dispose();
});

test("saved report headings follow the fixed type in five locales while model narrative, source names and stored snapshots stay literal", () => {
  const detail = savedReport(); detail.question.title = "经营概览"; detail.answer.summary = "AI 经营建议";
  detail.answer.observations[0].text = "统计范围"; detail.snapshot.sources[0].title = "当前企业";
  const original = JSON.stringify(detail);
  for (const locale of locales) {
    const html = markup(locale, SavedDecision, { detail, enterpriseName: "企业知识共享" });
    assert.ok(html.includes(`<h2>${tableText("analysis-reports", "业务综合分析报告", locale)}</h2>`));
    for (const source of ["报告摘要", "重点发现", "AI 行动建议", "完整报告依据 · 八项统计、口径与来源"])
      assert.ok(html.includes(tableText("analysis-reports", source, locale)), `${locale}: ${source}`);
    for (const value of ["AI 经营建议", "统计范围", "当前企业", "企业知识共享"]) assert.ok(html.includes(value), `${locale}: original ${value}`);
  }
  assert.equal(JSON.stringify(detail), original);
});

test("enterprise catalog and draft fields retain original content while nested labels and known errors follow all locales", () => {
  const controller = createEnterpriseKnowledgeController({ api: {}, enterpriseId: enterprise.id, permissions });
  const props = { enterprise, sessionKey: "session-A", permissions, questionsEnabled: true, api: {} };
  const state = { ...controller.getSnapshot(), draft: { documentCode: "RAW-1", title: "经营概览", content: "AI 经营建议", status: "active" },
    error: "登录会话已变化，请重新登录。" };
  for (const locale of locales) {
    const html = markup(locale, EnterpriseKnowledgeView, { props, state, controller });
    for (const source of ["企业资料与来源问答", "资料编号", "资料正文", state.error])
      assert.ok(html.includes(tableText("enterprise-knowledge", source, locale)), `${locale}: ${source}`);
    assert.match(html, /value="经营概览"/); assert.match(html, />AI 经营建议<\/textarea>/);
  }
  assert.equal(controller.getSnapshot().draft, null); controller.dispose();
});

test("knowledge index detail steps and bounded dynamic notices translate without changing IDs or query input", () => {
  const controller = createKnowledgeIndexController({ api: {}, enterpriseId: enterprise.id, permissions });
  controller.edit("经营概览");
  const state = { ...controller.getSnapshot(), notice: "索引版本 17 已就绪，共 3 个实际分块。", error: "索引响应校验失败，请刷新重试。 代码：INDEX_INVALID · CID：synthetic-123" };
  const props = { enterprise, sessionKey: "session-A", permissions, api: {} };
  for (const locale of locales) {
    const html = markup(locale, KnowledgeIndexView, { props, state, controller });
    for (const source of ["知识索引与来源定位", "选择来源版本", "构建 / 重建所选版本", "检索资料内容"])
      assert.ok(html.includes(tableText("knowledge-index", source, locale)), `${locale}: ${source}`);
    assert.ok(html.includes("17")); assert.ok(html.includes("INDEX_INVALID")); assert.ok(html.includes("synthetic-123"));
    assert.match(html, /value="经营概览"/);
  }
  assert.equal(controller.getSnapshot().draft, "经营概览"); controller.dispose();
});

test("actual historical governance producer renders five-language rule descriptions and field lineage", async () => {
  const sample = JSON.parse(readFileSync(new URL("../lakehouse-cockpit/producer-sample.json", import.meta.url), "utf8"));
  const api = { read: async () => structuredClone(sample.before) };
  const controller = createGovernanceController({ api, enterpriseId: enterprise.id, permissions }); await controller.start();
  const state = controller.getSnapshot(), original = JSON.stringify(state);
  const props = { api, enterprise, sessionKey: "session-A", permissions };
  for (const locale of locales) {
    const html = markup(locale, LakehouseCockpitView, { props, state, controller });
    for (const source of ["数据湖仓", "引用来源缺失", "字段结构 · 逻辑定义", "来源编号与版本", "运行质量检查"])
      assert.ok(html.includes(tableText("lakehouse-cockpit", source, locale)), `${locale}: ${source}`);
    assert.ok(html.includes("source_ref")); assert.ok(html.includes("75.0"));
  }
  assert.equal(JSON.stringify(state), original); controller.dispose();
});

test("search and communication details follow five locales while raw inquiries, notes, statuses and selections persist", () => {
  const search = createBusinessSearchController({ api: {}, enterpriseId: enterprise.id, identityKey: "session-A" }); search.edit("经营概览");
  const leadController = createCommunicationController({ api: {}, enterpriseId: enterprise.id, permissions });
  const base = leadController.getSnapshot();
  const lead = { id: "lead-A", contactName: "经营概览", company: "统计范围", email: "synthetic@example.invalid", phone: "", message: "AI 经营建议",
    status: "new", note: "资料正文", revision: 7, synthetic: true, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", consentAt: null,
    sourceRecordId: "task-A", campaignId: "campaign-A", publicationId: "publication-A" };
  const state = { ...base, detail: { lead, changes: [] }, editor: { status: "new", note: "资料正文" } };
  for (const locale of locales) {
    const html = markup(locale, CrossBorderCommunicationView, { props: { enterprise, permissions }, state, controller: leadController });
    for (const source of ["访客询盘", "沟通草稿 / 跟进备注", "保存草稿与跟进"])
      assert.ok(html.includes(tableText("cross-border-communication", source, locale)), `${locale}: ${source}`);
    assert.ok(html.includes("AI 经营建议")); assert.ok(html.includes("资料正文"));
    assert.ok(html.includes('value="new"')); assert.equal(state.editor.note, "资料正文");
    const searchHtml = markup(locale, BusinessSearchView, { props: { enterpriseId: enterprise.id, identityKey: "session-A", api: {} }, state: search.getSnapshot(), controller: search });
    assert.ok(searchHtml.includes(tableText("business-search", "业务记录搜索", locale)));
  }
  search.dispose(); leadController.dispose();
});

test("locale is excluded from all private identity keys and owner lifecycle dependencies", () => {
  const props = { api: {}, enterprise, sessionKey: "session-A", displayName: "name", navigationItems: [], operateAllowed: true, recentRecords: () => null };
  const key = renderWithHooks(OperatingCockpit, props).key;
  assert.equal(renderWithHooks(OperatingCockpit, { ...props, locale: "vi" }).key, key);
  const directories = ["operating-cockpit", "operating-recent", "operating-workspace", "analysis-cockpit", "analysis-reports", "analysis-question-workspace", "analysis-decision", "business-overview", "business-overview-extension", "business-questions", "knowledge-portal", "enterprise-knowledge", "unified-knowledge", "system-knowledge", "knowledge-index", "indexed-knowledge-questions", "knowledge-sharing", "shared-knowledge-questions", "lakehouse-cockpit", "cross-border-communication", "communication-center", "business-search", "business-review-center", "trade-news", "trade-news-feed", "pdf-knowledge", "trade-pdf-evidence", "enterprise-workspace", "personal-files"];
  for (const dir of directories) {
    const messages = require(`../${dir}/messages.ts`).messages;
    for (const [source, row] of Object.entries(messages)) {
      assert.equal(row.length, 4); const args = [...source.matchAll(/\{([A-Za-z]\w*)\}/g)].map(v => v[1]).sort();
      for (const value of row) { assert.ok(value.trim()); assert.deepEqual([...value.matchAll(/\{([A-Za-z]\w*)\}/g)].map(v => v[1]).sort(), args, source); }
    }
    for (const file of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter(f => f.endsWith(".tsx"))) {
      const code = readFileSync(new URL(`../${dir}/${file}`, import.meta.url), "utf8");
      assert.doesNotMatch(code, /key=\{[^}]*\b(locale|uiLocale)\b/);
      assert.doesNotMatch(code, /\[[^\]\n]*\b(locale|uiLocale|t)\b[^\]\n]*\]\);/);
      assert.doesNotMatch(code, /MutationObserver|\.innerHTML\s*=|dangerouslySetInnerHTML/);
    }
  }
});

test("unknown errors and parameters stay literal; known notices retain code and correlation values", () => {
  const messages = require("../knowledge-index/messages.ts").messages;
  for (const locale of locales) {
    const t = (source, values) => businessText(locale, messages, source, values);
    assert.equal(localizeMessage(t, "用户原文：经营概览"), "用户原文：经营概览");
    assert.equal(localizeMessage(t, null), null);
    assert.ok(localizeMessage(t, "索引响应校验失败，请刷新重试。 代码：INVALID · CID：cid-123").includes("INVALID"));
    assert.ok(localizeMessage(t, "索引响应校验失败，请刷新重试。 代码：INVALID · CID：cid-123").includes("cid-123"));
    assert.equal(t("{value0} · 原文版本 {value1}", { value0: "经营概览", value1: 17 }).includes("经营概览"), true);
  }
});

test("all owned reachable page surfaces render all five locales through the original components", () => {
  const common = { enterprise: { ...enterprise, name: "Raw enterprise" }, enterpriseId: enterprise.id, sessionKey: "session-A", identityKey: "session-A", memberId: "member-A",
    identity: { projectId: "project-A", memberId: "member-A", sessionKey: "session-A" }, api: {}, permissions, executeAllowed: true, readRunAllowed: true,
    questionsEnabled: true, systemKnowledgeEnabled: true, displayName: "Raw user", currentUserLabel: "Raw user", contextKey: "session-A",
    overview: React.createElement("p", null, "Original overview slot"), questions: React.createElement("p", null, "Original question slot"),
    questionView: React.createElement("p", null, "Original question slot"), catalogView: null, indexView: null, correctionView: null,
    directory: { loading: true, error: null, data: null }, context: { loading: true, error: null, data: null },
    capabilities: { marketing: { read: true, operate: true, review: true }, knowledge: { read: true, operate: true, review: true } },
    canSave: true, onAsk: () => {}, navigationItems: [], recentRecords: () => null, snapshot: snapshot(),
  };
  const pages = [
    ["operating-cockpit/index.tsx", "OperatingCockpit"], ["operating-recent/index.tsx", "OperatingRecentRecords"], ["operating-workspace/operating-workspace.tsx", "OperatingWorkspace"],
    ["analysis-cockpit/cockpit.tsx", "AnalysisCockpit"], ["analysis-reports/reports.tsx", "AnalysisReports"],
    ["analysis-question-workspace/workspace.tsx", "AnalysisQuestionWorkspace"], ["analysis-decision/analysis-decision-workspace.tsx", "AnalysisDecisionWorkspace"],
    ["business-overview/business-overview.tsx", "BusinessOverview"], ["business-overview-extension/business-overview-v2.tsx", "BusinessOverviewV2"],
    ["business-questions/panel.tsx", "BusinessQuestionsPanel"], ["knowledge-portal/rag-knowledge-portal.tsx", "RagKnowledgePortal"],
    ["knowledge-portal/lakehouse-workspace.tsx", "LakehouseWorkspace"], ["enterprise-knowledge/panel.tsx", "EnterpriseKnowledgePanel"],
    ["unified-knowledge/panel.tsx", "UnifiedKnowledgePanel"], ["system-knowledge/panel.tsx", "SystemKnowledgePanel"],
    ["knowledge-index/panel.tsx", "KnowledgeIndexPanel"], ["indexed-knowledge-questions/panel.tsx", "IndexedKnowledgeQuestionsPanel"],
    ["knowledge-sharing/panel.tsx", "KnowledgeSharingPanel"], ["shared-knowledge-questions/panel.tsx", "SharedKnowledgeQuestionsPanel"],
    ["lakehouse-cockpit/cockpit.tsx", "LakehouseCockpit"], ["cross-border-communication/panel.tsx", "CrossBorderCommunication"],
    ["communication-center/panel.tsx", "CommunicationCenter"], ["business-search/panel.tsx", "BusinessSearchPanel"],
    ["business-review-center/panel.tsx", "BusinessReviewCenter"], ["trade-news/panel.tsx", "TradeNewsPanel"],
    ["trade-news-feed/panel.tsx", "TradeNewsFeedPanel"], ["pdf-knowledge/panel.tsx", "PdfKnowledgePanel"],
    ["trade-pdf-evidence/panel.tsx", "TradePdfEvidencePanel"], ["enterprise-workspace/enterprise-workspace.tsx", "EnterpriseWorkspace"],
    ["personal-files/personal-files-panel.tsx", "PersonalFilesPanel"],
  ];
  for (const [file, name] of pages) for (const locale of locales) {
    const Component = require(`../${file}`)[name];
    const html = markup(locale, Component, common);
    assert.ok(html.length > 30, `${name}: ${locale}`);
    if (locale !== "zh") assert.doesNotMatch(html, /[\u3400-\u9fff]/, `${name}: ${locale}: unexpected static Chinese`);
  }
});
