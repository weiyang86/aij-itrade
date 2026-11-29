import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const uiSource = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const uiModule = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(uiSource, { compilerOptions: { module: 1 } }).outputText)(require, uiModule, uiModule.exports);
const Module = require("node:module"), load = Module._load;
let AdminEnterpriseOverview, AdminEnterpriseOverviewView;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? uiModule.exports : load.call(this, name, ...args); };
  ({ AdminEnterpriseOverview, AdminEnterpriseOverviewView } = require("./admin-enterprise-overview.tsx"));
} finally { Module._load = load; }
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createAdminEnterpriseOverviewStore } = require("./state.ts");
const enterprises = [{ id: "A", name: "企业 A", synthetic: true }, { id: "B", name: "企业 B", synthetic: false }];
const directory = (rows = enterprises) => ({ projectId: "trusted-project", enterprises: rows });
const page = (enterpriseId, total = 8) => ({ page: 1, pageSize: 1, total, items: total === 0 ? [] : [{ id: "record", enterpriseId }] });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(handler, allowedKinds = ["marketing", "trade"]) {
  const calls = [];
  const request = async (...args) => {
    calls.push(args); const [path] = args, custom = handler?.(path);
    if (custom !== undefined) return custom;
    return path.endsWith("/enterprises") ? directory() : page(new URL(path, "http://test").searchParams.get("enterpriseId"));
  };
  return { calls, request, store: createAdminEnterpriseOverviewStore(request, allowedKinds) };
}
const html = f => renderToStaticMarkup(React.createElement(AdminEnterpriseOverviewView,
  { state: f.store.getSnapshot(), store: f.store, onOpenLedger: () => {} }));

test("counts read original per-kind directories and pageSize=1 server total, never local item count or writes", async () => {
  const f = fixture(); await f.store.start();
  assert.deepEqual(f.calls, [
    ["/plugins/ai-itrade/admin/ledger/marketing/enterprises"], ["/plugins/ai-itrade/admin/ledger/trade/enterprises"],
    ["/plugins/ai-itrade/admin/ledger/marketing?enterpriseId=A&page=1&pageSize=1"],
    ["/plugins/ai-itrade/admin/ledger/trade?enterpriseId=A&page=1&pageSize=1"],
  ]);
  assert.equal(f.store.getSnapshot().counts.marketing.value, 8); assert.equal(f.store.getSnapshot().counts.trade.value, 8);
  assert.deepEqual(f.store.target("trade"), { kind: "trade", enterpriseId: "A" });
  const markup = html(f); assert.match(markup, /当前有效记录总量/); assert.match(markup, /不限定时间窗/);
  assert.match(markup, /其他统计未接入/); assert.ok(!markup.includes("近30天"));
});
test("directory union is selection only; a marketing grant never authorizes trade for that enterprise", async () => {
  const f = fixture(path => path.endsWith("/enterprises") ? directory(path.includes("/marketing/") ? [enterprises[0]] : [enterprises[1]]) : undefined);
  await f.store.start();
  assert.equal(f.store.getSnapshot().counts.trade.value, null); assert.equal(f.store.target("trade"), null);
  assert.equal(f.calls.filter(([path]) => path.includes("/trade?")).length, 0);
  await f.store.selectEnterprise("B");
  assert.equal(f.store.getSnapshot().counts.marketing.value, null); assert.equal(f.store.target("marketing"), null);
  assert.deepEqual(f.store.target("trade"), { kind: "trade", enterpriseId: "B" });
  assert.equal(f.calls.filter(([path]) => path.includes("/marketing?")).length, 1);
  const before = f.calls.length; await f.store.selectEnterprise("FOREIGN"); assert.equal(f.calls.length, before);
});
test("missing permission, empty directory, genuine zero, loading, 403 and unavailable remain distinguishable", async () => {
  const noPermission = fixture(undefined, []); await noPermission.store.start(); assert.equal(noPermission.calls.length, 0);
  assert.equal(noPermission.store.getSnapshot().counts.marketing.value, null); assert.match(html(noPermission), /没有营销台账权限/);
  const tradeOnly = fixture(undefined, ["trade"]); await tradeOnly.store.start(); assert.ok(tradeOnly.calls.every(([path]) => !path.includes("marketing")));
  const empty = fixture(() => directory([])); await empty.store.start(); assert.equal(empty.store.getSnapshot().counts.trade.value, null);
  assert.match(html(empty), /暂无明确授权的企业/);
  const zero = fixture(path => path.endsWith("/enterprises") ? undefined : page("A", 0)); await zero.store.start();
  assert.equal(zero.store.getSnapshot().counts.trade.value, 0); assert.match(html(zero), /当前没有有效记录/);
  for (const status of [403, 503]) {
    const denied = fixture(async () => { throw { status, message: "SECRET" }; }); await denied.store.start();
    assert.equal(denied.store.getSnapshot().counts.trade.value, null); assert.equal(denied.store.target("trade"), null);
    assert.match(html(denied), status === 403 ? /授权已变化/ : /未接入或暂不可用/); assert.ok(!html(denied).includes("SECRET"));
  }
  const wait = deferred(), loading = fixture(path => path.endsWith("/enterprises") ? undefined : wait.promise);
  const pending = loading.store.start(); await tick();
  assert.equal(loading.store.getSnapshot().counts.trade.value, null); assert.match(html(loading), /aria-busy="true"/);
  wait.resolve(page("A", 0)); await pending;
});
test("enterprise changes synchronously clear both values and discard older totals and denied responses", async () => {
  for (const staleReject of [false, true]) {
    const wait = deferred(); let hold = false;
    const f = fixture(path => hold && path.includes("enterpriseId=A") ? wait.promise : undefined);
    await f.store.start(); hold = true;
    const old = f.store.selectEnterprise("A"), next = f.store.selectEnterprise("B");
    assert.equal(f.store.getSnapshot().enterpriseId, "B"); assert.equal(f.store.getSnapshot().counts.trade.value, null);
    if (staleReject) wait.reject({ status: 401 }); else wait.resolve(page("A", 999));
    await Promise.all([old, next]);
    assert.equal(f.store.getSnapshot().enterpriseId, "B"); assert.equal(f.store.getSnapshot().counts.trade.value, 8);
    assert.ok(!JSON.stringify(f.store.getSnapshot()).includes("999"));
  }
});
test("refresh drops every old directory/count and disposed identity/request cannot populate a new store", async () => {
  const directoryWait = deferred(); let hold = false;
  const f = fixture(path => hold && path.endsWith("/enterprises") ? directoryWait.promise : undefined);
  await f.store.start(); hold = true; const pending = f.store.refresh();
  assert.equal(f.store.getSnapshot().enterpriseId, ""); assert.equal(f.store.getSnapshot().counts.trade.value, null);
  assert.deepEqual(f.store.getSnapshot().directories.trade.enterprises, []);
  f.store.dispose(); const fresh = fixture(undefined, ["trade"]); await fresh.store.start();
  directoryWait.resolve(directory([{ id: "OLD", name: "old", synthetic: true }])); await pending;
  assert.ok(!JSON.stringify(fresh.store.getSnapshot()).includes("OLD")); assert.equal(fresh.store.getSnapshot().enterpriseId, "A");
  const base = { request: f.request, identityKey: "session-A", allowedKinds: ["marketing"], onOpenLedger() {} };
  const a = AdminEnterpriseOverview(base), b = AdminEnterpriseOverview({ ...base, identityKey: "session-B" }), c = AdminEnterpriseOverview({ ...base, allowedKinds: ["trade"] });
  assert.notEqual(a.key, b.key); assert.notEqual(a.key, c.key);
  // Server rendering a fresh request starts blank; effects may only load through that request after mount.
  const markup = renderToStaticMarkup(React.createElement(AdminEnterpriseOverview, { ...base, request: fresh.request }));
  assert.ok(!markup.includes("企业 A"));
});
test("403 removes only the rejected function's directory/count; onDenied is notification only", async () => {
  let deny = false, notifications = 0;
  const f = fixture(path => deny && path.includes("/trade?") ? Promise.reject({ status: 403 }) : undefined);
  f.store.setOnDenied(() => { notifications++; throw new Error("notification failure"); });
  await f.store.start(); deny = true; await f.store.selectEnterprise("A");
  assert.equal(notifications, 1); assert.equal(f.store.getSnapshot().counts.trade.value, null);
  assert.deepEqual(f.store.getSnapshot().directories.trade.enterprises, []); assert.equal(f.store.target("trade"), null);
  assert.equal(f.store.getSnapshot().counts.marketing.value, 8); assert.deepEqual(f.store.target("marketing"), { kind: "marketing", enterpriseId: "A" });
});
test("401 clears both functions and late parallel responses cannot restore authorization", async () => {
  const wait = deferred(); let deny = false;
  const f = fixture(path => !deny || path.endsWith("/enterprises") ? undefined : path.includes("/marketing?") ? Promise.reject({ status: 401 }) : wait.promise);
  await f.store.start(); deny = true; const pending = f.store.selectEnterprise("A"); await tick();
  assert.equal(f.store.getSnapshot().enterpriseId, ""); assert.equal(f.store.getSnapshot().counts.marketing.value, null);
  wait.resolve(page("A", 99)); await pending;
  assert.equal(f.store.getSnapshot().counts.trade.value, null); assert.equal(f.store.target("trade"), null);
});
test("invalid totals/foreign rows fail closed; component keeps native keyboard controls and local responsive styles", async () => {
  for (const result of [page("FOREIGN"), page("A", -1), { ...page("A"), total: "8" }, { ...page("A"), items: [] }, { ...page("A"), pageSize: 20 }]) {
    const f = fixture(path => path.endsWith("/enterprises") ? undefined : result); await f.store.start();
    assert.equal(f.store.getSnapshot().counts.trade.value, null); assert.equal(f.store.target("trade"), null);
  }
  const f = fixture(); await f.store.start(); const markup = html(f);
  assert.match(markup, /role="combobox"/); assert.match(markup, /aria-label="概览授权企业"/); assert.match(markup, /<button/);
  const css = readFileSync(new URL("./business-overview.module.css", import.meta.url), "utf8");
  assert.match(css, /max-width: 600px/); assert.match(css, /min-width: 0/); assert.match(css, /overflow-wrap: anywhere/);
});
