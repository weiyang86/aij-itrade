import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../../apps/api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessSearchPanel, BusinessSearchView } = require("./panel.tsx");
const { createBusinessSearchController } = require("./state.ts");
const { createBusinessSearchApi } = require("./api.ts");
const { validateSearchPage, searchUrl, searchTarget, searchText } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { generateBusinessSearchContractSamples } = require("../../../../../../apps/api/src/plugins/ai-itrade/business-search/generate-contract-samples.ts");
const { createClientApi } = require("../../../../../../packages/sdk/dist/index.cjs");
const samples = JSON.parse(readFileSync(new URL("../../../../../../apps/api/src/plugins/ai-itrade/business-search/contract-samples.json", import.meta.url), "utf8"));
const wire = value => JSON.parse(JSON.stringify(value));
const query = (patch = {}) => ({ kind: "marketing-task", q: samples.normalized.q, page: 1, pageSize: 20, ...patch });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  const opens = [], changes = [], calls = [];
  const api = { search: async (...args) => { calls.push(args); return wire(samples.defaultList); },
    open: (page, item, sink) => { assert.ok(page.items.includes(item)); sink(searchTarget(item)); }, ...overrides };
  const props = { api, enterpriseId: "enterprise-A", identityKey: "identity-A", onOpen: t => opens.push(t), onQueryChange: q => changes.push(q), ...patch };
  const c = createBusinessSearchController(props);
  return { api, props, c, opens, changes, calls };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessSearchView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("frontend consumes checked producer samples from actual serializer and envelopes without casting pages to arrays", async () => {
  assert.deepEqual(samples, await generateBusinessSearchContractSamples());
  for (const [key, q] of [["list", query({ pageSize: 2 })], ["defaultList", query()], ["empty", query()],
    ["lastPage", query({ page: 2, pageSize: 2 })], ["outOfRange", query({ page: 10000, pageSize: 2 })], ["trade", query({ kind: "trade-document" })]]) {
    const original = samples.envelopes[key].data;
    assert.equal(validateSearchPage(original, "enterprise-A", q), original, "fence receipt object identity is retained");
  }
  for (const bad of [[], { ...samples.defaultList, total: 3 }, { ...samples.defaultList, page: 2 }, { ...samples.defaultList, items: [samples.item] },
    { ...samples.trade, items: [{ ...samples.trade.items[0], enterpriseId: "foreign" }] },
    { ...samples.trade, items: [{ ...samples.trade.items[0], kind: "all" }] },
    { ...samples.defaultList, items: samples.defaultList.items.map(r => ({ ...r, draft: "private" })) }]) {
    assert.throws(() => validateSearchPage(bad, "enterprise-A", query()));
  }
  const abort = new AbortController(); abort.abort();
  assert.throws(() => validateSearchPage(samples.defaultList, "enterprise-A", query(), abort.signal), { name: "AbortError" });
});

test("original SDK reads actual producer envelope, forwards signal/cookies and performs only bounded selected-kind GET", async () => {
  const previous = globalThis.fetch, calls = [], fence = new SideEffectFence(); fence.activate();
  globalThis.fetch = async (url, init) => { calls.push([url, init]); return new Response(JSON.stringify(samples.envelopes.defaultList), { status: 200 }); };
  try {
    const transport = createClientApi(() => "https://contract.invalid/api"), api = createBusinessSearchApi(transport, fence);
    const abort = new AbortController(), value = await api.search("enterprise-A", query(), abort.signal);
    assert.equal(validateSearchPage(value, "enterprise-A", query()), value);
    const [url, init] = calls[0], parsed = new URL(url);
    assert.equal(parsed.pathname, "/api/client/ai-itrade/business-search");
    assert.deepEqual(Object.fromEntries(parsed.searchParams), { enterpriseId: "enterprise-A", ...query(), page: "1", pageSize: "20" });
    assert.equal(init.method, "GET"); assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); assert.equal(init.signal, abort.signal);
    let target; api.open(value, value.items[0], v => { target = v; });
    assert.equal(target.revision, 3); assert.match(target.href, /^\/ai-itrade\/marketing\?enterpriseId=enterprise-A&recordId=task-B&revision=3$/);
    assert.throws(() => api.open(value, value.items[0], () => assert.fail("one-use original receipt")), { name: "AbortError" });
  } finally { globalThis.fetch = previous; }
});

test("navigation helpers validate selectors and carry original enterprise, record and revision", () => {
  assert.match(searchUrl({ enterpriseId: "enterprise-A", kind: "trade-document", q: "  Ａ %_\\' 中😀  ", page: 2 }), /^\/ai-itrade\/search\?/);
  const url = new URL(searchUrl({ enterpriseId: "enterprise-A", q: "  Ａ %_\\' 中😀  " }), "https://contract.invalid");
  assert.equal(url.searchParams.get("q"), "A %_\\' 中😀");
  assert.match(searchTarget(samples.trade.items[0]).href, /^\/ai-itrade\/trade-documents\?/);
  for (const bad of [{ enterpriseId: "../foreign" }, { enterpriseId: "enterprise-A", kind: "all" }, { enterpriseId: "enterprise-A", q: " " },
    { enterpriseId: "enterprise-A", page: 0 }, { enterpriseId: "enterprise-A", page: 10001 }, { enterpriseId: "enterprise-A", pageSize: 51 }]) assert.throws(() => searchUrl(bad));
  assert.throws(() => searchTarget({ ...samples.item, id: "../../escape" }));
  assert.throws(() => searchTarget({ ...samples.item, revision: 0 }));
  assert.equal(searchText("😀".repeat(80)), "😀".repeat(80)); assert.equal(searchText("😀".repeat(81)), null);
});

test("empty input never queries; Enter intent submits normalized input and renders only authorized title text", async () => {
  const f = fixture(); await f.c.start(); await f.c.submit(f.props.onQueryChange); assert.equal(f.calls.length, 0);
  assert.match(html(f), /输入关键词并搜索/);
  f.c.edit(" \u3000 "); await f.c.submit(); assert.equal(f.calls.length, 0);
  f.c.edit("a".repeat(81)); await f.c.submit(); assert.match(html(f), /请输入 1–80/); assert.equal(f.calls.length, 0);
  f.c.edit(samples.request.q); await f.c.submit(f.props.onQueryChange);
  assert.equal(f.calls.length, 1); assert.deepEqual(f.calls[0].slice(0, 2), ["enterprise-A", query()]);
  assert.deepEqual(f.changes, [query()]);
  const rendered = html(f); assert.match(rendered, /共 2 条匹配记录/); assert.match(rendered, /&lt;script&gt;/); assert.doesNotMatch(rendered, /<script>|draft|private body/);
  assert.match(rendered, /role="search"/); assert.match(rendered, /type="submit"/); assert.match(rendered, /标题关键词/); assert.match(rendered, /记录类型/);
  f.c.open(f.c.getSnapshot().result.items[0], f.props.identityKey, f.props.enterpriseId, f.props.onOpen);
  assert.equal(f.opens[0].recordId, "task-B");
});

test("one explicit kind, exact pages and count alignment; changing kind does not combine totals or issue broad query", async () => {
  const f = fixture({ search: async (_e, q) => wire(q.kind === "trade-document" ? samples.trade : q.page === 1 ? samples.list : samples.lastPage) },
    { initialQuery: { q: samples.normalized.q, pageSize: 2 } });
  await f.c.start(f.props.onQueryChange); assert.equal(f.c.getSnapshot().result.total, 3);
  await f.c.page(2, f.props.onQueryChange); assert.equal(f.c.getSnapshot().result.items.length, 1); assert.equal(f.c.getSnapshot().result.page, 2);
  await f.c.page(0); assert.equal(f.c.getSnapshot().result.page, 2);
  await f.c.page(10001); assert.equal(f.c.getSnapshot().result.page, 2);
  f.c.selectKind("trade-document"); assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().draft, samples.normalized.q);
  await f.c.submit(f.props.onQueryChange); assert.equal(f.c.getSnapshot().result.total, 1); assert.match(html(f), /贸易文档共 1 条/);
});

test("latest query aborts previous request and late success cannot restore results or navigate", async () => {
  const wait = deferred(), signals = [];
  let calls = 0;
  const f = fixture({ search: async (_e, _q, signal) => { signals.push(signal); return ++calls === 1 ? wait.promise : wire(samples.defaultList); } });
  f.c.edit("first"); const first = f.c.submit(); assert.equal(f.c.getSnapshot().pending, true);
  f.c.edit("second"); const second = f.c.submit(); assert.equal(signals[0].aborted, true);
  await second; wait.resolve(wire(samples.trade)); await first;
  assert.equal(f.c.getSnapshot().draft, "second"); assert.equal(f.c.getSnapshot().result.items[0].kind, "marketing-task");
  f.c.open(samples.trade.items[0], "identity-A", "enterprise-A", f.props.onOpen); assert.equal(f.opens.length, 0);
});

test("enterprise or identity replacement clears ALL input/results and ignores late success and failure", async () => {
  for (const change of [{ enterpriseId: "enterprise-B" }, { identityKey: "identity-B" }]) {
    for (const rejected of [false, true]) {
      const wait = deferred(); let signal;
      const f = fixture({ search: async (_e, _q, s) => { signal = s; return wait.promise; } });
      f.c.edit("private query"); const pending = f.c.submit();
      const next = { ...f.props, ...change }; f.c.bind(next); await f.c.start();
      assert.equal(signal.aborted, true); assert.equal(f.c.getSnapshot().draft, ""); assert.equal(f.c.getSnapshot().result, null);
      if (rejected) wait.reject({ status: 403, message: "private error" }); else wait.resolve(wire(samples.defaultList));
      await pending;
      assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().error, null); assert.equal(f.c.getSnapshot().result, null);
      f.c.open(samples.item, "identity-A", "enterprise-A", f.props.onOpen); assert.equal(f.opens.length, 0);
    }
  }
});

test("view hides old title/input immediately on binding change, including before effect cleanup", async () => {
  const f = fixture(); f.c.edit(samples.normalized.q); await f.c.submit();
  const markup = renderToStaticMarkup(React.createElement(BusinessSearchView, { props: { ...f.props, identityKey: "identity-B" }, state: f.c.getSnapshot(), controller: f.c }));
  assert.doesNotMatch(markup, /task-B|&lt;script&gt;|100%/);
  f.c.dispose(); f.c.open(samples.item, "identity-A", "enterprise-A", f.props.onOpen); assert.equal(f.opens.length, 0);
});

test("a synchronous identity change during the host query callback cannot send an old query under the new enterprise", async () => {
  const f = fixture(); f.c.edit("private query");
  await f.c.submit(() => f.c.bind({ ...f.props, enterpriseId: "enterprise-B", identityKey: "identity-B" }));
  assert.equal(f.calls.length, 0); assert.equal(f.c.getSnapshot().draft, ""); assert.equal(f.c.getSnapshot().result, null);
});

test("same original fence rejects late success/403 and stale navigation without revoking new identity", async () => {
  for (const rejected of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createBusinessSearchApi(async () => wait.promise, fence, () => denied++);
    const pending = api.search("enterprise-A", query());
    fence.invalidate(); fence.activate();
    if (rejected) wait.reject({ status: 403 }); else wait.resolve(wire(samples.defaultList));
    await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate();
  const api = createBusinessSearchApi(async () => wire(samples.defaultList), fence);
  const result = await api.search("enterprise-A", query()); fence.invalidate(); fence.activate();
  assert.throws(() => api.open(result, result.items[0], () => assert.fail("stale navigation")), { name: "AbortError" });
  const abort = new AbortController(), wait = deferred();
  const late = createBusinessSearchApi(async () => wait.promise, fence).search("enterprise-A", query(), abort.signal);
  abort.abort(); wait.resolve(wire(samples.defaultList)); await assert.rejects(late, { name: "AbortError" });
});

test("original error envelopes produce bounded failures with input retained; current auth denial clears results", async () => {
  for (const [name, sample] of Object.entries(samples.errors)) {
    const previous = globalThis.fetch, fence = new SideEffectFence(); fence.activate(); let denied = 0;
    globalThis.fetch = async () => new Response(JSON.stringify(sample.body), { status: sample.status, headers: sample.headers });
    try {
      const api = createBusinessSearchApi(createClientApi(() => "https://contract.invalid/api"), fence, () => denied++), f = fixture({}, { api });
      f.c.edit("retained input"); await f.c.submit();
      assert.equal(f.c.getSnapshot().draft, "retained input"); assert.equal(f.c.getSnapshot().result, null);
      assert.equal(f.c.getSnapshot().denied, [401, 403].includes(sample.status), name);
      assert.equal(denied, [401, 403].includes(sample.status) ? 1 : 0);
      assert.doesNotMatch(html(f), /correlationId|HOST_UNAVAILABLE|SCOPE_REQUIRED/);
    } finally { globalThis.fetch = previous; }
  }
  let attempts = 0;
  const f = fixture({ search: async () => { if (++attempts === 1) throw new Error("untrusted server body"); return wire(samples.defaultList); } });
  f.c.edit("retained"); await f.c.submit(); assert.match(html(f), /保留关键词后重试/); assert.doesNotMatch(html(f), /untrusted server/);
  await f.c.retry(); assert.equal(f.c.getSnapshot().result.total, 2);
});

test("empty/out-of-range pages keep total and page; missing context does not fetch; CSS defines 390/1440 responsive intent", async () => {
  const f = fixture({ search: async () => wire(samples.empty) }); f.c.edit("none"); await f.c.submit();
  assert.match(html(f), /当前页没有匹配记录/); assert.match(html(f), /共 0 条/);
  const out = fixture({ search: async () => wire(samples.outOfRange) }, { initialQuery: { q: "none", page: 10000, pageSize: 2 } });
  await out.c.start(); assert.match(html(out), /第 10000 页/); assert.match(html(out), /共 3 条/); assert.match(html(out), /上一页/);
  for (const patch of [{ identityKey: "" }, { enterpriseId: null }]) {
    const denied = fixture({}, patch); denied.c.edit("private"); await denied.c.submit(); assert.equal(denied.calls.length, 0);
    assert.match(renderToStaticMarkup(React.createElement(BusinessSearchPanel, denied.props)), /请先登录并选择企业/);
  }
  const css = readFileSync(new URL("./styles.module.css", import.meta.url), "utf8");
  assert.match(css, /max-width: 600px/); assert.match(css, /flex-basis: 100%/); assert.match(css, /overflow-wrap: anywhere/); assert.match(css, /focus-visible/);
  // Actual 1440/390 rendered browser and keyboard validation belongs to root's real route, NOT claimed here.
});
