import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Reuse the actual Foundation heading source; do not require a package build for a scoped test.
const uiSource = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const uiModule = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(uiSource, { compilerOptions: { module: 1 } }).outputText)(require, uiModule, uiModule.exports);
const Module = require("node:module"), originalLoad = Module._load;
let ModelOperations, ModelOperationsView;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? uiModule.exports : originalLoad.call(this, name, ...args); };
  ({ ModelOperations, ModelOperationsView } = require("./model-operations.tsx"));
} finally { Module._load = originalLoad; }
const { createModelOperationsStore, safeSourceHref } = require("./state.ts");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const record = (patch = {}) => ({ runId: "run-A", agentCode: "itrade.marketing", agentRevision: 2, catalogVersion: 3,
  status: "unknown", budgetStatus: "reserved", failureCode: "timeout", modelCode: "model-a", createdAt: "2026-11-29T00:00:00Z", completedAt: null,
  estimatedCostNanos: "3500000", promptVersion: null, durationMs: null, auditIds: [], source: null, sourceStatus: "unmapped",
  traces: [{ id: "trace-A", attempt: 1, providerCode: "provider-a", modelCode: "model-a", status: "failed", failureCategory: "timeout",
    inputShape: { redacted: true, kind: "object", fieldCount: "1-4" }, outputShape: null,
    promptTokens: null, completionTokens: null, cachedTokens: null, costAmountNanos: null, costCurrency: null, costSource: "unreported" }], ...patch });
const page = (items = [record()], p = 1, pageSize = 25) => ({ items, total: 103, page: p, pageSize });
const metadata = (run = record()) => ({ format: "ai-itrade.run-metadata.v1", redacted: true, run });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(handler, canRead = true, canExport = true) {
  const calls = [];
  const api = async path => {
    calls.push(path); const custom = handler?.(path); if (custom !== undefined) return custom;
    return path.endsWith("/export") ? metadata() : path.endsWith("/run-A") ? record() : page();
  };
  return { calls, api, store: createModelOperationsStore(api, canRead, canExport) };
}
const html = (f, extra = {}) => renderToStaticMarkup(React.createElement(ModelOperationsView, { state: f.store.getSnapshot(), store: f.store, enabled: true, canExport: true, ...extra }));

test("controlled API uses exact GET paths, real pagination and only allowed Run filters; export is a fresh separately authorized request", async () => {
  const f = fixture(); await f.store.start();
  await f.store.apply({ status: "unknown", modelCode: "model-a", startAt: "2026-11-01T00:00:00Z", enterpriseId: "PRIVATE" });
  await f.store.list(3, 10); await f.store.read("run-A"); const downloads = [];
  await f.store.exportMetadata((value, filename) => downloads.push({ value, filename }));
  assert.deepEqual(f.calls, [
    "/plugins/ai-itrade/admin/model-operations/runs?page=1&pageSize=25",
    "/plugins/ai-itrade/admin/model-operations/runs?page=1&pageSize=25&status=unknown&modelCode=model-a&startAt=2026-11-01T00%3A00%3A00Z",
    "/plugins/ai-itrade/admin/model-operations/runs?page=3&pageSize=10&status=unknown&modelCode=model-a&startAt=2026-11-01T00%3A00%3A00Z",
    "/plugins/ai-itrade/admin/model-operations/runs/run-A", "/plugins/ai-itrade/admin/model-operations/runs/run-A/export",
  ]);
  assert.equal(downloads[0].filename, "run-run-A.json"); assert.deepEqual(downloads[0].value, metadata());
});
test("missing API, denied view/export and invalid Run ids never request or produce a download", async () => {
  const f = fixture(undefined, false, true); await f.store.start(); await f.store.read("run-A"); await f.store.exportMetadata(() => assert.fail());
  assert.equal(f.calls.length, 0);
  const denied = fixture(undefined, true, false); await denied.store.read("run-A"); await denied.store.exportMetadata(() => assert.fail()); assert.equal(denied.calls.length, 1);
  const noApi = createModelOperationsStore(undefined, true, true); await noApi.start(); assert.equal(noApi.getSnapshot().list, null);
  for (const id of ["../A", "A?x=y", "A/B", ""]) await denied.store.read(id); assert.equal(denied.calls.length, 1);
  const unconnected = renderToStaticMarkup(React.createElement(ModelOperations, { sessionKey: "live-A", canRead: true, canExport: true, canReadAudit: false }));
  assert.match(unconnected, /真实运行接口尚未接入/); assert.match(unconnected, /disabled/); assert.ok(!unconnected.includes("3500000"));
});
test("loading, empty and safe errors remain distinct; refresh clears stale detail and 401/403/404 never leak server text", async () => {
  const wait = deferred(), f = fixture(() => wait.promise); const pending = f.store.start();
  assert.equal(f.store.getSnapshot().listLoading, true); wait.resolve(page([], 1)); await pending;
  assert.match(html(f), /暂无匹配的持久化运行/);
  for (const status of [400, 401, 403, 404, 503]) {
    const failed = fixture(async () => { throw { status, message: "PRIVATE" }; }); await failed.store.start();
    assert.equal(failed.store.getSnapshot().list, null); assert.ok(failed.store.getSnapshot().error); assert.ok(!html(failed).includes("PRIVATE"));
  }
  const saved = fixture(); await saved.store.read("run-A"); await saved.store.list(); assert.equal(saved.store.getSnapshot().detail, null);
});
test("filter changes reject old list/detail/export results and any pending download", async () => {
  for (const target of ["list", "detail", "export"]) {
    const wait = deferred(); let hold = false;
    const f = fixture(path => hold && (target === "list" ? path.includes("?") && !path.includes("status=") : target === "detail" ? path.endsWith("/run-A") : path.endsWith("/export")) ? wait.promise : undefined);
    await f.store.start(); await f.store.read("run-A"); hold = true; const downloads = [];
    const pending = target === "list" ? f.store.list() : target === "detail" ? f.store.read("run-A") : f.store.exportMetadata(value => downloads.push(value));
    await f.store.apply({ status: "failed" }); wait.resolve(target === "list" ? page([record({ runId: "OLD" })]) : target === "detail" ? record() : metadata()); await pending;
    assert.equal(f.store.getSnapshot().filters.status, "failed"); assert.equal(f.store.getSnapshot().detail, null);
    assert.equal(downloads.length, 0); assert.ok(!JSON.stringify(f.store.getSnapshot()).includes("OLD"));
  }
});
test("session disposal, grant invalidation, closing and changing Run invalidate old exports without retaining download URLs", async () => {
  for (const action of ["dispose", "invalidate", "close", "other-run"]) {
    const wait = deferred(), f = fixture(path => path.endsWith("/export") ? wait.promise : path.endsWith("/run-B") ? record({ runId: "run-B" }) : undefined);
    await f.store.read("run-A"); const downloads = []; const pending = f.store.exportMetadata(value => downloads.push(value));
    if (action === "dispose") f.store.dispose(); else if (action === "invalidate") f.store.invalidate(); else if (action === "close") f.store.closeDetail(); else await f.store.read("run-B");
    wait.resolve(metadata()); await pending; assert.equal(downloads.length, 0); assert.ok(!Object.hasOwn(f.store.getSnapshot(), "downloadUrl"));
    if (action === "dispose") assert.equal(f.store.getSnapshot().detail, null);
  }
  const wait = deferred(), f = fixture(() => wait.promise); const pending = f.store.start(); f.store.dispose(); wait.resolve(page()); await pending;
  assert.equal(f.store.getSnapshot().list, null);
});
test("mismatched/malformed export and server rejection cannot download cached detail", async () => {
  for (const result of [metadata(record({ runId: "other" })), { ...metadata(), redacted: false }, { ...metadata(), format: "raw" }, null]) {
    const f = fixture(path => path.endsWith("/export") ? Promise.resolve(result) : undefined); await f.store.read("run-A");
    await f.store.exportMetadata(() => assert.fail()); assert.equal(f.store.getSnapshot().detail, null); assert.ok(f.store.getSnapshot().error);
  }
  const f = fixture(path => path.endsWith("/export") ? Promise.reject({ status: 403, message: "PRIVATE" }) : undefined);
  await f.store.read("run-A"); await f.store.exportMetadata(() => assert.fail()); assert.match(f.store.getSnapshot().error, /权限/);
});
test("rendering keeps unknown/failed and null costs truthful, safe links optional, and tables keyboard-scrollable", async () => {
  const f = fixture(); await f.store.read("run-A"); const rendered = html(f);
  for (const value of ["结果不确定", "保留预留", "0.003500 元", "未报告", "未建立可信业务映射", "未提供可访问的关联审计", "暂无匹配的持久化运行"]) assert.match(rendered, new RegExp(value));
  assert.match(rendered, /tabindex="0"/); assert.match(rendered, /关联 Trace 元数据/); assert.match(rendered, /未提供安全引用|未提供安全|未提供/);
  for (const href of ["https://evil", "//evil", "javascript:alert(1)", "/admin/plugins/ai-itrade/records/trade?enterpriseId=A&next=//evil"]) assert.equal(safeSourceHref(href), null);
  const href = "/admin/plugins/ai-itrade/records/marketing?enterpriseId=enterprise-A";
  const linked = fixture(path => path.endsWith("/run-A") ? record({ sourceStatus: "available", source: { kind: "marketing", href }, auditIds: ["audit-A"], status: "failed" }) : undefined);
  await linked.store.read("run-A"); assert.match(html(linked), /查看已授权的营销记录台账/); assert.match(html(linked), /audit-A/); assert.match(html(linked), /失败/);
  const unsafe = fixture(path => path.endsWith("/run-A") ? record({ sourceStatus: "available", source: { kind: "marketing", href: "https://evil" } }) : undefined);
  await unsafe.store.read("run-A"); assert.ok(!html(unsafe).includes("https://evil"));
});
test("same-session request closure can refresh, StrictMode cleanup can restart, and revalidation clears sensitive state", async () => {
  const f = fixture(); await f.store.start(); f.store.dispose(); f.store.activate();
  const calls = []; f.store.setApi(async path => { calls.push(path); return page(); }); await f.store.start(); assert.equal(calls.length, 1);
  f.store.accessFailed({ status: 401 }); assert.equal(f.store.getSnapshot().list, null); assert.equal(f.store.getSnapshot().detail, null); assert.match(f.store.getSnapshot().error, /重新登录/);
});
