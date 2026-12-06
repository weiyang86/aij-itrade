import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../..");
require("ts-node").register({ project: resolve(here, "../marketing-workbench/tsconfig.json"), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { MarketingWorkbench } = require("../marketing-workbench/marketing-workbench.tsx");
const { MarketingConversationView } = require("./conversation.tsx");
const { MarketingPlanTabs } = require("./plan-tabs.tsx");
const { MarketingJourneyPanel } = require("./journey-panel.tsx");
const { marketingJourney } = require("./journey.ts");
const { MarketingChannelDialogBody, createMarketingChannelController } = require("./channel-workspace.tsx");
const { MarketingPlanView } = require("../marketing-plan/panel.tsx");
const { createMarketingPlanController } = require("../marketing-plan/state.ts");
const { TradeWorkbench } = require("../trade-workbench/trade-workbench.tsx");
const { TradeDocumentIntroduction } = require("../trade-workbench/document-introduction.tsx");
const { TradePdfImportView } = require("../trade-pdf-import/panel.tsx");
const { createTradePdfController } = require("../trade-pdf-import/state.ts");
const { AnalysisView } = require("../trade-workbench/trade-analysis/panel.tsx");
const { createAnalysisController } = require("../trade-workbench/trade-analysis/state.ts");
const { AiProgress } = require("../ai-progress/ai-progress.tsx");
const { FileUploadProgress } = require("../ai-progress/file-upload-progress.tsx");
const { LeadManagementView } = require("../leads/lead-management-panel.tsx");
const { createLeadController } = require("../leads/state.ts");
const { CampaignReviewView } = require("../campaign-review/campaign-review.tsx");
const { createCampaignReviewController } = require("../campaign-review/campaign-review-state.ts");
const { DirectPublicationView } = require("../campaign-publication/direct-publication-panel.tsx");
const { createDirectPublicationController } = require("../campaign-publication/direct-state.ts");
const { HandoverView } = require("../marketing-collaboration/handover-panel.tsx");
const { createHandoverController } = require("../marketing-collaboration/handover-state.ts");
const { RecognitionStatus } = require("../trade-workbench/recognition-panel.tsx");
const locales = ["zh", "en", "id", "th", "vi"];
const original = "原文保持：方案已保存", company = "企业保持中文", product = "产品保持中文", fileName = "原文件保持中文.pdf";
const draft = { enterpriseId: "enterprise-A", product, markets: ["东南亚"], countries: ["越南"], languages: ["中文"], goal: "获取潜在客户询盘",
  brief: { version: "marketing-brief/v1", audience: original, sellingPoints: original, channels: ["wechat"], conversation: [{ field: "audience", text: original }] } };
const enterprise = { id: draft.enterpriseId, name: company, canEdit: true, canExport: true };
const time = "2026-12-05T00:00:00Z";
const task = { id: "task-A", enterpriseId: draft.enterpriseId, ownerMemberId: "member-A", revision: 3, draft, step: 2, synthetic: true, createdAt: time, updatedAt: time };
const permissions = { view: true, operate: true, export: true };
const render = (locale, Component, props) => renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(Component, props)));
const escape = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
function assertLocalized(html, locale, data = []) {
  if (locale === "zh") return;
  for (const value of [original, company, product, fileName, ...draft.markets, ...draft.countries, ...draft.languages, draft.goal, ...data].sort((a, b) => b.length - a.length)) html = html.replaceAll(escape(value), "");
  assert.doesNotMatch(html.replaceAll(/<[^>]*>/g, ""), /[\u3400-\u9fff]/, `${locale} static UI must be localized`);
}
function strings(value) { return typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : []; }

test("B45 every owned message has four real translations with exact interpolation parameters", () => {
  const directories = ["marketing-experience", "marketing-plan", "marketing-plan-generation", "marketing-workbench", "marketing-result-compare", "marketing-collaboration", "campaign-workbench", "campaign-publication", "campaign-review", "leads", "trade-workbench", "trade-workbench/trade-analysis", "trade-pdf-import", "trade-version-compare", "trade-collaboration", "ai-progress"];
  const parameters = text => [...text.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]).sort();
  for (const directory of directories) {
    const { messages } = require(resolve(here, "..", directory, "messages.ts"));
    assert.ok(Object.keys(messages).length > 0, directory);
    for (const [source, translations] of Object.entries(messages)) {
      assert.equal(translations.length, 4);
      for (const text of translations) { assert.ok(text.trim()); assert.doesNotMatch(text, /[\u3400-\u9fff]/); assert.deepEqual(parameters(text), parameters(source), source); }
      assert.equal(businessText("zh", messages, source), source, "default Chinese remains source text");
    }
    for (const locale of locales) assert.equal(businessText(locale, messages, "{name}", { name: original }), original);
  }
});

test("B45 original dynamic UI notices translate without mutating versions, request IDs or stored text", () => {
  const cases = {
    "marketing-plan": ["已保存新方案版本 17。人工审阅不代表发布批准。", "已导出已保存方案版本 17，不包含未保存输入。"],
    "marketing-workbench": ["已保存结果版本 17。", "已复制已保存结果版本 17；未保存输入不包含在导出中。", "已导出已保存结果版本 17；未保存输入不包含在导出中。", "已载入保存版本 17。", "已保存，版本 17。没有新的内容修改。", "已将版本 17 的输入恢复到编辑区；保存后才会创建新版本。", "已载入版本 17；内容与当前已保存任务相同，无需再次保存。", "已导出已保存版本 17 的 JSON 快照。"],
    "marketing-result-compare": ["已保存为服务器新版本 17，历史版本保持不变。", "已导出服务器保存版本 17，未保存草稿不包含在内。"],
    "campaign-workbench": ["已重读最新保存版本 17；当前输入已保留，请核对后保存。", "已保存活动版本 17。"],
    "leads": ["已读取版本 17，输入已保留；请核对后保存。", "当前身份无权执行此操作。 关联编号：request_17"],
    "trade-workbench": ["已保存 · 版本 17。可刷新列表后重新读取。", "版本 17 已载入本页人工草稿，尚未保存。保存后将新增版本。", "人工复核已保存为文档版本 17。AI 建议与人工值分别留存；可用原人工报告功能继续处理。", "文件已上传但未关联（file_17）。请保存到当前企业；文件未解析。", "1,017 字节"],
  };
  for (const [directory, examples] of Object.entries(cases)) {
    const { messages, uiStatus } = require(resolve(here, "..", directory, "messages.ts"));
    for (const locale of locales) for (const source of examples) {
      const result = uiStatus((key, values) => businessText(locale, messages, key, values), source);
      if (locale === "zh") assert.equal(result, source); else assert.doesNotMatch(result, /[\u3400-\u9fff]/);
      assert.ok(result.includes("17"), source);
      if (source.includes("request_17")) assert.ok(result.includes("request_17"));
      if (source.includes("file_17")) assert.ok(result.includes("file_17"));
    }
  }
});

test("B45 child views include UI reasons projected by the original upstream owners", () => {
  const reportMessages = require("../trade-workbench/messages.ts").messages;
  const { savedAnalysisMessage } = require("../trade-workbench/trade-analysis/saved-result.ts");
  const generationMessages = require("../marketing-workbench/messages.ts").messages;
  const { savedPlanSelectionBlockReason } = require("../marketing-plan-generation/model.ts");
  for (const locale of locales.filter(value => value !== "zh")) {
    for (const source of Object.values(savedAnalysisMessage)) assert.doesNotMatch(businessText(locale, reportMessages, source), /[\u3400-\u9fff]/);
    assert.doesNotMatch(businessText(locale, generationMessages, savedPlanSelectionBlockReason(null, task)), /[\u3400-\u9fff]/);
    for (const source of ["回第 2 步保存简报", "回第 2 步保存方案", "回第 2 步选择已保存方案"]) assert.doesNotMatch(businessText(locale, generationMessages, source), /[\u3400-\u9fff]/);
  }
});

for (const locale of locales) {
  test(`B45 ${locale} marketing steps 1–4, substeps 2.1–2.4, original answers and journey SSR`, () => {
    const navigation = { id: "stable-tabs", active: "answers", onChange() {} };
    for (const step of [1, 2, 3, 4]) {
      const html = render(locale, MarketingWorkbench, { enterprises: [enterprise], status: "ready", draft, step, selectedVersionId: null, onDraftChange() {}, onStepChange() {} });
      assertLocalized(html, locale); assert.ok(html.includes(product));
      const journey = marketingJourney({ step, taskSaved: true, sourceDirty: false, briefReady: true, planReady: true, resultReady: true,
        planDirty: false, copyDirty: false, pending: false, pendingReason: "", readOnly: false, canOpenPlan: true, canOpenContent: true, canNavigate: true });
      assertLocalized(render(locale, MarketingJourneyPanel, { journey, onContinue() {} }), locale);
    }
    assertLocalized(render(locale, MarketingPlanTabs, { navigation }), locale);
    const html = render(locale, MarketingConversationView, { draft, disabled: false, saved: true, saving: false, onChange() {}, onSave() {}, onEditBasics() {}, navigation, activeQuestion: 0, onActiveQuestionChange() {} });
    assert.ok(html.includes(original)); assertLocalized(html, locale);
  });
  test(`B45 ${locale} exact saved plan detail SSR preserves model copy and citations`, async () => {
    const samples = require(resolve(repository, "apps/api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts"));
    const detail = samples.MARKETING_PLAN_DETAIL_SAMPLE, row = detail.plan;
    const props = { api: { list: async () => samples.MARKETING_PLAN_PAGE_SAMPLE, sourceCandidates: async () => samples.MARKETING_PLAN_SOURCES_SAMPLE,
      detail: async () => detail }, sessionKey: "session-A", enterprise: { ...enterprise, id: row.enterpriseId }, task: { ...task, id: row.recordId, enterpriseId: row.enterpriseId, revision: row.sourceRevision },
      rights: { canView: true, canOperate: true, canExport: true, canExecute: true, canReadRun: true }, sourceDirty: false, sourceBusy: false };
    const controller = createMarketingPlanController(props); await controller.start();
    const before = JSON.stringify(controller.getSnapshot());
    const html = render(locale, MarketingPlanView, { props, controller, state: controller.getSnapshot() });
    assertLocalized(html, locale, strings(detail));
    for (const fact of detail.versions[0].content.observations) assert.ok(html.includes(escape(fact.quote)));
    assert.equal(JSON.stringify(controller.getSnapshot()), before); controller.dispose();
  });
  test(`B45 ${locale} channel dialog SSR preserves full copy for all channels`, async () => {
    const generation = { id: "generation-A", recordId: task.id, enterpriseId: task.enterpriseId, sourceRevision: 3, sourceIsCurrent: true,
      language: "中文", status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1", errorCode: null, createdAt: time, updatedAt: time };
    const version = { revision: 1, text: original, origin: "generated", actorMemberId: "member-A", runId: generation.runId, promptVersion: generation.promptVersion, createdAt: time };
    const controller = createMarketingChannelController(task, { api: { list: async () => ({ items: [generation], total: 1, page: 1, pageSize: 20 }), detail: async () => ({ generation, versions: [version] }) } }, true);
    await controller.start();
    for (const channel of ["wechat", "x", "youtube", "bilibili"]) {
      const html = render(locale, MarketingChannelDialogBody, { channel, task, state: controller.getSnapshot(), blocked: false, canExport: true,
        exportAvailable: true, copyAvailable: true, onSelect() {}, onExport() {}, onReload() {} });
      assert.ok(html.includes(original)); assertLocalized(html, locale);
    }
    controller.dispose();
  });
  test(`B45 ${locale} trade five steps, file overview, AI analysis and upload progress SSR`, () => {
    const document = { id: "doc-A", enterpriseId: enterprise.id, revision: 1, sourceMode: "file", file: { id: "file-A", originalName: fileName, mimeType: "application/pdf", size: 100, status: "active" },
      draft: { documentType: "contract", text: original, fields: [{ id: "field-A", label: original, value: original, provenance: "manual" }] }, synthetic: true, createdAt: time, updatedAt: time };
    for (const step of [1, 2, 3, 4, 5]) {
      const value = { inputMode: "text", selectedDocumentId: null, documents: [], textDraft: document.draft, step, resultTab: "original" };
      assertLocalized(render(locale, TradeWorkbench, { value, onChange() {}, persistence: { state: "saved", revision: 1 }, readOnly: false }), locale);
    }
    const introduction = render(locale, TradeDocumentIntroduction, { document });
    assert.ok(introduction.includes(fileName)); assert.ok(introduction.includes(original)); assertLocalized(introduction, locale);
    const api = { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }) };
    const controller = createAnalysisController({ api, document, enterpriseId: enterprise.id, access: { view: true, operate: true, execute: true, readRun: true } });
    assertLocalized(render(locale, AnalysisView, { document, enterprise, permissions, api, executeAllowed: true, readRunAllowed: true, controller, state: controller.getSnapshot() }), locale);
    assertLocalized(render(locale, AiProgress, { phase: "generating", completedStages: 2 }), locale);
    assertLocalized(render(locale, FileUploadProgress, { phase: "uploading", progress: { loaded: 37, total: 100 }, fileName, fileSize: 100 }), locale);
    controller.dispose();
  });
  test(`B45 ${locale} original PDF producer preview and history SSR`, async () => {
    const samples = JSON.parse(readFileSync(resolve(repository, "apps/api/src/plugins/ai-itrade/trade-pdf-import/contract-samples.json"), "utf8"));
    const api = { preview: async () => samples.preview, create: async () => samples.summary, list: async () => samples.list, read: async () => samples.summary, source: async () => samples.detail };
    const props = { api, enterprise: { id: samples.summary.enterpriseId, name: company }, identityKey: "identity-A", permissions };
    const controller = createTradePdfController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => "stable-request-A" });
    await controller.start(); controller.selectFile({ ...samples.summary.file, status: "active" }); await controller.extract();
    for (const activeTab of ["import", "history"]) assertLocalized(render(locale, TradePdfImportView, { props, controller, state: controller.getSnapshot(), activeTab }), locale, strings(samples));
    controller.dispose();
  });
  test(`B45 ${locale} leads, approval, publication, handover and stopped recognition SSR`, () => {
    const api = {}, rights = { ...permissions, publish: true, review: true };
    const leadProps = { api, sessionKey: "session-A", enterprise, permissions: rights, onExport() {} };
    const leads = createLeadController({ ...leadProps, enterpriseId: enterprise.id });
    assertLocalized(render(locale, LeadManagementView, { props: leadProps, state: leads.getSnapshot(), controller: leads }), locale);
    const lead = { id: "lead-A", contactName: original, email: "synthetic@example.invalid", company: "", phone: "", message: original,
      source: "manual", status: "new", revision: 1, createdAt: time, synthetic: true };
    const leadState = { ...leads.getSnapshot(), loaded: true, detail: { lead, changes: [] }, editor: { status: "new", note: original } };
    assertLocalized(render(locale, LeadManagementView, { props: leadProps, state: leadState, controller: leads }), locale);
    const reviewProps = { api, sessionKey: "session-A", enterprise: { ...enterprise, synthetic: true }, memberId: "member-A", permissions: rights };
    const review = createCampaignReviewController({ api, enterpriseId: enterprise.id, memberId: "member-A", permissions: rights });
    assertLocalized(render(locale, CampaignReviewView, { props: reviewProps, state: review.getSnapshot(), controller: review }), locale);
    const publicationProps = { ...leadProps, campaignsApi: api };
    const publication = createDirectPublicationController({ campaigns: api, api, enterpriseId: enterprise.id, canView: true, canOperate: true, canPublish: true });
    assertLocalized(render(locale, DirectPublicationView, { props: publicationProps, state: publication.getSnapshot(), controller: publication }), locale);
    const handover = createHandoverController({ api, enterpriseId: enterprise.id, recordId: task.id, canView: true, canOperate: true });
    const handoverState = { ...handover.getSnapshot(), selectedMemberId: "successor-A", members: [{ memberId: "successor-A", displayName: original }],
      snapshot: { title: original, canHandover: true, creator: { memberId: "creator-A", displayName: original }, responsible: { memberId: "owner-A", displayName: original }, history: [] } };
    assertLocalized(render(locale, HandoverView, { props: { ...reviewProps, task: { recordId: task.id } }, state: handoverState, controller: handover }), locale);
    for (const status of ["failed", "unknown", "queued", "running", "succeeded"]) {
      assertLocalized(render(locale, RecognitionStatus, { state: { error: null, uncertain: false, pending: null, detail: { recognition: { status, runId: "run-A", parseErrorCode: null }, suggestion: null } } }), locale);
    }
    leads.dispose(); review.dispose(); publication.dispose(); handover.dispose();
  });
}

test("B45 locale is absent from controller/effect/identity dependencies and public form remains unchanged", () => {
  for (const directory of ["marketing-plan", "marketing-plan-generation", "marketing-workbench", "marketing-experience", "trade-workbench", "trade-pdf-import", "campaign-publication", "campaign-workbench"]) {
    for (const file of readdirSync(resolve(here, "..", directory)).filter(name => name.endsWith(".tsx"))) {
      const source = readFileSync(resolve(here, "..", directory, file), "utf8");
      assert.doesNotMatch(source, /key=\{[^}]*locale/i);
      assert.doesNotMatch(source, /MutationObserver|translate\.google|translateText|document\.createTreeWalker/);
    }
  }
});
