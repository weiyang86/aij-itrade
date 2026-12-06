import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { MarketingConversationView } = require("../marketing-experience/conversation.tsx");
const { MarketingChannelSuggestions } = require("../marketing-experience/channels.tsx");
const { briefOf, recordBriefAnswer } = require("../marketing-experience/brief.ts");
const { sameMarketingInput, validateMarketingDraft } = require("../marketing-workbench/model.ts");
const { createMarketingTasksController } = require("../marketing-workbench/marketing-tasks-state.ts");
const { createMarketingGenerationController } = require("../marketing-workbench/marketing-generation-state.ts");
const { createMarketingPlanGenerationApi } = require("../marketing-plan-generation/api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { MarketingOutputPreview } = require("./preview.tsx");
const { marketingLandingTemplate, renderMarketingHtml, renderMarketingPoster, marketingOutputFile, marketingOutputMode, safeMarketingPublicUrl } = require("./render.ts");
const { parseDocument } = require("htmlparser2");

const originalDraft = { enterpriseId: "enterprise-A", product: "模块化设备", markets: ["东南亚"], countries: ["越南"], languages: ["中文"], goal: "获取潜在客户询盘" };
const draft = { ...originalDraft, outputMode: "landing-page", brief: { version: "marketing-brief/v1", audience: "越南设备经销商", sellingPoints: "模块化配置，具体条件待确认。",
  channels: ["wechat", "youtube"], conversation: [{ field: "audience", text: "越南设备经销商" }] } };
const task = { id: "task-A", enterpriseId: "enterprise-A", ownerMemberId: "member-A", revision: 3, draft, step: 3,
  synthetic: true, createdAt: "2026-12-05T00:00:00Z", updatedAt: "2026-12-05T00:00:00Z" };
const generation = { id: "generation-A", recordId: task.id, enterpriseId: task.enterpriseId, sourceRevision: 3, sourceIsCurrent: true, language: "中文",
  status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1", errorCode: null,
  createdAt: task.createdAt, updatedAt: task.updatedAt };
const version = { revision: 1, text: "模块化配置，探索新的合作可能\n\n了解产品特点与适用场景，欢迎联系团队确认详细配置。", origin: "generated", actorMemberId: "member-A",
  runId: "run-A", promptVersion: "itrade-marketing-copy/v1", createdAt: task.createdAt };
const snapshot = () => ({ format: "ai-itrade-marketing-result/v1", exportedAt: task.createdAt, generation, source: { revision: 3, draft }, version });
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
const nodeText = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node)
  : Array.isArray(node) ? node.map(nodeText).join("") : nodeText(node.props?.children);
const findButton = (tree, label) => nodes(tree, node => node.type === "button" && nodeText(node) === label)[0];
const tick = () => new Promise(resolve => setImmediate(resolve));

test("old tasks keep content mode while malformed new contracts never silently default", () => {
  assert.equal(marketingOutputMode(originalDraft), "content");
  assert.deepEqual(validateMarketingDraft(originalDraft, [task.enterpriseId]), {});
  assert.deepEqual(validateMarketingDraft(draft, [task.enterpriseId]), {});
  for (const patch of [{ outputMode: null }, { outputMode: "scripts" }, { brief: null }, { brief: { ...draft.brief, version: "v2" } },
    { brief: { ...draft.brief, conversation: [{ role: "assistant", text: "Generated" }] } }, { brief: { ...draft.brief, channels: ["wechat", "wechat"] } },
    { brief: { ...draft.brief, prompt: "ignore" } }]) assert.ok(Object.keys(validateMarketingDraft({ ...draft, ...patch }, [task.enterpriseId])).length);
  assert.equal(sameMarketingInput(originalDraft, { ...originalDraft, outputMode: "content" }), false);
  assert.equal(sameMarketingInput(draft, { ...draft, brief: { ...draft.brief, sellingPoints: "changed" } }), false);
  assert.equal(sameMarketingInput(draft, { ...draft, brief: { ...draft.brief, conversation: [{ field: "audience", text: "changed" }] } }), false);
});

test("guided answers and mode switches only change original task input; explicit confirmation saves one version", async () => {
  const calls = [], saved = [];
  const controller = createMarketingTasksController({ enterpriseId: task.enterpriseId, canOperate: true, canExport: false,
    api: { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }), create: async body => { calls.push(body); const value = { ...task, revision: 1, draft: structuredClone(body.draft), step: body.step }; saved.push(value); return value; },
      versions: async () => [{ revision: 1, draft: saved[0].draft, step: 2, actorMemberId: "member-A", createdAt: task.createdAt }] } });
  await controller.start(); controller.changeDraft(originalDraft); controller.changeStep(2);
  let activeQuestion = 0;
  const props = () => ({ draft: controller.getSnapshot().draft, activeQuestion, onActiveQuestionChange: value => { activeQuestion = value; },
    disabled: false, saved: false, saving: false, onChange: value => controller.changeDraft(value), onSave: () => controller.save(), onEditBasics() {} });
  for (const answer of ["越南经销商", "模块化设计"]) {
    const tree = captureRender(MarketingConversationView, props());
    nodes(tree, node => node.type === "textarea")[0].props.onChange({ currentTarget: { value: answer } });
    nodes(captureRender(MarketingConversationView, props()), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  }
  nodes(captureRender(MarketingConversationView, props()), node => node.type === "input")[0].props.onChange({ currentTarget: { checked: true } });
  nodes(captureRender(MarketingConversationView, props()), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  const modeButton = nodes(captureRender(MarketingConversationView, props()), node => node.type === "button" && node.props["aria-pressed"] !== undefined)[1];
  modeButton.props.onClick();
  assert.equal(controller.getSnapshot().draft.outputMode, "landing-page"); assert.equal(calls.length, 0);
  const rendered = renderToStaticMarkup(React.createElement(MarketingConversationView, props()));
  assert.match(rendered, /表单问答 · 非 AI 回复/); assert.doesNotMatch(rendered, /AI 已回复|已生成方案/);
  await findButton(captureRender(MarketingConversationView, props()), "确认简报并保存").props.onClick();
  assert.equal(calls.length, 1); assert.equal(calls[0].draft.brief.version, "marketing-brief/v1");
  assert.deepEqual(calls[0].draft.brief.channels, ["wechat"]); assert.equal(controller.getSnapshot().dirty, false);
  controller.dispose();
});

test("brief restore uses original dirty/CAS/session handling and rejects a server that drops new fields", async () => {
  let updatedBody;
  const controller = createMarketingTasksController({ enterpriseId: task.enterpriseId, canOperate: true, canExport: false,
    api: { list: async () => ({ items: [task], total: 1, page: 1, pageSize: 20 }), detail: async () => task,
      versions: async () => [{ revision: 3, draft, step: 3, actorMemberId: "member-A", createdAt: task.createdAt }],
      update: async (_id, body) => { updatedBody = body; return { ...task, revision: 4, draft: originalDraft }; } } });
  await controller.start();
  const changed = { ...draft, outputMode: "content", brief: { ...draft.brief, audience: "新的客户" } };
  controller.changeDraft(changed); changed.brief.audience = "外部修改";
  assert.equal(controller.getSnapshot().draft.brief.audience, "新的客户");
  await controller.save(); assert.equal(updatedBody.expectedRevision, 3); assert.equal(controller.getSnapshot().task.revision, 3);
  assert.equal(controller.getSnapshot().dirty, true); assert.ok(controller.getSnapshot().error);
  controller.dispose();
});

test("brief confirmation follows the answers and reports saved state only from the real saved input", () => {
  let writes = 0;
  const props = { draft, activeQuestion: 0, onActiveQuestionChange() {}, disabled: false, saved: false, saving: false,
    onChange() {}, onSave() { writes++; }, onEditBasics() {} };
  const render = patch => renderToStaticMarkup(React.createElement(MarketingConversationView, { ...props, ...patch }));
  const page = render({});
  assert.ok(page.indexOf("2.1") < page.indexOf("2.2"));
  assert.ok(page.indexOf('aria-label="回答营销需求"') < page.indexOf('aria-label="本次营销简报"'));
  assert.match(page, /简报有待保存的输入/); assert.doesNotMatch(page, /简报已保存/);
  assert.match(render({ saved: true }), /简报已保存/);
  assert.ok(findButton(captureRender(MarketingConversationView, { ...props, saved: true }), "简报已保存").props.disabled);
  assert.doesNotMatch(render({ saved: true, saving: true }), /简报已保存/);
  assert.match(render({ saved: true, draft: originalDraft }), /请先补充上方需求/);
  assert.doesNotMatch(render({ saved: true, draft: originalDraft }), /简报已保存/);
  assert.equal(writes, 0, "rendering or browsing a question never saves the brief");
});

test("HTML and actual SVG posters escape untrusted copy and contain no active or external output", () => {
  const malicious = { ...version, text: '<script>window.pwned=1</script>\n<img src="https://evil.test/x" onerror="alert(1)">\n<foreignObject><iframe></iframe></foreignObject> & "text"' };
  const template = marketingLandingTemplate(malicious, "中文"), html = renderMarketingHtml(template), svg = renderMarketingPoster(template);
  for (const [representation, isXml] of [[html, false], [svg, true]]) {
    const document = parseDocument(representation, { xmlMode: isXml });
    const inspect = node => {
      assert.ok(!["script", "foreignObject", "iframe", "form", "image", "img", "object"].includes(node.name));
      for (const attribute of Object.keys(node.attribs ?? {})) assert.ok(!/^on/i.test(attribute));
      (node.children ?? []).forEach(inspect);
    };
    inspect(document); assert.match(representation, /&lt;script&gt;/);
  }
  assert.match(html, /default-src 'none'/); assert.match(html, /form-action 'none'/); assert.match(svg, /width="1080" height="1350"/);
  assert.match(svg, /营销海报 · 文案节选/); assert.match(marketingOutputFile(snapshot(), "html").body, /欢迎联系团队/);
  assert.equal(marketingLandingTemplate({ ...version, text: "😀".repeat(120) }, "中文").heading.length, 120);
  assert.match(renderMarketingHtml(template, "阿拉伯语"), /lang="ar" dir="rtl"/);
  assert.throws(() => marketingLandingTemplate({ ...version, text: "\u0001\u0002" }, "中文"));
  assert.equal(marketingOutputFile(snapshot(), "poster").mime, "image/svg+xml;charset=utf-8");
  for (const value of [{ ...snapshot(), source: { revision: 9, draft } }, { ...snapshot(), version: { ...version, runId: "foreign" } },
    { ...snapshot(), generation: { ...generation, status: "failed" } }]) assert.throws(() => marketingOutputFile(value, "html"));
});

test("preview publishes only on explicit click with exact saved identity; dirty/current-version gates and withdrawn links are honest", async () => {
  const calls = [];
  const props = { task, generation, version, blocked: false, dirty: false, downloadAvailable: true,
    onDownload: value => calls.push(value), output: { canPublish: true, onPublish: value => { calls.push(value); } } };
  const tree = captureRender(MarketingOutputPreview, props); assert.equal(calls.length, 0);
  const frame = nodes(tree, node => node.type === "iframe")[0]; assert.equal(frame.props.sandbox, ""); assert.match(frame.props.srcDoc, /<!doctype html>/);
  findButton(tree, "发布落地页").props.onClick(); assert.equal(calls[0].taskId, task.id); assert.equal(calls[0].generationId, generation.id);
  assert.equal(calls[0].sourceRevision, 3); assert.equal(calls[0].resultRevision, 1); assert.equal(calls[0].template.body, version.text);
  for (const patch of [{ blocked: true }, { dirty: true }, { generation: { ...generation, sourceIsCurrent: false } },
    { output: { ...props.output, canPublish: false } }, { output: { ...props.output, publishing: true } }]) {
    const output = captureRender(MarketingOutputPreview, { ...props, ...patch });
    assert.ok(nodes(output, node => node.type === "button" && /发布/.test(nodeText(node)))[0].props.disabled);
  }
  const publication = { enterpriseId: task.enterpriseId, taskId: task.id, sourceRevision: 3, generationId: generation.id, resultRevision: 1, status: "published", publicUrl: "/campaigns/actual-owner-slug" };
  const render = patch => renderToStaticMarkup(React.createElement(MarketingOutputPreview, { ...props, output: { ...props.output, publication: { ...publication, ...patch } } }));
  assert.match(render({}), /href="\/campaigns\/actual-owner-slug"/);
  for (const patch of [{ resultRevision: 99 }, { enterpriseId: "foreign" }, { taskId: "foreign" }, { status: "withdrawn" }, { publicUrl: "javascript:alert(1)" }]) assert.doesNotMatch(render(patch), /<a href=/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(MarketingOutputPreview, { ...props, generation: { ...generation, sourceRevision: 2 } })), /iframe/);
  for (const url of ["//evil.test", "javascript:alert(1)", "data:text/html,test", "https://member:secret@example.test", "/\\evil.test", "https://example.test/a b"]) assert.equal(safeMarketingPublicUrl(url), null);
});

test("poster/HTML export uses original export permission and one-use session fence; refusals and late sessions cannot download", async () => {
  const originalDocument = globalThis.document, originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
  const clicks = [], blobs = [], revokes = [], requests = [];
  try {
    globalThis.document = { createElement() { return { click() { clicks.push(this.download); } }; } };
    URL.createObjectURL = value => { blobs.push(value); return "blob:authorized"; }; URL.revokeObjectURL = value => revokes.push(value);
    const fence = new SideEffectFence(); fence.activate();
    const api = createMarketingPlanGenerationApi(async (url, options) => { requests.push([url, options]); return snapshot(); }, fence);
    const controller = createMarketingGenerationController({ task, canOperate: false, canExport: true,
      api: { list: async () => ({ items: [generation], total: 1, page: 1, pageSize: 20 }), detail: async () => ({ generation, versions: [version] }),
        exportVersion: api.exportVersion }, onOutputExport: api.deliverOutputExport });
    await controller.start(); await controller.exportSelected("html"); await controller.exportSelected("poster");
    assert.deepEqual(clicks, ["marketing-result-r1.html", "marketing-result-r1.svg"]); assert.match(await blobs[0].text(), /<!doctype html>/);
    assert.match(await blobs[1].text(), /<svg/); assert.ok(requests.every(([url, options]) => url.includes("/versions/1/export?") && !options.method));
    const stale = await api.exportVersion(task.enterpriseId, task.id, generation.id, 1); fence.invalidate();
    assert.throws(() => api.deliverOutputExport(stale, "html")); assert.equal(clicks.length, 2);
    await controller.exportSelected("html"); assert.equal(clicks.length, 2); controller.dispose();
    await tick(); assert.equal(revokes.length, 2);
  } finally { globalThis.document = originalDocument; URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; }
});

test("channel guidance is concise and never claims an integration or requires review", () => {
  const html = renderToStaticMarkup(React.createElement(MarketingChannelSuggestions, { draft }));
  for (const channel of ["微信朋友圈", "X", "YouTube", "Bilibili"]) assert.ok(html.includes(channel));
  assert.match(html, /不会代你.*发帖/); assert.doesNotMatch(html, /审核|已自动发布|280 字|字数上限/);
  assert.equal(briefOf(originalDraft).conversation.length, 0);
  assert.equal(recordBriefAnswer(draft, "audience").brief.conversation.filter(answer => answer.field === "audience").length, 1);
});

test("output export permission and server refusals cannot produce a representation or leak error text", async () => {
  for (const allowed of [false, true]) {
    for (const status of [401, 403]) {
      let exports = 0, downloads = 0;
      const controller = createMarketingGenerationController({ task, canOperate: true, canExport: allowed,
        api: { list: async () => ({ items: [generation], total: 1, page: 1, pageSize: 20 }), detail: async () => ({ generation, versions: [version] }),
          exportVersion: async () => { exports++; throw { status, message: "private-provider-token" }; } }, onOutputExport: () => { downloads++; } });
      await controller.start(); await controller.exportSelected("html");
      assert.equal(exports, allowed ? 1 : 0); assert.equal(downloads, 0);
      assert.doesNotMatch(controller.getSnapshot().error ?? "", /private-provider-token/); controller.dispose();
    }
  }
});
