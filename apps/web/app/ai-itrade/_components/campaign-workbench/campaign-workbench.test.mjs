import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createCampaignController, campaignSourceKey } = require("./campaign-state.ts");
const { CampaignWorkbench, CampaignWorkbenchView, PrivateCampaignTemplate } = require("./campaign-workbench.tsx");
const { createCampaignApi } = require("./campaign-api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

const template = () => ({ heading: "Saved heading", body: "Saved body", ctaText: "Contact us" });
const source = () => ({ taskId: "task-A", generationId: "generation-A", resultRevision: 2, label: "Saved source", text: "Server source", synthetic: true });
const row = (patch = {}) => ({ id: "campaign-A", enterpriseId: "enterprise-A", taskId: "task-A", generationId: "generation-A", resultRevision: 2,
  sourceTaskRevision: 3, revision: 1, status: "draft", heading: "Saved heading", synthetic: true, createdByMemberId: "member-A",
  createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z", ...patch });
const detail = (patch = {}, fields = template()) => ({ campaign: row({ heading: fields.heading, ...patch }), template: fields, sourceText: "Server source" });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, options = {}) {
  const calls = [];
  const methods = { list: async (_e, page) => ({ items: [row()], total: 1, page, pageSize: 20 }), detail: async () => detail(),
    create: async body => detail({ taskId: body.taskId, generationId: body.generationId, resultRevision: body.resultRevision }, body.template), update: async (_id, body) => detail({ revision: body.expectedRevision + 1 }, body.template),
    versions: async (_e, campaignId, page) => ({ campaignId, items: [{ revision: 1, template: template(), actorMemberId: "member-A", createdAt: "2026-11-28T00:00:00Z" }], total: 1, page, pageSize: 20 }), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  let keys = 0;
  const controller = createCampaignController({ api, enterpriseId: "enterprise-A", sources: [source()], canView: true, canOperate: true,
    requestKey: () => `campaign-unique-key-${++keys}`, ...options });
  const props = { api, identityKey: "session-A", enterprise: { id: "enterprise-A", name: "授权企业A" }, permissions: { view: true, operate: true }, sources: [source()] };
  return { api, calls, controller, props };
}
const html = (f, props = {}) => renderToStaticMarkup(React.createElement(CampaignWorkbenchView, { props: { ...f.props, ...props }, controller: f.controller, state: f.controller.getSnapshot() }));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
const text = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const buttons = (f, props = {}) => nodes(captureRender(CampaignWorkbenchView, { props: { ...f.props, ...props }, controller: f.controller, state: f.controller.getSnapshot() }), n => n.type === "button");

test("SDK reuses host routes/ClientApi with exact encoded query and write payloads", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createCampaignApi(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal;
  await api.list("enterprise A", 2, signal); await api.detail("enterprise A", "campaign/A", signal);
  await api.create({ enterpriseId: "enterprise A", ...source(), idempotencyKey: "request-key", template: template() }, signal);
  await api.update("campaign/A", { enterpriseId: "enterprise A", expectedRevision: 1, template: template() }, signal);
  await api.versions("enterprise A", "campaign/A", 3, signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/campaigns?enterpriseId=enterprise+A&page=2&pageSize=20");
  assert.equal(calls[1][0], "/client/plugins/ai-itrade/campaigns/campaign%2FA?enterpriseId=enterprise+A");
  assert.equal(calls[2][1].method, "POST"); assert.equal(calls[3][1].method, "PATCH");
  assert.equal(JSON.parse(calls[3][1].body).expectedRevision, 1); assert.equal(calls[4][0].endsWith("/versions?enterpriseId=enterprise+A&page=3&pageSize=20"), true);
  calls.forEach(call => assert.equal(call[1].signal, signal));
});

test("late old identity 401 cannot invalidate new host fence or trigger its denial callback", async () => {
  const pending = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createCampaignApi(() => pending.promise, fence, () => denied++);
  const result = api.list("enterprise-A", 1); fence.invalidate(); fence.activate();
  pending.reject({ status: 401 });
  await assert.rejects(result, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0);
  assert.doesNotThrow(() => fence.begin());
  const current = createCampaignApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(current.list("enterprise-A", 1), e => e.status === 403); assert.equal(denied, 1);
});

test("create waits for real Promise; unknown result freezes original key/payload and retries once", async () => {
  const pending = deferred(); let n = 0;
  const f = fixture({ create: async body => { n++; if (n === 1) return pending.promise; return detail({}, body.template); } });
  f.controller.edit("heading", "Human heading");
  const creating = f.controller.create(); assert.equal(f.controller.getSnapshot().pending, "create");
  assert.equal(f.controller.getSnapshot().detail, null); assert.match(html(f), /正在保存/);
  f.controller.edit("body", "Cannot race with create");
  pending.reject({ status: 503 }); await creating;
  assert.equal(f.controller.getSnapshot().editor.heading, "Human heading"); assert.equal(f.controller.getSnapshot().uncertain, true);
  f.controller.edit("heading", "Blocked after uncertain result");
  await f.controller.create(); const creates = f.calls.filter(c => c.name === "create");
  assert.equal(creates.length, 2); assert.deepEqual(creates[0].args[0], creates[1].args[0]);
  assert.equal(f.controller.getSnapshot().detail.template.heading, "Human heading");
});

test("source selection uses explicit saved tuple and switching source creates an independent draft", async () => {
  const other = { ...source(), resultRevision: 1, label: "Old saved version", text: "Old saved text" };
  const f = fixture({}, { sources: [source(), other] });
  f.controller.selectSource(campaignSourceKey(other)); await f.controller.create();
  const payload = f.calls.find(c => c.name === "create").args[0];
  assert.equal(payload.resultRevision, 1); assert.equal(payload.generationId, "generation-A"); assert.equal(payload.template.body, "Old saved text");
  f.controller.newDraft(); assert.equal(f.controller.getSnapshot().detail, null);
  const late = fixture({}, { sources: [] }); late.controller.setSources([source()]);
  assert.equal(late.controller.getSnapshot().sourceKey, campaignSourceKey(source()));
});

test("409 preserves input, reload updates expected revision without overwriting editor, then saves new version", async () => {
  let reads = 0, saves = 0;
  const f = fixture({ detail: async () => detail({ revision: ++reads === 1 ? 1 : 2 }),
    update: async (_id, body) => { if (++saves === 1) throw { status: 409 }; return detail({ revision: body.expectedRevision + 1 }, body.template); } });
  await f.controller.start(); await f.controller.open("campaign-A"); f.controller.edit("body", "Unsaved manual revision");
  await f.controller.save(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().editor.body, "Unsaved manual revision");
  await f.controller.reload(); assert.equal(f.controller.getSnapshot().detail.campaign.revision, 2);
  assert.equal(f.controller.getSnapshot().editor.body, "Unsaved manual revision"); assert.equal(f.controller.getSnapshot().dirty, true);
  await f.controller.save(); assert.equal(f.controller.getSnapshot().detail.campaign.revision, 3);
  assert.deepEqual(f.calls.filter(c => c.name === "update").map(c => c.args[1].expectedRevision), [1, 2]);
});

test("same identity permission changes retain draft; mount-equivalent same permissions do not cancel load", async () => {
  const waiting = deferred(), f = fixture({ list: () => waiting.promise });
  const load = f.controller.start(); f.controller.setPermissions(true, true);
  waiting.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await load;
  assert.equal(f.controller.getSnapshot().loaded, true);
  f.controller.edit("body", "Keep while read-only"); f.controller.setPermissions(true, false);
  f.controller.edit("body", "Blocked"); await f.controller.create();
  assert.equal(f.controller.getSnapshot().editor.body, "Keep while read-only"); assert.equal(f.calls.some(c => c.name === "create"), false);
  f.controller.setPermissions(false, false); assert.equal(f.controller.getSnapshot().editor.body, "Keep while read-only");
});

test("disposed identity/enterprise drops late successes and denials; identity and enterprise are keyed reset boundaries", async () => {
  for (const reject of [false, true]) {
    const pending = deferred(), f = fixture({ detail: () => pending.promise });
    const load = f.controller.open("campaign-A"); f.controller.dispose();
    if (reject) pending.reject({ status: 401 }); else pending.resolve(detail());
    await load;
    assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().error, null);
  }
  const f = fixture(), element = captureRender(CampaignWorkbench, f.props);
  assert.notEqual(element.key, captureRender(CampaignWorkbench, { ...f.props, identityKey: "new-session" }).key);
  assert.notEqual(element.key, captureRender(CampaignWorkbench, { ...f.props, enterprise: { id: "enterprise-B", name: "B" } }).key);
  assert.equal(element.key, captureRender(CampaignWorkbench, { ...f.props, permissions: { view: true, operate: false } }).key);
});

test("StrictMode effect cleanup/setup can restart its controller without retaining a stuck pending operation", async () => {
  const first = deferred(); let calls = 0;
  const f = fixture({ list: async (_enterprise, page) => ++calls === 1 ? first.promise : { items: [], total: 0, page, pageSize: 20 } });
  const old = f.controller.start(); f.controller.dispose(); await f.controller.start();
  first.resolve({ items: [row()], total: 1, page: 1, pageSize: 20 }); await old;
  assert.equal(f.controller.getSnapshot().loaded, true); assert.equal(f.controller.getSnapshot().pending, null);
  assert.equal(f.controller.getSnapshot().page.items.length, 0, "old setup cannot publish after cleanup");
});

test("unavailable old activity can retain manual copy in an independent draft with an explicitly chosen source", async () => {
  const other = { ...source(), generationId: "generation-B", label: "Another saved result", text: "Different source" };
  const f = fixture({}, { sources: [source(), other] });
  await f.controller.open("campaign-A"); f.controller.edit("body", "Manual copy to retain");
  f.controller.copyToNewDraft(); f.controller.selectSource(campaignSourceKey(other));
  assert.equal(f.controller.getSnapshot().editor.body, "Manual copy to retain");
  await f.controller.create(); const created = f.calls.find(c => c.name === "create").args[0];
  assert.equal(created.generationId, "generation-B"); assert.equal(created.template.body, "Manual copy to retain");
});

test("malformed or cross-enterprise responses never become private template content", async () => {
  for (const invalid of [detail({ enterpriseId: "enterprise-B" }), detail({ status: "approved" }), detail({ heading: {} }), detail({ revision: 0 })]) {
    const f = fixture({ detail: async () => invalid }); await f.controller.open("campaign-A");
    assert.equal(f.controller.getSnapshot().detail, null); assert.ok(f.controller.getSnapshot().error);
  }
});

test("refresh/relogin controller restores saved detail/history and history cannot mutate current input", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.open("campaign-A"); await f.controller.history();
  f.controller.selectVersion(1); f.controller.edit("body", "No history editing");
  assert.equal(f.controller.getSnapshot().editor.body, "Saved body"); assert.equal(f.controller.getSnapshot().historyRevision, 1);
  assert.match(html(f), /不可变历史版本 1/); assert.doesNotMatch(html(f).replace(/<[^>]*>/g, ""), /member-A|generation-A|campaign-A/);
  f.controller.selectVersion(null); f.controller.edit("body", "Draft"); await f.controller.open("other-campaign");
  assert.equal(f.calls.filter(c => c.name === "detail").length, 1); assert.equal(f.controller.getSnapshot().editor.body, "Draft");
  const restored = fixture(); await restored.controller.start(); await restored.controller.open("campaign-A");
  assert.equal(restored.controller.getSnapshot().editor.body, "Saved body");
});

test("fixed private template escapes hostile copy and draft editor delegates lifecycle to original publication owner", async () => {
  const hostile = { heading: "<script>alert(1)</script>", body: "<img src=x onerror=alert(1)> https://external.invalid", ctaText: "<a href=x>Go</a>" };
  const markup = renderToStaticMarkup(React.createElement(PrivateCampaignTemplate, { template: hostile, synthetic: true }));
  assert.match(markup, /&lt;script&gt;/); assert.equal(markup.includes("<script>"), false); assert.equal(markup.includes("<img"), false); assert.equal(markup.includes("<a "), false);
  const f = fixture(); await f.controller.start(); await f.controller.open("campaign-A");
  for (const label of ["提交审核", "发布", "撤回", "导出"]) assert.equal(buttons(f).some(b => text(b) === label), false);
  assert.match(html(f), /保存准确版本后，前往发布与渠道指引/); assert.match(html(f), /私有标准模板/); assert.match(html(f), /业务数据/); assert.doesNotMatch(html(f), /合成数据/);
  const denied = html(f, { permissions: { view: false, operate: false } }); assert.equal(denied.includes("Saved body"), false);
  assert.match(html(f, { permissions: { view: true, operate: false } }), /当前为只读/);
});

test("empty/loading/failure state is honest and current 403 clears sensitive module state", async () => {
  const empty = fixture({ list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }) }); await empty.controller.start();
  assert.match(html(empty, { sources: [] }), /暂无活动草稿/); assert.match(html(empty, { sources: [] }), /暂无可用于新建/);
  const failed = fixture({ list: async () => { throw { status: 503 }; } }); await failed.controller.start(); assert.match(html(failed), /role="alert"/);
  const denied = fixture({ update: async () => { throw { status: 403 }; } }); await denied.controller.open("campaign-A"); denied.controller.edit("body", "Sensitive draft");
  await denied.controller.save(); assert.equal(denied.controller.getSnapshot().editor.body, ""); assert.equal(denied.controller.getSnapshot().detail, null);
});
