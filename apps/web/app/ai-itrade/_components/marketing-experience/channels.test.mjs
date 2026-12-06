import { captureRender } from "./locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { MarketingChannelSuggestions } = require("./channels.tsx");
const { MarketingChannelDialogBody, createMarketingChannelController } = require("./channel-workspace.tsx");
const { createMarketingGenerationController } = require("../marketing-workbench/marketing-generation-state.ts");
const { MarketingGenerationView } = require("../marketing-workbench/marketing-generation-panel.tsx");
const { MarketingOutputPreview } = require("../marketing-output/preview.tsx");
const { marketingChannelOutput, marketingOutputFile } = require("../marketing-output/render.ts");
const { createMarketingPlanGenerationApi } = require("../marketing-plan-generation/api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const draft = { enterpriseId: "enterprise-A", product: "合成布局设备", markets: ["东南亚"], countries: ["越南"], languages: ["中文"], goal: "获取潜在客户询盘" };
const task = { id: "task-A", enterpriseId: draft.enterpriseId, ownerMemberId: "member-A", revision: 3, draft, step: 4,
  synthetic: true, createdAt: "2026-12-05T00:00:00Z", updatedAt: "2026-12-05T00:00:00Z" };
const row = (patch = {}) => ({ id: "generation-A", recordId: task.id, enterpriseId: task.enterpriseId, sourceRevision: 3, sourceIsCurrent: true,
  language: "中文", status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1",
  errorCode: null, createdAt: task.createdAt, updatedAt: task.updatedAt, ...patch });
const version = (patch = {}) => ({ revision: 1, text: "合成保存标题\n\n真实保存字段 <script>alert(1)</script> & 引号\n" + "😀中文完整内容 ABC\n".repeat(90) + "唯一末尾保留标识",
  origin: "generated", actorMemberId: "member-A", runId: "run-A", promptVersion: "itrade-marketing-copy/v1", createdAt: task.createdAt, ...patch });
const snapshot = () => ({ format: "ai-itrade-marketing-result/v1", exportedAt: task.createdAt, generation: row(), source: { revision: task.revision, draft }, version: version() });
function fixture(patch = {}, options = {}) {
  const calls = [], delivered = [];
  const methods = { list: async (_e, _t, page) => ({ items: [row()], total: 1, page, pageSize: 20 }), detail: async () => ({ generation: row(), versions: [version()] }),
    exportVersion: async () => snapshot(), submit: async () => { throw new Error("Unexpected model call"); },
    save: async () => { throw new Error("Unexpected save"); }, refresh: async () => { throw new Error("Unexpected model refresh"); }, ...patch };
  const api = Object.fromEntries(Object.entries(methods).map(([key, fn]) => [key, (...args) => { calls.push([key, ...args]); return fn(...args); }]));
  const controller = createMarketingGenerationController({ api, task, canOperate: false, canExport: true, currentResultOnly: true,
    onOutputExport: (...args) => { delivered.push(args); }, ...options });
  return { controller, calls, delivered };
}
const request = (channel, representation = "text", action = "download") => ({ kind: "channel", channel, representation, action });
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
const text = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node)
  : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const button = (tree, label) => nodes(tree, node => node.type === "button" && text(node) === label)[0];
const body = (f, patch = {}) => ({ channel: "wechat", task, state: f.controller.getSnapshot(), blocked: false, canExport: true,
  exportAvailable: true, copyAvailable: true, onSelect() {}, onExport: value => f.controller.exportSelected(value), onReload() {}, onGoToResults() {}, ...patch });

test("each channel uses saved copy, preserves full source and provides a correctly sized escaped SVG", () => {
  const outputs = ["wechat", "x", "youtube", "bilibili"].map(channel => marketingChannelOutput(version(), "中文", channel));
  assert.equal(outputs[0].text, version().text);
  assert.equal(outputs[1].sections.map(section => section.text).join(""), version().text);
  assert.ok(outputs[1].sections.every(section => Array.from(section.text).length <= 240));
  assert.deepEqual(outputs.map(output => [output.width, output.height]), [[1080, 1350], [1280, 720], [1280, 720], [1200, 750]]);
  for (const output of outputs) {
    assert.equal(output.original, version().text); assert.match(output.text, /唯一末尾保留标识/);
    assert.match(output.poster, /<svg/); assert.doesNotMatch(output.poster, /<script|foreignObject|<image|href=|<iframe|<animate/);
    assert.match(output.poster, /&lt;script&gt;/);
    for (const representation of ["text", "poster"]) assert.equal(marketingOutputFile(snapshot(), request(output.channel, representation)).body, output[representation]);
  }
  assert.throws(() => marketingChannelOutput(version(), "中文", "unknown"));
  assert.throws(() => marketingOutputFile(snapshot(), request("x", "text", "copy")), /authorized host clipboard/);
});

test("cards and channel switches only select a preview; actual copy/download waits for the original export", async () => {
  const f = fixture(); await f.controller.start(); const selected = [];
  const tree = captureRender(MarketingChannelSuggestions, { draft, onOpen: channel => selected.push(channel) });
  const cards = nodes(tree, node => node.type === "button"); assert.equal(cards.length, 4);
  cards.forEach(card => { assert.equal(card.props["aria-haspopup"], "dialog"); card.props.onClick(); });
  assert.deepEqual(selected, ["wechat", "x", "youtube", "bilibili"]);
  const props = body(f, { onSelect: channel => selected.push(channel) });
  const dialog = captureRender(MarketingChannelDialogBody, props); button(dialog, "YouTube").props.onClick();
  assert.equal(f.calls.filter(([key]) => key === "exportVersion").length, 0);
  await button(dialog, "复制渠道文案").props.onClick();
  assert.equal(f.calls.filter(([key]) => key === "exportVersion").length, 1);
  assert.equal(f.delivered.length, 1); assert.deepEqual(f.delivered[0][1], request("wechat", "text", "copy"));
  assert.ok(f.calls.every(([key]) => ["list", "detail", "exportVersion"].includes(key)));
  const html = renderToStaticMarkup(React.createElement(MarketingChannelDialogBody, props));
  assert.match(html, /派生排版 · 非平台重新 AI 生成/); assert.match(html, /唯一末尾保留标识/); assert.match(html, /查看完整保存原文/); assert.doesNotMatch(html, /<script>/);
  f.controller.dispose();
});

test("current channel reader finds the newest current successful saved tuple across history pages without model or write calls", async () => {
  const stale = Array.from({ length: 20 }, (_, i) => row({ id: `old-${i}`, sourceRevision: 2, sourceIsCurrent: false }));
  const f = fixture({ list: async (_e, _t, page) => ({ page, pageSize: 20, total: 23, items: page === 1 ? stale : [
    row({ id: "failed", status: "failed", resultRevision: 0, errorCode: "MODEL_FAILED" }), row({ id: "unknown", outcomeUncertain: true }), row()] }) });
  await f.controller.start(); assert.equal(f.controller.getSnapshot().detail.generation.id, row().id);
  assert.deepEqual(f.calls.filter(([key]) => key === "list").map(call => call[3]), [1, 2]);
  await f.controller.generate(); await f.controller.save(); await f.controller.refresh();
  assert.ok(f.calls.every(([key]) => ["list", "detail"].includes(key))); f.controller.dispose();
});

test("missing, historical, failed, uncertain and foreign saved identities do not display channel copy", async () => {
  const f = fixture({ list: async (_e, _t, page) => ({ items: [row({ sourceRevision: 2 }), row({ id: "unknown", outcomeUncertain: true })], total: 2, page, pageSize: 20 }) });
  await f.controller.start(); assert.equal(f.controller.getSnapshot().detail, null);
  let navigated = 0; const props = body(f, { onGoToResults: () => navigated++ });
  const tree = captureRender(MarketingChannelDialogBody, props); button(tree, "前往第三步：成果预览").props.onClick(); assert.equal(navigated, 1);
  const base = { ...props, state: { ...props.state, detail: { generation: row(), versions: [version()] } } };
  for (const patch of [{ enterpriseId: "foreign" }, { recordId: "foreign" }, { sourceRevision: 2 }, { sourceIsCurrent: false }, { outcomeUncertain: true }, { runId: "foreign" }, { status: "failed" }]) {
    const html = renderToStaticMarkup(React.createElement(MarketingChannelDialogBody, { ...base, state: { ...base.state, detail: { ...base.state.detail, generation: row(patch) } } }));
    assert.match(html, /当前任务还没有可用成果/); assert.doesNotMatch(html, /唯一末尾保留标识|data:image/);
  }
  f.controller.dispose();
});

test("permission, dirty/busy, pending, conflict and unavailable clipboard gates reject even direct rendered handlers", async () => {
  const f = fixture(); await f.controller.start();
  for (const patch of [{ canExport: false }, { blocked: true }, { exportAvailable: false }, { state: { ...f.controller.getSnapshot(), conflict: true } },
    { state: { ...f.controller.getSnapshot(), error: "needs reload" } }, { state: { ...f.controller.getSnapshot(), pending: "export" } }]) {
    const tree = captureRender(MarketingChannelDialogBody, body(f, patch));
    for (const label of ["复制渠道文案", "下载渠道文案", "下载 SVG 海报"]) { const control = button(tree, label); assert.equal(control.props.disabled, true); control.props.onClick(); }
  }
  const copy = button(captureRender(MarketingChannelDialogBody, body(f, { copyAvailable: false })), "复制渠道文案");
  assert.equal(copy.props.disabled, true); copy.props.onClick(); assert.equal(f.delivered.length, 0);
  assert.equal(f.calls.some(([key]) => key === "exportVersion"), false); f.controller.dispose();
});

test("server permission denial and a concurrently changed result never reach the sink; late session receipts cannot export", async () => {
  for (const canExport of [false, true]) for (const status of [401, 403]) {
    const f = fixture({ exportVersion: async () => { throw { status, message: "private provider token" }; } }, { canExport });
    await f.controller.start(); await f.controller.exportSelected(request("x")); assert.equal(f.delivered.length, 0);
    assert.doesNotMatch(f.controller.getSnapshot().error ?? "", /private provider/); f.controller.dispose();
  }
  const drift = fixture({ exportVersion: async () => ({ ...snapshot(), generation: row({ resultRevision: 2 }) }) });
  await drift.controller.start(); await drift.controller.exportSelected(request("x"));
  assert.equal(drift.delivered.length, 0); assert.equal(drift.controller.getSnapshot().conflict, true);
  await drift.controller.exportSelected(request("x")); assert.equal(drift.calls.filter(([key]) => key === "exportVersion").length, 1); drift.controller.dispose();
  let resolve; const late = fixture({ exportVersion: () => new Promise(yes => { resolve = yes; }) });
  await late.controller.start(); const pending = late.controller.exportSelected(request("youtube")); late.controller.dispose(); resolve(snapshot()); await pending;
  assert.equal(late.delivered.length, 0);
  const fence = new SideEffectFence(); fence.activate(); const api = createMarketingPlanGenerationApi(async () => snapshot(), fence);
  const receipt = await api.exportVersion(task.enterpriseId, task.id, row().id, 1); fence.invalidate();
  assert.throws(() => api.deliverOutputExport(receipt, request("bilibili")), /session/);
});

test("Step3 puts the actual saved result before collapsed generation settings and editor while dirty warnings remain visible", async () => {
  const f = fixture(); await f.controller.start();
  const props = { task, enterprise: { id: task.enterpriseId, name: "合成企业", canEdit: true, canExport: true }, sourceDirty: false,
    exportAvailable: true, outputExportAvailable: true, state: f.controller.getSnapshot(), controller: f.controller };
  const html = renderToStaticMarkup(React.createElement(MarketingGenerationView, props));
  assert.ok(html.indexOf("营销成果预览") < html.indexOf("生成设置与历史刷新")); assert.ok(html.indexOf("营销成果预览") < html.indexOf("编辑文案与版本记录"));
  assert.doesNotMatch(html, /<details[^>]*open[^>]*><summary>生成设置/);
  const dirty = renderToStaticMarkup(React.createElement(MarketingGenerationView, { ...props, state: { ...props.state, dirty: true, editor: "UNSAVED DIFFERENT COPY" } }));
  assert.match(dirty, /文案有未保存修改/); assert.match(dirty, /唯一末尾保留标识/); f.controller.dispose();
});

test("the native plan-generation port retains the ORIGINAL binding decoder and rejects source/plan rebinding before export", async () => {
  const { PLAN_GENERATION_DETAIL_SAMPLE: sample } = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts");
  const planTask = { ...task, id: sample.generation.recordId, enterpriseId: sample.generation.enterpriseId, revision: sample.generation.sourceRevision,
    draft: { ...draft, enterpriseId: sample.generation.enterpriseId } };
  const detail = { ...sample, generation: { ...sample.generation, status: "succeeded", runId: "run-A", resultRevision: 1 }, versions: [version()] };
  const delivered = []; let binding = sample.planBinding;
  const api = { list: async (_e, _t, page) => ({ items: [{ ...detail.generation, planBinding: sample.planBinding }], total: 1, page, pageSize: 20 }),
    detail: async () => detail, exportVersion: async () => ({ ...snapshot(), generation: detail.generation, source: { revision: planTask.revision, draft: planTask.draft }, planBinding: binding }),
    submitFromPlan: async () => { throw new Error("Unexpected new model request"); } };
  const controller = createMarketingChannelController(planTask, { api, onExport: (...args) => delivered.push(args) }, true);
  await controller.start(); assert.equal(controller.getSnapshot().detail.generation.id, detail.generation.id);
  binding = { ...sample.planBinding, requestDigest: "f".repeat(64) };
  await controller.exportSelected(request("x")); assert.equal(delivered.length, 0); assert.equal(controller.getSnapshot().conflict, true); controller.dispose();
  const invalid = createMarketingChannelController(planTask, { api: { ...api, detail: async () => ({ ...detail, planBinding: { ...sample.planBinding, enterpriseId: "foreign" } }) } }, true);
  await invalid.start(); assert.equal(invalid.getSnapshot().detail, null); assert.ok(invalid.getSnapshot().error); invalid.dispose();
});

test("a task saved to a newer revision keeps full historical copy and a derived poster without mixing the new brief or allowing current publication", async () => {
  const currentTask = { ...task, revision: 5, draft: { ...draft, product: "NEW PRODUCT MUST NOT ENTER OLD OUTPUT", outputMode: "landing-page" } };
  const historical = row({ sourceRevision: 1, sourceIsCurrent: false }); const published = [], downloads = [];
  const props = { task: currentTask, generation: historical, version: version(), blocked: false, dirty: false, downloadAvailable: true,
    onDownload: value => downloads.push(value), output: { canPublish: true, onPublish: value => published.push(value) } };
  const tree = captureRender(MarketingOutputPreview, props), html = renderToStaticMarkup(React.createElement(MarketingOutputPreview, props));
  assert.match(html, /历史文案与排版海报/); assert.match(html, /来源任务版本 1，当前任务版本 5/); assert.match(html, /唯一末尾保留标识/);
  assert.match(html, /未套用当前简报或成果形式/); assert.doesNotMatch(html, /<iframe|NEW PRODUCT MUST NOT ENTER OLD OUTPUT/);
  const publish = button(tree, "发布落地页"); assert.equal(publish.props.disabled, true); publish.props.onClick(); assert.equal(published.length, 0);
  button(tree, "下载 SVG 营销海报").props.onClick(); button(tree, "下载完整文案").props.onClick();
  assert.deepEqual(downloads, ["poster", request("wechat")]);
  const f = fixture({ list: async (_e, _t, page) => ({ items: [historical], total: 1, page, pageSize: 20 }), detail: async () => ({ generation: historical, versions: [version()] }),
    exportVersion: async () => ({ ...snapshot(), generation: historical, source: { revision: 1, draft } }) }, { task: currentTask, currentResultOnly: false });
  await f.controller.start(); await f.controller.exportSelected("poster");
  assert.equal(f.delivered[0][0].source.revision, 1); assert.equal(f.delivered[0][0].source.draft.product, draft.product);
  assert.equal(f.delivered[0][0].version.text, version().text); f.controller.dispose();
});

test("clipboard failures await the authorized host sink and never claim a successful copy or uncertain model execution", async () => {
  let reject; const f = fixture({}, { onOutputExport: () => new Promise((_yes, no) => { reject = no; }) });
  await f.controller.start(); const pending = f.controller.exportSelected(request("wechat", "text", "copy"));
  await new Promise(resolve => setImmediate(resolve)); assert.equal(f.controller.getSnapshot().pending, "export"); assert.equal(f.controller.getSnapshot().notice, null);
  reject({ code: "UI_CLIPBOARD_UNAVAILABLE", message: "private clipboard error" }); await pending;
  assert.match(f.controller.getSnapshot().error, /复制未完成/); assert.equal(f.controller.getSnapshot().uncertainRequest, false);
  assert.equal(f.controller.getSnapshot().notice, null); assert.doesNotMatch(f.controller.getSnapshot().error, /private clipboard|模型|生成请求/); f.controller.dispose();
});
