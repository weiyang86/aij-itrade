import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const require = createRequire(import.meta.url);
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true },
  moduleTypes: { [resolve(repository, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(repository, "packages/contracts/src/**/*.ts")]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: repository, paths: { "@aij/contracts": ["packages/contracts/src/index.ts"] } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const producer = resolve(process.env.API_PRODUCER_ROOT ?? repository, "apps/api/src/plugins/ai-itrade/enterprise-business-audit");
// Deliberately no frontend fixture fallback. These bytes come from the actual API serializer producer.
const samples = JSON.parse(readFileSync(resolve(producer, "contract-samples.json"), "utf8"));
const { createClientApi, ClientRequestFailure } = require(resolve(repository, "packages/sdk/src/index.ts"));
const C = require("./contract.ts"), { AUDIT_KINDS: kinds } = require("./types.ts");
const { createEnterpriseBusinessAuditApi: sdk, BUSINESS_AUDIT_PATH: base } = require("./api.ts");
const { createEnterpriseBusinessAuditStore: store, permittedKinds, failureMessage } = require("./state.ts");
const Module = require("node:module"), load = Module._load, ui = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(readFileSync(resolve(repository, "packages/ui/src/index.ts"), "utf8"), { compilerOptions: { module: 1 } }).outputText)(require, ui, ui.exports);
let View, AuditDetails;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? ui.exports : load.call(this, name, ...args); };
  ({ EnterpriseBusinessAuditView: View, AuditDetails } = require("./panel.tsx"));
} finally { Module._load = load; }
const React = require("react"), { renderToStaticMarkup: render } = require("react-dom/server");
const authority = { canReadAudit: true, canViewBusinessAudit: true, allowedKinds: kinds };
const k = kinds[0], q = samples.requests.list, id = samples.byKind[k].detail.id;
const initial = { kind: k, ...q };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, options = {}) {
  const calls = [], api = {
    async enterprises(kind, signal) { calls.push(["directory", kind, signal]); return structuredClone(samples.directory); },
    async list(kind, query, signal) { calls.push(["list", kind, query, signal]); return { ...structuredClone(samples.byKind[kind].list), page: query.page, pageSize: query.pageSize,
      scope: { enterpriseId: query.enterpriseId, kind, from: query.from, to: query.to } }; },
    async detail(kind, rid, query, signal) { calls.push(["detail", kind, rid, query, signal]); return structuredClone(samples.byKind[kind].detail); },
    ...overrides,
  };
  const props = { ...authority, api, identityKey: "synthetic-identity", ...options }, s = store(api, props, options.initial ?? initial, options);
  return { calls, api, props, s, html: () => render(React.createElement(View, { props, state: s.getSnapshot(), store: s })) };
}

test("effect replay revalidates URL selectors without reviving private results or late requests", async () => {
  const f = fixture(); await f.s.directory();
  assert.ok(f.s.getSnapshot().rows?.items.length);
  const late = deferred(); f.api.detail = async () => late.promise;
  const pending = f.s.detail(id); f.s.dispose();
  assert.equal(f.s.getSnapshot().rows, null); assert.equal(f.s.getSnapshot().enterpriseId, "");
  f.s.activate();
  assert.equal(f.s.getSnapshot().enterpriseId, q.enterpriseId);
  assert.equal(f.s.getSnapshot().directory, null); assert.equal(f.s.getSnapshot().rows, null);
  late.resolve(samples.byKind[k].detail); await pending;
  assert.equal(f.s.getSnapshot().detail, null);
  await f.s.directory(); assert.ok(f.s.getSnapshot().rows?.items.length);
});

test("actual A generator reproduces consumed DTO/serializer/interceptor/filter samples", async () => {
  assert.match(samples.provenance, /production DTO\/serializer\/global interceptor\/exception filter/);
  // Separate loader: the browser SDK needs .js -> .ts resolution, while Nest's native ESM dependencies do not.
  // Require the generator (not its CLI main) so this remains read-only in the API Writer's worktree.
  const script = `require(${JSON.stringify(require.resolve("ts-node"))}).register({transpileOnly:true,compilerOptions:{module:"commonjs",moduleResolution:"node",experimentalDecorators:true,emitDecoratorMetadata:true},moduleTypes:{${JSON.stringify(resolve(repository, "packages/contracts/src/**/*.ts"))}:"cjs"}});require(${JSON.stringify(require.resolve("tsconfig-paths"))}).register({baseUrl:${JSON.stringify(repository)},paths:{"@aij/contracts":["packages/contracts/src/index.ts"]}});require(${JSON.stringify(resolve(producer, "generate-contract-samples.ts"))}).generateBusinessAuditSamples().then(x=>process.stdout.write(JSON.stringify(x))).catch(e=>{console.error(e);process.exitCode=1;});`;
  const actual = JSON.parse(execFileSync(process.execPath, ["-e", script], { cwd: repository, encoding: "utf8", env: { ...process.env, TS_NODE_PROJECT: resolve(repository, "apps/api/tsconfig.json") } }));
  assert.deepEqual(actual, samples);
  assert.deepEqual(C.directory(samples.directory), samples.directory);
});
test("all four actual producer kinds pass original SDK envelopes: nonempty, empty, paging, detail and failed detail", async t => {
  const calls = [], c = new AbortController();
  for (const kind of kinds) {
    let wire = samples.envelopes.directory;
    t.mock.method(globalThis, "fetch", async (url, init) => { calls.push([url, init]); return new Response(JSON.stringify(wire)); });
    const api = sdk(createClientApi(() => "https://fixture.invalid/api"));
    assert.deepEqual(await api.enterprises(kind, c.signal), samples.directory);
    for (const key of ["list", "empty", "paged"]) {
      wire = samples.byKind[kind].envelopes[key];
      assert.deepEqual(await api.list(kind, { ...q, page: key === "paged" ? 2 : 1 }, c.signal), samples.byKind[kind][key]);
    }
    for (const key of ["detail", "failedDetail"]) {
      wire = samples.byKind[kind].envelopes[key];
      assert.deepEqual(await api.detail(kind, wire.data.id, q, c.signal), samples.byKind[kind][key]);
    }
    t.mock.restoreAll();
  }
  calls.forEach(([url, init]) => { assert.ok(url.startsWith(`https://fixture.invalid/api${base}/`)); assert.equal(init.signal, c.signal);
    assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); assert.equal(init.workspaceId, undefined); });
  assert.equal(new URL(calls[0][0]).pathname, `/api${base}/${k}/enterprises`);
  assert.deepEqual(Object.fromEntries(new URL(calls[1][0]).searchParams), Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])));
});
test("actual A exception envelopes preserve SDK status/code and use fixed safe UI errors", async t => {
  for (const sample of Object.values(samples.errors)) {
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(sample.body), { status: sample.status, headers: sample.headers }));
    await assert.rejects(sdk(createClientApi(() => "https://fixture.invalid/api")).enterprises(k, new AbortController().signal),
      e => e instanceof ClientRequestFailure && e.status === sample.status && e.code === sample.headers["X-AIJ-Error-Code"]);
    assert.match(failureMessage({ status: sample.status }), new RegExp(String(sample.status)));
    assert.doesNotMatch(failureMessage({ status: sample.status, message: "private-contact@example.test" }), /private-contact/);
    t.mock.restoreAll();
  }
});
test("query matches frozen DTO limits, timezone normalization, defaults and rejects arbitrary where/Workspace", () => {
  const draft = C.defaultDraft(Date.parse(q.to));
  assert.equal(Date.parse(draft.to) - Date.parse(draft.from), 7 * 86400000);
  assert.deepEqual(C.queryFromDraft(q.enterpriseId, draft), q);
  assert.equal(C.auditQuery({ ...q, from: "2026-11-24T08:00:00+08:00" }).from, q.from);
  assert.equal(C.auditQuery({ ...q, from: new Date(Date.parse(q.to) - 90 * 86400000).toISOString(), page: 10000, pageSize: 50 }).page, 10000);
  for (const patch of [{ workspaceId: "forged" }, { where: {} }, { kind: "all" }, { enterpriseId: "bad/route" }, { status: "error" },
    { correlationId: "cid*" }, { resourceId: "../record" }, { page: 0 }, { page: 10001 }, { pageSize: 51 },
    { from: "2026-02-30T00:00:00Z" }, { from: "2026-11-24T00:00:00" }, { from: q.to }, { from: "2026-08-01T00:00:00Z" }]) assert.throws(() => C.auditQuery({ ...q, ...patch }));
});
test("no parser accepts a paged envelope as array, unknown raw fields, foreign scope/CID, duplicate ID, invalid time or identity guesses", () => {
  const r = samples.byKind[k].detail, p = samples.byKind[k].list;
  for (const patch of [{ requestSummary: {} }, { prompt: "private" }, { headers: {} }, { contact: "private" }, { notes: "private" },
    { actor: { ...r.actor, email: "private" } }, { createdAt: "2026-02-30T00:00:00Z" }, { action: "<script>private</script>" },
    { source: { ...r.source, enterpriseId: "foreign" } }, { source: { ...r.source, kind: "all" } }]) assert.throws(() => C.row({ ...r, ...patch }, k, q));
  assert.throws(() => C.row(r, k, { ...q, resourceId: "foreign" }));
  assert.throws(() => C.row(r, k, { ...q, correlationId: "foreign" }));
  for (const patch of [{ items: {} }, { items: [r, r] }, { total: -1 }, { page: 2 }, { pageSize: 100 }, { scope: { ...p.scope, enterpriseId: "foreign" } }])
    assert.throws(() => C.auditPage({ ...p, ...patch }, k, q));
  assert.throws(() => C.auditPage({ ...p, page: 2 }, k, { ...q, page: 2 }));
  assert.throws(() => C.auditPage(samples.byKind[k].envelopes.list, k, q));
});
test("URL selectors never broaden original permissions or select an enterprise absent from service choices", async () => {
  const onlyTrade = { ...authority, allowedKinds: ["trade-document"] };
  assert.deepEqual(permittedKinds({ ...onlyTrade, canReadAudit: false }), []);
  const f = fixture({}, { ...onlyTrade, initial: { ...initial, enterpriseId: "foreign", allowedKinds: kinds, canReadAudit: true, where: "all" } });
  await f.s.directory();
  assert.equal(f.s.getSnapshot().kind, "trade-document"); assert.equal(f.s.getSnapshot().enterpriseId, "");
  assert.equal(f.calls.filter(c => c[0] === "list").length, 0); assert.match(f.s.getSnapshot().selectorNotice, /授权目录/);
  await f.s.chooseKind("marketing-task"); assert.equal(f.s.getSnapshot().kind, "trade-document");
  await f.s.chooseEnterprise("foreign"); assert.equal(f.calls.filter(c => c[0] === "list").length, 0);
});
test("revalidation/URL persistence uses only applied validated selectors; failed filter inputs survive", async () => {
  const selections = [], f = fixture({}, { onSelectionChange: value => selections.push(value) }); await f.s.directory();
  assert.deepEqual(Object.fromEntries(new URLSearchParams(selections.at(-1))), { kind: k, ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) });
  f.s.edit({ from: "invalid timestamp", resourceId: "bad/route" }); await f.s.submit();
  assert.equal(f.s.getSnapshot().draft.from, "invalid timestamp"); assert.equal(f.s.getSnapshot().rows, null); assert.match(f.s.getSnapshot().error, /90 天/);
  assert.equal(selections.length, 1);
  f.s.edit({ ...C.defaultDraft(Date.parse(q.to)) }); await f.s.submit(); assert.equal(f.s.getSnapshot().rows.total, 1);
});
test("paged list retains total and clamps an empty stale page to the actual final page", async () => {
  const pages = [], f = fixture({ async list(kind, query) { pages.push(query.page); return { ...samples.byKind[kind][query.page === 1 ? "list" : "paged"], page: query.page }; } });
  await f.s.directory(); await f.s.page(2, 20);
  assert.deepEqual(pages, [1, 2, 1]); assert.equal(f.s.getSnapshot().rows.total, 1); assert.equal(f.s.getSnapshot().page, 1);
  assert.match(f.html(), /共 1 条，当前显示 1–1 条/);
});
test("business kind changes abort pending list/detail, discard late successes and late denial", async () => {
  const pending = deferred(), f = fixture(); await f.s.directory();
  let signal; f.api.detail = async (_k, _id, _q, s) => { signal = s; return pending.promise; };
  const read = f.s.detail(id); await f.s.chooseKind("trade-document");
  assert.equal(signal.aborted, true); pending.reject({ status: 401 }); await read;
  assert.equal(f.s.getSnapshot().kind, "trade-document"); assert.equal(f.s.getSnapshot().rejected, false); assert.equal(f.s.getSnapshot().detail, null);
  const late = deferred(); f.api.list = async () => late.promise;
  const choosing = f.s.chooseEnterprise(q.enterpriseId); f.s.dispose(); late.resolve(samples.byKind["trade-document"].list); await choosing;
  assert.equal(f.s.getSnapshot().rows, null);
});
test("newer query cancels and discards an older list even if its transport ignores AbortSignal", async () => {
  const pending = deferred(), f = fixture(); await f.s.directory(); let signal;
  f.api.list = async (_k, _q, s) => { signal = s; return pending.promise; };
  const old = f.s.submit(); f.s.edit({ correlationId: "cid-sample" });
  f.api.list = async () => samples.byKind[k].list; await f.s.submit();
  assert.equal(signal.aborted, true); pending.reject({ status: 403 }); await old;
  assert.equal(f.s.getSnapshot().rows.total, 1); assert.equal(f.s.getSnapshot().rejected, false);
});
test("current 401/403 resets all private results, keeps drafts and notifies only the current identity", async () => {
  for (const status of [401, 403]) {
    const rejects = [], f = fixture({}, { onAccessRejected: s => rejects.push(s) }); await f.s.directory();
    f.s.edit({ correlationId: "cid-sample" }); f.api.list = async () => { throw { status }; }; await f.s.submit();
    const s = f.s.getSnapshot(); assert.equal(s.rows, null); assert.equal(s.directory, null); assert.equal(s.detail, null);
    assert.equal(s.draft.correlationId, "cid-sample"); assert.equal(s.rejected, true); assert.deepEqual(rejects, [status]); assert.match(s.error, new RegExp(String(status)));
  }
});
test("detail errors remain visible in an open modal and closing aborts/ignores late detail", async () => {
  const f = fixture(); await f.s.directory(); f.api.detail = async () => { throw { status: 404 }; }; await f.s.detail(id);
  assert.equal(f.s.getSnapshot().detailId, id); assert.match(f.s.getSnapshot().detailError, /404/);
  const pending = deferred(); let signal; f.api.detail = async (_k, _id, _q, s) => { signal = s; return pending.promise; };
  const read = f.s.detail(id); f.s.closeDetail(); assert.equal(signal.aborted, true); pending.resolve(samples.byKind[k].detail); await read;
  assert.equal(f.s.getSnapshot().detail, null); assert.equal(f.s.getSnapshot().detailId, "");
});
test("each source uses producer recordId and enterpriseId with fixed original ledger URLs, preserving campaign resource/record distinction", () => {
  const paths = ["marketing", "trade", "campaigns", "leads"];
  kinds.forEach((kind, index) => {
    const r = samples.byKind[kind].detail, url = new URL(C.sourceLedgerHref(r.source), "https://fixture.invalid");
    assert.equal(url.pathname, `/admin/plugins/ai-itrade/records/${paths[index]}`);
    assert.deepEqual(Object.fromEntries(url.searchParams), { enterpriseId: r.source.enterpriseId, recordId: r.source.recordId });
    if (kind === "marketing-campaign") assert.notEqual(r.resourceId, r.source.recordId);
  });
  assert.throws(() => C.sourceLedgerHref({ ...samples.byKind[k].detail.source, recordId: "https://foreign.invalid" }));
});
test("unavailable source stays disabled with reason; available source requires host permission and reauthentication callback", async () => {
  const opens = [], f = fixture({}, { canOpenSource: () => true, onOpenSource: async (s, signal) => opens.push([s, signal]) });
  await f.s.directory(); await f.s.detail(id); await f.s.openSource();
  assert.equal(opens.length, 1); assert.deepEqual(opens[0][0], samples.byKind[k].detail.source); assert.ok(opens[0][1] instanceof AbortSignal);
  f.api.detail = async () => ({ ...samples.byKind[k].detail, source: { ...samples.byKind[k].detail.source, available: false, reason: "原记录当前不可用" } });
  await f.s.detail(id); assert.equal(f.s.sourceDenial(f.s.getSnapshot().detail.source), "原记录当前不可用"); await f.s.openSource(); assert.equal(opens.length, 1);
  f.s.setPorts({ onOpenSource: async () => opens.push("forbidden") });
  assert.match(f.s.sourceDenial(samples.byKind[k].detail.source), /台账入口权限/);
});
test("SSR renders original AntD/Foundation patterns and only safe projection, escaped text and mobile/keyboard intent", async () => {
  const f = fixture(); await f.s.directory();
  const html = f.html(); assert.match(html, /企业业务审计/); assert.match(html, /Synthetic enterprise &lt;sample&gt;/); assert.match(html, /type="submit"/);
  assert.doesNotMatch(html, /localStorage|requestSummary|rawPrompt|<script>|导出/);
  const detail = render(React.createElement(AuditDetails, { row: { ...samples.byKind[k].detail, requestSummary: "PRIVATE_CANARY", notes: "PRIVATE_CANARY" } }));
  assert.doesNotMatch(detail, /PRIVATE_CANARY/); assert.match(detail, /身份未分类/);
  const css = readFileSync(resolve(here, "styles.module.css"), "utf8"), component = readFileSync(resolve(here, "panel.tsx"), "utf8");
  assert.match(css, /@media \(max-width: 600px\)/); assert.match(css, /overflow-wrap: anywhere/); assert.match(css, /focus-visible/);
  assert.match(component, /keyboard destroyOnHidden/); assert.match(component, /afterClose/); assert.match(component, /target\.focus\(\)/);
});
