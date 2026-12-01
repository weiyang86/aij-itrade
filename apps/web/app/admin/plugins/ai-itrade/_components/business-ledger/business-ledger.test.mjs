import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Compile the actual Foundation PageHeading source without writing package outputs or replacing its implementation.
const uiSource = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const uiModule = { exports: {} };
const uiCode = require("typescript").transpileModule(uiSource, { compilerOptions: { module: 1 } }).outputText;
new Function("require", "module", "exports", uiCode)(require, uiModule, uiModule.exports);
const Module = require("node:module"), load = Module._load;
let BusinessLedger, BusinessLedgerView;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? uiModule.exports : load.call(this, name, ...args); };
  ({ BusinessLedger, BusinessLedgerView } = require("./business-ledger.tsx"));
} finally { Module._load = load; }
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createBusinessLedgerStore } = require("./state.ts");
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const enterprises = [{ id: "A", name: "授权企业 A", synthetic: true }, { id: "B", name: "授权企业 B", synthetic: false }];
const row = (enterpriseId = "A", id = "record-A") => ({ id, title: "保存的记录", enterpriseId, enterpriseName: `授权企业 ${enterpriseId}`,
  ownerMemberId: "member-A", revision: 3, synthetic: true, createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:01:00Z" });
const page = (items = [], page = 1) => ({ items, total: items.length, page, pageSize: 20 });
const history = (patch = {}) => ({ id: "source:1", type: "source-version", revision: 1, sourceRevision: 1, generationId: null,
  actorMemberId: "member-A", createdAt: row().createdAt, body: { product: "原保存产品", languages: ["英语"], goal: "询盘" }, ...patch });
const detail = (record = row(), items = [history()]) => ({ record, history: page(items) });
function fixture(handler, kinds = ["marketing", "trade"], initialEnterpriseId, initialRecordId) {
  const calls = [];
  const request = async (...args) => {
    calls.push(args); const [path] = args;
    const custom = handler?.(...args); if (custom !== undefined) return custom;
    if (path.endsWith("/enterprises")) return { projectId: "project-A", enterprises };
    if (path.includes("/record-")) return path.includes("/audit") ? page([]) : detail();
    return page([row(new URL(path, "http://test").searchParams.get("enterpriseId"))]);
  };
  return { store: createBusinessLedgerStore(request, kinds, initialEnterpriseId, initialRecordId), request, calls, kinds };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessLedgerView, { state: f.store.getSnapshot(), store: f.store, allowedKinds: f.kinds }));

test("read-only request adapter uses exact host paths and enterprise pagination; no session or write method", async () => {
  const f = fixture(); await f.store.start(); await f.store.detail("record-A"); await f.store.audit(2);
  assert.deepEqual(f.calls.map(call => call[0]), [
    "/plugins/ai-itrade/admin/ledger/marketing/enterprises",
    "/plugins/ai-itrade/admin/ledger/marketing?enterpriseId=A&page=1&pageSize=20",
    "/plugins/ai-itrade/admin/ledger/marketing/record-A?enterpriseId=A&page=1&pageSize=20",
    "/plugins/ai-itrade/admin/ledger/marketing/record-A/audit?enterpriseId=A&page=2&pageSize=20",
  ]);
  assert.ok(f.calls.every(call => call.length === 1));
  assert.ok(!Object.hasOwn(f.store, "save") && !Object.hasOwn(f.store, "export"));
});
test("directory loading, authorized empty and failures are distinct without leaked errors or fabricated records", async () => {
  const wait = deferred(), f = fixture(path => path.endsWith("/enterprises") ? wait.promise : undefined);
  const loading = f.store.start(); assert.match(html(f), /正在验证授权企业/);
  wait.resolve({ projectId: "project-A", enterprises: [] }); await loading;
  assert.match(html(f), /暂无明确授权的企业/); assert.equal(f.calls.length, 1);
  const failed = fixture(async () => { throw { status: 503, message: "SECRET" }; }); await failed.store.start();
  assert.match(html(failed), /读取失败/); assert.ok(!html(failed).includes("SECRET")); assert.equal(failed.store.getSnapshot().list, null);
});
test("record empty/list loading/list failure and real saved source/result/report display", async () => {
  const wait = deferred(), f = fixture(path => !path.endsWith("/enterprises") ? wait.promise : undefined);
  const loading = f.store.start(); await tick(); assert.equal(f.store.getSnapshot().listLoading, true);
  wait.resolve(page([])); await loading; assert.match(html(f), /暂无已保存业务记录/);
  const saved = fixture(path => path.includes("/record-A?") ? detail(row(), [history(), history({ id: "result:1", type: "result-version", body: { text: "<script>saved</script>", language: "英语", runId: "run-A" } }),
    history({ id: "report:A", type: "report", body: { reportId: "report-A", format: "json", formatVersion: 1 } }),
    history({ id: "generation:A", type: "generation", body: { status: "failed", outcomeUncertain: true } })]) : undefined);
  await saved.store.start(); await saved.store.detail("record-A"); assert.match(html(saved), /原保存产品/);
  saved.store.selectHistory("result:1"); assert.match(html(saved), /&lt;script&gt;saved&lt;\/script&gt;/); assert.ok(!html(saved).includes("<script>"));
  saved.store.selectHistory("report:A"); assert.match(html(saved), /report-A/); assert.match(html(saved), /只读台账/);
  saved.store.selectHistory("generation:A"); assert.match(html(saved), /结果不确定/); assert.ok(!html(saved).includes(">failed<"));
});
test("enterprise change immediately clears all details/audit and rejects old list/detail/audit responses", async () => {
  for (const target of ["list", "detail", "audit"]) {
    const wait = deferred(); let hold = false;
    const f = fixture(path => {
      if (!hold) return undefined;
      if (target === "list" && path.includes("?enterpriseId=A") && !path.includes("/record-")) return wait.promise;
      if (target === "detail" && path.includes("/record-A?") ) return wait.promise;
      if (target === "audit" && path.includes("/audit")) return wait.promise;
    });
    await f.store.start(); await f.store.detail("record-A"); hold = true;
    const pending = target === "list" ? f.store.list() : target === "detail" ? f.store.detail("record-A") : f.store.audit();
    const changing = f.store.setEnterprise("B");
    assert.equal(f.store.getSnapshot().detail, null); assert.equal(f.store.getSnapshot().audit, null);
    wait.resolve(target === "detail" ? detail() : page([row()])); await Promise.all([pending, changing]);
    assert.equal(f.store.getSnapshot().enterpriseId, "B"); assert.equal(f.store.getSnapshot().detail, null);
    assert.equal(f.store.getSnapshot().list.items[0].enterpriseId, "B"); assert.equal(f.store.getSnapshot().audit, null);
  }
});
test("kind change re-reads authorized directory, drops old responses and forbids kinds outside host permission", async () => {
  const wait = deferred(); let calls = 0;
  const f = fixture(path => path.endsWith("/enterprises") && ++calls === 1 ? wait.promise : undefined);
  const old = f.store.start(); await f.store.setKind("trade"); wait.resolve({ projectId: "project-A", enterprises: [{ id: "OLD", name: "OLD" }] }); await old;
  assert.equal(f.store.getSnapshot().kind, "trade"); assert.equal(f.store.getSnapshot().enterpriseId, "A");
  assert.ok(!JSON.stringify(f.store.getSnapshot()).includes("OLD"));
  const restricted = fixture(undefined, ["trade"]); await restricted.store.start(); const before = restricted.calls.length;
  await restricted.store.setKind("marketing"); assert.equal(restricted.calls.length, before); assert.equal(restricted.store.getSnapshot().kind, "trade");
});
test("identity key remounts state synchronously and disposed requests never reach a new identity", async () => {
  const wait = deferred(), f = fixture(path => path.endsWith("/enterprises") ? wait.promise : undefined);
  const old = f.store.start(); f.store.dispose(); const fresh = fixture(); await fresh.store.start();
  wait.resolve({ projectId: "private-old", enterprises: [{ id: "OLD", name: "OLD" }] }); await old;
  assert.equal(f.store.getSnapshot().enterprises.length, 0); assert.equal(fresh.store.getSnapshot().enterpriseId, "A");
  const one = BusinessLedger({ request: f.request, identityKey: "session-A", allowedKinds: ["marketing"] });
  const two = BusinessLedger({ request: f.request, identityKey: "session-B", allowedKinds: ["marketing"] });
  assert.notEqual(one.key, two.key);
});
test("periodic host request closure updates preserve enterprise/details and use the latest original request", async () => {
  const f = fixture(); await f.store.start(); await f.store.setEnterprise("B");
  const calls = [];
  f.store.setRequest(async path => { calls.push(path); return page([row("B")]); });
  assert.equal(f.store.getSnapshot().enterpriseId, "B");
  await f.store.list(2); assert.equal(f.store.getSnapshot().enterpriseId, "B");
  assert.deepEqual(calls, ["/plugins/ai-itrade/admin/ledger/marketing?enterpriseId=B&page=2&pageSize=20"]);
});
test("initial enterprise selects the exact per-kind directory match; a denied target never silently opens another enterprise", async () => {
  const f = fixture(undefined, ["marketing"], "B"); await f.store.start();
  assert.equal(f.store.getSnapshot().enterpriseId, "B");
  assert.equal(f.calls[1][0], "/plugins/ai-itrade/admin/ledger/marketing?enterpriseId=B&page=1&pageSize=20");
  const g = fixture(path => path.includes("/trade/enterprises") ? { enterprises: [enterprises[0]] } : undefined, ["marketing", "trade"], "B");
  await g.store.start(); await g.store.setKind("trade");
  assert.equal(g.store.getSnapshot().enterpriseId, ""); assert.equal(g.store.getSnapshot().list, null);
  assert.match(html(g), /目标企业不在当前类别的授权目录/);
  assert.equal(g.calls.filter(call => call[0].includes("/trade?")).length, 0);
  const denied = fixture(undefined, ["trade"], "FOREIGN"); await denied.store.start();
  assert.equal(denied.calls.length, 1); assert.equal(denied.store.getSnapshot().enterpriseId, "");
  const first = BusinessLedger({ request: f.request, identityKey: "same", allowedKinds: ["trade"], initialEnterpriseId: "A" });
  const second = BusinessLedger({ request: f.request, identityKey: "same", allowedKinds: ["trade"], initialEnterpriseId: "B" });
  assert.notEqual(first.key, second.key);
});
test("report v2/v3 metadata shows original recognition and analysis references without introducing download controls", async () => {
  const refs = { id: "original-source", sourceRevision: 1, reviewedRevision: 2, revision: 1, runId: "original-run", traceId: "original-trace",
    promptVersion: "saved-prompt", confirmedBy: "original-confirmer" };
  const f = fixture(path => path.includes("/record-A?") ? detail(row(), [history({ id: "report:v3", type: "report", sourceRevision: 3,
    body: { reportId: "report-v3", format: "json", formatVersion: 3, recognition: refs, analysis: refs } })]) : undefined, ["trade"]);
  await f.store.start(); await f.store.detail("record-A");
  const markup = html(f);
  for (const value of ["report-v3", "original-run", "original-trace", "saved-prompt", "original-confirmer", "识别人工复核版本", "分析人工版本"]) assert.ok(markup.includes(value));
  assert.ok(!markup.includes("下载") && !markup.includes("导出链接"));
});
test("latest pagination/detail request wins and close discards late detail", async () => {
  const wait = deferred(); let hold = false;
  const f = fixture(path => hold && path.includes("page=2") ? wait.promise : undefined); await f.store.start(); hold = true;
  const old = f.store.list(2); await f.store.list(3); wait.resolve(page([row("A", "OLD")], 2)); await old;
  assert.equal(f.store.getSnapshot().list.items[0].id, "record-A");
  const details = deferred(), g = fixture(path => path.includes("/record-A?") ? details.promise : undefined);
  await g.store.start(); const pending = g.store.detail("record-A"); g.store.closeDetail(); details.resolve(detail()); await pending;
  assert.equal(g.store.getSnapshot().detail, null); assert.equal(g.store.getSnapshot().recordId, "");
});
test("401/403 clears sensitive enterprise/list/detail/audit and unknown errors produce no success", async () => {
  for (const status of [401, 403]) {
    let deny = false;
    const g = fixture(path => deny && path.includes("/audit") ? Promise.reject({ status, message: "COOKIE_SECRET" }) : undefined);
    await g.store.start(); await g.store.detail("record-A"); deny = true; await g.store.audit();
    const state = g.store.getSnapshot(); assert.equal(state.list, null); assert.equal(state.detail, null); assert.equal(state.audit, null);
    assert.deepEqual(state.enterprises, []); assert.match(state.error, /授权已变化/); assert.ok(!html(g).includes("COOKIE_SECRET"));
  }
});
test("host with no allowed kind makes zero requests; responsive rules and keyboard controls retain original semantics", async () => {
  const f = fixture(undefined, []); await f.store.start(); assert.equal(f.calls.length, 0); assert.match(html(f), /没有业务台账权限/);
  const g = fixture(); await g.store.start(); await g.store.detail("record-A"); const markup = html(g);
  assert.match(markup, /role="combobox"/); assert.match(markup, /<button/); assert.match(markup, /aria-label="授权企业"/);
  assert.ok(!markup.includes("下载") && !markup.includes("保存修改"));
  const css = readFileSync(new URL("./business-ledger.module.css", import.meta.url), "utf8");
  assert.match(css, /min-width: 0/); assert.match(css, /max-width: 600px/); assert.match(css, /overflow-wrap: anywhere/);
});

test("scoped source deep link can read a record outside the current page but never a foreign enterprise response", async () => {
  const f = fixture(path => path.includes("/record-off-page?") ? detail(row("A", "record-off-page")) : undefined, ["marketing"], "A", "record-off-page");
  await f.store.start(); assert.equal(f.store.getSnapshot().detail.record.id, "record-off-page");
  assert.ok(f.calls.some(([path]) => path.includes("/record-off-page?enterpriseId=A")));
  const bad = fixture(path => path.includes("/record-off-page?") ? detail(row("B", "record-off-page")) : undefined, ["marketing"], "A", "record-off-page");
  await bad.store.start(); assert.equal(bad.store.getSnapshot().detail, null); assert.ok(bad.store.getSnapshot().error);
});
test("source deep link does not fall back to another enterprise or retain denied/stale detail", async () => {
  const absent = fixture(undefined, ["marketing"], "FOREIGN", "record-off-page"); await absent.store.start();
  assert.equal(absent.calls.length, 1); assert.equal(absent.store.getSnapshot().detail, null);
  const wait = deferred(), late = fixture(path => path.includes("/record-off-page?") ? wait.promise : undefined, ["marketing"], "A", "record-off-page");
  const start = late.store.start(); await tick(); late.store.dispose(); wait.resolve(detail(row("A", "record-off-page"))); await start;
  assert.equal(late.store.getSnapshot().detail, null);
});
