import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { CampaignReviewPanel, CampaignReviewView } = require("./campaign-review.tsx");
const { createCampaignReviewController } = require("./campaign-review-state.ts");
const { createCampaignReviewApi } = require("./campaign-review-api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

const template = () => ({ heading: "<img src=x onerror=alert(1)>", body: "Original immutable source", ctaText: "Contact us" });
const row = (patch = {}) => ({ id: "review-A", enterpriseId: "enterprise-A", campaignId: "campaign-A", campaignRevision: 1, taskId: "task-A", generationId: "generation-A",
  sourceTaskRevision: 3, resultRevision: 2, templateHash: "a".repeat(64), template: template(), synthetic: true, createdByMemberId: "creator-A", submittedByMemberId: "submitter-A",
  submittedAt: "2026-11-29T12:00:00Z", status: "pending", decisionRevision: 0, decision: null, current: true, ...patch });
const draft = (patch = {}) => ({ campaign: { id: "campaign-A", enterpriseId: "enterprise-A", revision: 1, status: "draft", synthetic: true, ...patch }, template: template(), sourceText: "Server source" });
const decided = (body = {}, patch = {}) => row({ status: body.decision ?? "approved", decisionRevision: 1,
  decision: { decision: body.decision ?? "approved", reason: body.reason ?? "Reviewed", reviewerMemberId: "reviewer-A", decidedAt: "2026-11-29T12:01:00Z" }, ...patch });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, options = {}) {
  const calls = [];
  const methods = { draft: async () => draft(), list: async (_e, page) => ({ items: [row()], total: 1, page, pageSize: 20 }),
    detail: async () => row(), submit: async () => row(), decide: async (_id, body) => decided(body), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  const permissions = { view: true, operate: true, review: true, ...options.permissions };
  let keys = 0;
  const controller = createCampaignReviewController({ api, enterpriseId: "enterprise-A", permissions, requestKey: () => `review-request-key-${++keys}` });
  const props = { api, enterprise: { id: "enterprise-A", name: "授权企业 A", synthetic: true }, sessionKey: "session-A", memberId: "reviewer-A", permissions };
  return { api, calls, controller, props };
}
const html = f => renderToStaticMarkup(React.createElement(CampaignReviewView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(n => nodes(n, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
const tree = f => captureRender(CampaignReviewView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller });
const text = n => n == null || typeof n === "boolean" ? "" : typeof n !== "object" ? String(n) : Array.isArray(n) ? n.map(text).join("") : text(n.props?.children);

test("task flow shows the selected activity name without raw review, member or template identifiers", async () => {
  const review = fixture();
  await review.controller.start(); review.controller.editCampaignId("campaign-A"); await review.controller.loadDraft();
  await review.controller.open("campaign-A", "review-A");
  review.props.initialCampaignId = "campaign-A";
  const page = html(review);
  assert.match(page, /&lt;img/); assert.doesNotMatch(page, /campaign-A|review-A|creator-A|submitter-A|模板 SHA-256|活动编号/);
  review.props.initialCampaignId = undefined; assert.match(html(review), /活动编号/);
});

test("approval diagram describes actual enterprise permission queue without invented named routing or auto-publish", async () => {
  const f = fixture(); await f.controller.open("campaign-A", "review-A");
  const page = html(f);
  assert.match(page, /aria-label="活动审批流程"/); assert.match(page, /授权企业 A的营销审核队列/);
  assert.match(page, /未指定某一位审批人/); assert.match(page, /业务审核中心/);
  assert.match(page, /不是创建者或提交者/); assert.match(page, /不会自动发布/);
  assert.equal(nodes(tree(f), n => n.type === "li" && n.props["aria-current"] === "step").length, 1);
  assert.equal(f.calls.filter(x => x.name === "decide").length, 0);
  const denied = fixture({}, { permissions: { view: false } });
  assert.doesNotMatch(html(denied), /活动审批流程/);
});

test("same-namespace creator/submitter cannot activate review through the native form", async () => {
  for (const memberId of ["creator-A", "submitter-A"]) {
    const f = fixture(); f.props.memberId = memberId;
    await f.controller.open("campaign-A", "review-A"); f.controller.editReason("Previously typed opinion");
    const save = nodes(tree(f), n => n.type === "button" && text(n) === "保存审核决定")[0];
    assert.equal(save.props.disabled, true); assert.match(html(f), /另一位有权企业审核者/);
    nodes(tree(f), n => n.type === "form")[1].props.onSubmit({ preventDefault() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.calls.filter(c => c.name === "decide").length, 0);
  }
});

test("explicit scope retry preserves text and reauthorizes without restoring a denied record", async () => {
  let allowed = false;
  const f = fixture({ detail: async () => { throw { status: 404 }; },
    list: async () => { if (!allowed) throw { status: 403 }; return { items: [], total: 0, page: 1, pageSize: 20 }; } });
  f.controller.editReason("Unsent opinion"); await f.controller.open("campaign-A", "review-A");
  assert.equal(f.controller.getSnapshot().denied, true);
  await f.controller.retryScope(); assert.equal(f.controller.getSnapshot().denied, true);
  allowed = true; await f.controller.retryScope();
  const state = f.controller.getSnapshot();
  assert.equal(state.denied, false); assert.equal(state.selected, null); assert.deepEqual(state.page.items, []);
  assert.equal(state.reason, "Unsent opinion"); assert.equal(state.loaded, true);
});

test("adapter uses original ClientApi, encoded query, no-store, CSRF-compatible write bodies and fence", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createCampaignReviewApi(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal, b = { enterpriseId: "enterprise A", campaignId: "campaign/A", expectedRevision: 1, idempotencyKey: "review-request-key" };
  await api.draft("enterprise A", "campaign/A", signal); await api.list("enterprise A", 2, signal); await api.submit(b, signal);
  await api.detail("enterprise A", "campaign/A", "review/A", signal); await api.decide("review/A", { ...b, expectedDecisionRevision: 0, decision: "returned", reason: "Fix source" }, signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/campaigns/campaign%2FA?enterpriseId=enterprise+A");
  assert.equal(calls[1][0], "/client/plugins/ai-itrade/campaign-reviews?enterpriseId=enterprise+A&page=2&pageSize=20");
  assert.equal(calls[3][0], "/client/plugins/ai-itrade/campaign-reviews/review%2FA?enterpriseId=enterprise+A&campaignId=campaign%2FA");
  assert.equal(calls[4][0].endsWith("review%2FA/decision"), true);
  assert.deepEqual(JSON.parse(calls[2][1].body), b); assert.equal(calls[4][1].method, "POST");
  calls.forEach(c => { assert.equal(c[1].cache, "no-store"); assert.equal(c[1].signal, signal); });
});

test("late old identity success/401 cannot issue a response or invalidate new fence", async () => {
  for (const code of [200, 401]) {
    const waiting = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createCampaignReviewApi(() => waiting.promise, fence, () => denied++);
    const promise = api.list("enterprise-A", 1); fence.invalidate(); fence.activate();
    if (code === 200) waiting.resolve({}); else waiting.reject({ status: code });
    await assert.rejects(promise, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createCampaignReviewApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(api.list("enterprise-A", 1)); assert.equal(denied, 1); assert.throws(() => fence.begin());
});

test("submit loads real draft revision, waits for server, and presents pure text snapshot", async () => {
  const waiting = deferred(), f = fixture({ draft: async () => draft({ revision: 4 }), submit: () => waiting.promise });
  f.controller.editCampaignId("campaign-A"); await f.controller.loadDraft();
  const promise = f.controller.submit(); assert.equal(f.controller.getSnapshot().pending, "submit"); assert.equal(f.controller.getSnapshot().selected, null);
  assert.equal(f.calls.find(c => c.name === "submit").args[0].expectedRevision, 4);
  waiting.resolve(row({ campaignRevision: 4 })); await promise;
  assert.equal(f.controller.getSnapshot().selected.campaignRevision, 4); assert.match(html(f), /活动仍为草稿/);
  assert.ok(html(f).includes("&lt;img")); assert.equal(html(f).includes("<img"), false); assert.match(html(f), /业务数据/); assert.doesNotMatch(html(f), /合成数据/);
});

test("unknown submit result freezes exact request key/payload and safely retries", async () => {
  let count = 0; const f = fixture({ submit: async () => { if (!count++) throw { status: 503 }; return row(); } });
  f.controller.editCampaignId("campaign-A"); await f.controller.loadDraft(); await f.controller.submit();
  assert.equal(f.controller.getSnapshot().uncertain, true); f.controller.editCampaignId("foreign"); await f.controller.loadDraft();
  assert.equal(f.controller.getSnapshot().campaignId, "campaign-A"); await f.controller.submit();
  const calls = f.calls.filter(c => c.name === "submit"); assert.equal(calls.length, 2); assert.deepEqual(calls[0].args[0], calls[1].args[0]);
  assert.equal(f.controller.getSnapshot().uncertain, false);
});

test("409 preserves opinion and choice; explicit reload changes CAS without silently resubmitting", async () => {
  let reads = 0, decisions = 0;
  const f = fixture({ detail: async () => row({ campaignRevision: ++reads === 1 ? 1 : 2 }),
    decide: async (_id, body) => { if (++decisions === 1) throw { status: 409 }; return decided(body, { campaignRevision: body.expectedRevision }); } });
  await f.controller.open("campaign-A", "review-A"); f.controller.editReason("Human review opinion"); f.controller.chooseDecision("returned");
  await f.controller.decide(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().reason, "Human review opinion");
  await f.controller.decide(); assert.equal(decisions, 1);
  await f.controller.open("campaign-A", "review-A"); assert.equal(f.controller.getSnapshot().reason, "Human review opinion");
  assert.equal(f.controller.getSnapshot().decision, "returned"); assert.equal(f.controller.getSnapshot().selected.campaignRevision, 2);
  await f.controller.decide(); assert.equal(f.controller.getSnapshot().selected.status, "returned");
  assert.deepEqual(f.calls.filter(c => c.name === "decide").map(c => c.args[1].expectedRevision), [1, 2]);
});

test("uncertain decision freezes editor and retries original immutable payload", async () => {
  let count = 0; const f = fixture({ decide: async (_id, body) => { if (!count++) throw { status: 503 }; return decided(body); } });
  await f.controller.open("campaign-A", "review-A"); f.controller.editReason("Reviewed source"); await f.controller.decide();
  f.controller.editReason("Blocked"); f.controller.chooseDecision("returned"); await f.controller.open("campaign-A", "other-review");
  assert.equal(f.controller.getSnapshot().reason, "Reviewed source"); assert.equal(f.controller.getSnapshot().decision, "approved");
  await f.controller.decide(); const calls = f.calls.filter(c => c.name === "decide");
  assert.deepEqual(calls[0].args[1], calls[1].args[1]); assert.equal(f.controller.getSnapshot().selected.status, "approved");
});

test("operate alone cannot decide; view-only can read; current=false and decided versions disable decisions", async () => {
  for (const permissions of [{ view: true, operate: true, review: false }, { view: true, operate: false, review: true }, { view: false, operate: true, review: true }]) {
    const f = fixture({}, { permissions }); await f.controller.start(); await f.controller.open("campaign-A", "review-A");
    f.controller.editReason("Reviewed"); await f.controller.decide(); assert.equal(f.calls.some(c => c.name === "decide"), false);
    if (!permissions.view) assert.equal(f.calls.length, 0);
  }
  for (const a of [row({ current: false }), decided()]) {
    const f = fixture({ detail: async () => a }); await f.controller.open("campaign-A", "review-A"); f.controller.editReason("Reviewed"); await f.controller.decide();
    assert.equal(f.calls.some(c => c.name === "decide"), false);
    const button = nodes(tree(f), n => n.type === "button").find(n => text(n).includes("保存审核决定")); assert.equal(button.props.disabled, true);
  }
});

test("disposal/session switch drops late success and denial, new store remains empty", async () => {
  for (const code of [200, 401]) {
    const waiting = deferred(), old = fixture({ detail: () => waiting.promise });
    const open = old.controller.open("campaign-A", "review-A"); old.controller.dispose();
    const next = fixture();
    if (code === 200) waiting.resolve(row()); else waiting.reject({ status: 401 });
    await open; assert.equal(old.controller.getSnapshot().selected, null); assert.equal(next.controller.getSnapshot().selected, null);
    assert.equal(next.controller.getSnapshot().denied, false);
  }
});

test("refresh applies current=false to an open historical approval and disables old decisions", async () => {
  const f = fixture({ list: async () => ({ items: [row({ current: false })], total: 1, page: 1, pageSize: 20 }) });
  await f.controller.open("campaign-A", "review-A"); f.controller.editReason("Retained opinion"); await f.controller.list();
  assert.equal(f.controller.getSnapshot().selected.current, false); assert.equal(f.controller.getSnapshot().reason, "Retained opinion");
  await f.controller.decide(); assert.equal(f.calls.some(c => c.name === "decide"), false);
  assert.match(html(f), /旧批准不可发布/);
});

test("StrictMode setup/cleanup/setup restarts a store without admitting old requests", async () => {
  const waiting = deferred(); let calls = 0;
  const f = fixture({ list: async () => { if (!calls++) return waiting.promise; return { items: [], total: 0, page: 1, pageSize: 20 }; } });
  const first = f.controller.start(); f.controller.dispose(); await f.controller.start();
  waiting.resolve({ items: [row()], total: 1, page: 1, pageSize: 20 }); await first;
  assert.equal(f.controller.getSnapshot().loaded, true); assert.equal(f.controller.getSnapshot().page.items.length, 0);
});

test("401/403/404 hide prior snapshots, retain opinion and stop subsequent requests", async () => {
  for (const status of [401, 403, 404]) {
    const f = fixture({ decide: async () => { throw { status }; } }); await f.controller.start(); await f.controller.open("campaign-A", "review-A");
    f.controller.editReason("Preserve opinion"); await f.controller.decide();
    assert.equal(f.controller.getSnapshot().denied, true); assert.equal(f.controller.getSnapshot().selected, null);
    assert.equal(f.controller.getSnapshot().reason, "Preserve opinion"); assert.equal(html(f).includes("Original immutable source"), false);
    const count = f.calls.length; await f.controller.list(); await f.controller.decide(); assert.equal(f.calls.length, count);
  }
});

test("wrong enterprise/campaign/review/source-shape responses do not enter rendered state", async () => {
  for (const patch of [{ enterpriseId: "foreign" }, { campaignId: "foreign" }, { id: "foreign" }, { current: "true" }, { decisionRevision: 1 }, { template: { ...template(), html: "<script>" } }]) {
    const f = fixture({ detail: async () => row(patch) }); await f.controller.open("campaign-A", "review-A");
    assert.equal(f.controller.getSnapshot().selected, null); assert.ok(f.controller.getSnapshot().error);
  }
});

test("empty/loading/failure/readonly render, native keyboard forms/radios and focus styles", async () => {
  const waiting = deferred(), f = fixture({ list: () => waiting.promise }); const loading = f.controller.start();
  assert.match(html(f), /正在读取审核申请/); waiting.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await loading;
  assert.match(html(f), /暂无审核申请/);
  const fail = fixture({ list: async () => { throw { status: 503 }; } }); await fail.controller.start(); assert.match(html(fail), /role="alert"/);
  const readonly = fixture({}, { permissions: { operate: false, review: false } }); await readonly.controller.start(); assert.match(html(readonly), /当前只读/);
  const active = fixture(); await active.controller.open("campaign-A", "review-A"); active.controller.editReason("Keyboard opinion");
  const forms = nodes(tree(active), n => n.type === "form"), radios = nodes(tree(active), n => n.type === "input" && n.props.type === "radio");
  assert.equal(radios.length, 2); assert.equal(radios[0].props.name, radios[1].props.name);
  radios[1].props.onChange(); let prevented = false;
  forms[1].props.onSubmit({ preventDefault() { prevented = true; } }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(prevented, true); assert.equal(active.calls.find(c => c.name === "decide").args[1].decision, "returned");
  assert.match(readFileSync(new URL("./campaign-review.module.css", import.meta.url), "utf8"), /:focus-visible/);
  const noEnterprise = renderToStaticMarkup(React.createElement(CampaignReviewPanel, { ...active.props, enterprise: null })); assert.match(noEnterprise, /请选择有权查看的企业/);
});
