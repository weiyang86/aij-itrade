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
const { createPublicationController } = require("./state.ts");
const { createCampaignPublicationApi } = require("./api.ts");
const { CampaignPublicationPanel, CampaignPublicationPanelView, PublicCampaignTemplate } = require("./campaign-publication-panel.tsx");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const template = { heading: "已批准活动", body: "正文\n第二行", ctaText: "联系咨询" };
const row = (patch = {}) => ({ id: "publication-A", enterpriseId: "enterprise-A", campaignId: "campaign-A", campaignRevision: 2, reviewId: "review-A",
  publicSlug: "abcdefghijklmnopqrstuvwxyz123456", template, synthetic: true, status: "published", revision: 1, publishedAt: "2026-11-29T00:00:00Z", withdrawnAt: null, ...patch });
const review = (patch = {}) => ({ id: "review-A", enterpriseId: "enterprise-A", campaignId: "campaign-A", campaignRevision: 2, template, synthetic: true, current: true, status: "approved", ...patch });
const retired = () => row({ status: "withdrawn", revision: 2, withdrawnAt: "2026-11-29T01:00:00Z" });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { resolve, reject, promise }; }
const error = status => Object.assign(new Error("Request failed"), { status });
function fixture(overrides = {}, options = {}) {
  const calls = [];
  const methods = { list: async (_id, page) => ({ items: [], total: 0, page, pageSize: 20 }),
    reviews: async (_id, page) => ({ items: [review()], total: 1, page, pageSize: 20 }), detail: async () => row(), publish: async () => row(), withdraw: async () => retired(), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([key, fn]) => [key, (...args) => { calls.push({ key, args }); return fn(...args); }]));
  let keys = 0;
  const controller = createPublicationController({ api, enterpriseId: "enterprise-A", canView: true, canOperate: true, requestKey: () => `publication-key-${++keys}`, ...options });
  const props = { enterprise: { id: "enterprise-A", name: "企业 A", synthetic: true }, sessionKey: "session-A", permissions: { view: true, operate: true }, api };
  return { controller, props, calls, api };
}
const html = (f, props = {}) => renderToStaticMarkup(React.createElement(CampaignPublicationPanelView, { props: { ...f.props, ...props }, controller: f.controller, state: f.controller.getSnapshot() }));

test("development effect replay restarts loading and an aborted first response cannot strand the panel", async () => {
  const old = deferred(); let reads = 0;
  const f = fixture({ list: async (_id, page) => ++reads === 1 ? old.promise : ({ items: [row()], total: 1, page, pageSize: 20 }) });
  const first = f.controller.start(); assert.equal(f.controller.getSnapshot().pending, "refresh");
  f.controller.dispose(); await f.controller.start();
  assert.equal(f.controller.getSnapshot().pending, null); assert.equal(f.controller.getSnapshot().loaded, true);
  assert.equal(f.controller.getSnapshot().publications.items[0].id, "publication-A");
  old.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await first;
  assert.equal(f.controller.getSnapshot().publications.items[0].id, "publication-A");
});

test("exact initial publication loads beyond the first page; disposed or superseded startup never opens it", async () => {
  const f = fixture(); await f.controller.start({ id: "publication-A", campaignId: "campaign-A" });
  assert.equal(f.controller.getSnapshot().selected.id, "publication-A");
  assert.deepEqual(f.calls.find(call => call.key === "detail").args.slice(0, 3), ["enterprise-A", "campaign-A", "publication-A"]);
  const old = deferred(), stale = fixture({ list: () => old.promise });
  const pending = stale.controller.start({ id: "publication-A", campaignId: "campaign-A" }); stale.controller.dispose();
  old.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await pending;
  assert.equal(stale.calls.filter(call => call.key === "detail").length, 0);
});

test("adapter uses original ClientApi routes, exact DTO, query encoding and AbortSignal", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createCampaignPublicationApi(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal;
  const publish = { enterpriseId: "enterprise A", campaignId: "campaign/A", reviewId: "review-A", expectedRevision: 2, idempotencyKey: "publication-key-01" };
  await api.reviews("enterprise A", 1, signal); await api.list("enterprise A", 2, signal); await api.detail("enterprise A", "campaign/A", "publication/A", signal);
  await api.publish(publish, signal); await api.withdraw("publication/A", { enterpriseId: "enterprise A", campaignId: "campaign/A", expectedPublicationRevision: 1, idempotencyKey: "withdraw-key-01" }, signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/campaign-reviews?enterpriseId=enterprise+A&page=1&pageSize=20");
  assert.equal(calls[1][0], "/client/plugins/ai-itrade/campaign-publications?enterpriseId=enterprise+A&page=2&pageSize=20");
  assert.equal(calls[2][0], "/client/plugins/ai-itrade/campaign-publications/publication%2FA?enterpriseId=enterprise+A&campaignId=campaign%2FA");
  assert.deepEqual(JSON.parse(calls[3][1].body), publish); assert.equal(calls[3][1].method, "POST");
  assert.ok(calls[4][0].endsWith("publication%2FA/withdraw")); assert.equal(calls[4][1].method, "POST");
  calls.forEach(call => assert.equal(call[1].signal, signal));
});

test("old session responses and denials cannot issue data or invalidate a new host fence", async () => {
  for (const rejected of [false, true]) {
    const waiting = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createCampaignPublicationApi(() => waiting.promise, fence, () => denied++);
    const pending = api.publish({}); fence.invalidate(); fence.activate();
    if (rejected) waiting.reject(error(403)); else waiting.resolve(row());
    await assert.rejects(pending, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createCampaignPublicationApi(async () => { throw error(401); }, fence, () => denied++);
  await assert.rejects(api.list("enterprise-A", 1)); assert.equal(denied, 1); assert.throws(() => fence.begin());
});

test("only current approved selection can publish; response must match enterprise/campaign/review/version", async () => {
  const f = fixture({ reviews: async () => ({ items: [review(), review({ id: "pending", status: "pending" }), review({ id: "stale", current: false })], total: 3, page: 1, pageSize: 20 }) });
  await f.controller.start(); f.controller.selectReview("pending"); await f.controller.publish(); assert.equal(f.calls.filter(c => c.key === "publish").length, 0);
  f.controller.selectReview("stale"); assert.equal(f.controller.getSnapshot().selectedReviewId, "");
  f.controller.selectReview("review-A"); await f.controller.publish();
  const call = f.calls.find(c => c.key === "publish");
  assert.deepEqual(call.args[0], { enterpriseId: "enterprise-A", campaignId: "campaign-A", reviewId: "review-A", expectedRevision: 2, idempotencyKey: "publication-key-1" });
  assert.equal(f.controller.getSnapshot().selected.status, "published");
  for (const patch of [{ enterpriseId: "enterprise-B" }, { campaignId: "campaign-B" }, { reviewId: "review-B" }, { campaignRevision: 3 }, { template: { ...template, href: "/admin" } }]) {
    const invalid = fixture({ publish: async () => row(patch) }); await invalid.controller.start(); invalid.controller.selectReview("review-A"); await invalid.controller.publish();
    assert.equal(invalid.controller.getSnapshot().selected, null); assert.ok(invalid.controller.getSnapshot().error);
  }
});

test("409 preserves selection and disables mutation until server refresh; no demo success", async () => {
  const f = fixture({ publish: async () => { throw error(409); } }); await f.controller.start(); f.controller.selectReview("review-A"); await f.controller.publish();
  const state = f.controller.getSnapshot(); assert.equal(state.selectedReviewId, "review-A"); assert.equal(state.conflict, true); assert.equal(state.selected, null);
  await f.controller.publish(); assert.equal(f.calls.filter(c => c.key === "publish").length, 1);
  assert.match(html(f), /role="alert"/); assert.match(html(f), /选择已保留/);
  await f.controller.refresh(); assert.equal(f.controller.getSnapshot().conflict, false); assert.equal(f.controller.getSnapshot().selectedReviewId, "review-A");
});

test("uncertain publish and withdrawal retry the exact original key; no editable cross-request drift", async () => {
  let attempts = 0;
  const f = fixture({ publish: async () => { if (++attempts === 1) throw error(503); return row(); } });
  await f.controller.start(); f.controller.selectReview("review-A"); await f.controller.publish(); assert.equal(f.controller.getSnapshot().uncertain, true);
  f.controller.selectReview("other"); assert.equal(f.controller.getSnapshot().selectedReviewId, "review-A");
  await f.controller.publish(); assert.equal(f.controller.getSnapshot().uncertain, false);
  const writes = f.calls.filter(c => c.key === "publish"); assert.deepEqual(writes[0].args[0], writes[1].args[0]);
  attempts = 0; f.api.withdraw = async (_id, body) => { f.calls.push({ key: "withdraw-retry", args: [body] }); if (++attempts === 1) throw error(503); return retired(); };
  await f.controller.withdraw(); assert.equal(f.controller.getSnapshot().uncertain, true); await f.controller.withdraw();
  assert.equal(f.controller.getSnapshot().selected.status, "withdrawn");
  const withdrawals = f.calls.filter(c => c.key === "withdraw-retry"); assert.deepEqual(withdrawals[0].args[0], withdrawals[1].args[0]);
  await f.controller.withdraw(); assert.equal(withdrawals.length, 2);
});

test("dispose/permission change cancel late identity and enterprise writes; read-only never mutates", async () => {
  for (const action of ["dispose", "revoke"]) {
    const waiting = deferred(), f = fixture({ publish: () => waiting.promise }); await f.controller.start(); f.controller.selectReview("review-A");
    const pending = f.controller.publish();
    if (action === "dispose") f.controller.dispose(); else f.controller.setPermissions(false, false);
    waiting.resolve(row()); await pending; assert.equal(f.controller.getSnapshot().selected, null); assert.equal(f.controller.getSnapshot().notice, null);
    assert.equal(f.calls.find(c => c.key === "publish").args[1].aborted, true);
  }
  const f = fixture({}, { canOperate: false }); await f.controller.start(); f.controller.selectReview("review-A"); await f.controller.publish(); await f.controller.withdraw();
  assert.equal(f.calls.filter(c => ["publish", "withdraw"].includes(c.key)).length, 0);
});

test("current denial clears records and selection, while stale denial never clears current identity", async () => {
  const f = fixture({ publish: async () => { throw error(403); } }); await f.controller.start(); f.controller.selectReview("review-A"); await f.controller.publish();
  assert.equal(f.controller.getSnapshot().selectedReviewId, ""); assert.deepEqual(f.controller.getSnapshot().reviews.items, []);
  const waiting = deferred(), current = fixture({ reviews: () => waiting.promise }); const pending = current.controller.start();
  current.controller.setPermissions(false, false); waiting.reject(error(403)); await pending; assert.equal(current.controller.getSnapshot().error, null);
});

test("public fixed template renders escaped text, C children and synthetic mark without executable URL/HTML", () => {
  const value = renderToStaticMarkup(React.createElement(PublicCampaignTemplate, { data: { publicationId: "p", ...template, heading: "<img src=x onerror=alert(1)>", body: "<script>alert(1)</script>", synthetic: true, publishedAt: "2026-11-29T00:00:00Z" } },
    React.createElement("form", { "aria-label": "访客留资" }, React.createElement("input", { name: "contact", "aria-label": "联系方式" }))));
  assert.match(value, /&lt;script&gt;/); assert.doesNotMatch(value, /<script|<img|href=|onerror="/); assert.match(value, /企业活动/); assert.doesNotMatch(value, /合成数据/); assert.match(value, /aria-label="访客留资"/);
});

test("form, loading, empty, error and keyboard semantics are present; CSS constrains narrow layouts", async () => {
  const empty = fixture({ reviews: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }) }); await empty.controller.start();
  assert.match(html(empty), /暂无发布记录/); assert.match(html(empty), /没有可发布/); assert.match(html(empty), /<label/); assert.match(html(empty), /<form/); assert.match(html(empty), /type="submit"/);
  const waiting = deferred(), loading = fixture({ list: () => waiting.promise }); const pending = loading.controller.start();
  assert.match(html(loading), /aria-busy="true"/); assert.match(html(loading), /正在读取/); waiting.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await pending;
  const denied = renderToStaticMarkup(React.createElement(CampaignPublicationPanel, { ...empty.props, permissions: { view: false, operate: false } })); assert.match(denied, /请选择有权查看/);
  const css = readFileSync(new URL("./styles.module.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width:760px\)/); assert.match(css, /grid-template-columns:minmax\(0,1fr\)/); assert.match(css, /:focus-visible/); assert.match(css, /overflow-wrap:anywhere/);
});
