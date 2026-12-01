import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../.."), require = createRequire(import.meta.url);
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
  moduleTypes: { [resolve(repository, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(repository, "packages/contracts/src/**/*.ts")]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: repository, paths: { "@aij/contracts": ["packages/contracts/src/index.ts"] } });
// Backend producer bytes only: no independent frontend wire fixture or fixture fallback.
const samples = JSON.parse(readFileSync(resolve(process.env.API_PRODUCER_ROOT ?? repository,
  "apps/api/src/plugins/ai-itrade/enterprise-audit-export/contract-samples.json"), "utf8"));
const { createClientApi, ClientRequestFailure } = require(resolve(repository, "packages/sdk/src/index.ts"));
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createEnterpriseAuditExportApi, ENTERPRISE_AUDIT_EXPORT_PATH } = require("./api.ts");
const { exportQuery, exportQueryFromAuditQuery, exportDirectory, validateAuditExport, exportDisabledReason, exportFailure } = require("./model.ts");
const { EnterpriseAuditExportToolbar } = require("./panel.tsx");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const kind = "marketing-task", query = samples.query, sample = samples.byKind[kind];
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function setup(request = async () => sample.value) {
  const fence = new SideEffectFence(), delivered = []; let denied = 0; fence.activate();
  const api = createEnterpriseAuditExportApi(request, fence, value => delivered.push(value), () => denied++);
  return { fence, api, delivered, denied: () => denied };
}
const props = (patch = {}) => ({ kind, query, directory: sample.directory, canExport: true, pending: false, onExport: () => {}, ...patch });
const html = patch => renderToStaticMarkup(React.createElement(EnterpriseAuditExportToolbar, props(patch)));

test("actual producer -> original SDK envelope -> runtime consumer; each click reauthorizes and uses same receipt sink", async t => {
  const calls = [], f = setup(createClientApi(() => "https://fixture.invalid/api"));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]); const k = url.split("business-audit/")[1].split("/")[0];
    return new Response(JSON.stringify(url.includes("export-directory") ? samples.byKind[k].directoryEnvelope : samples.byKind[k].envelope), { headers: { "content-type": "application/json" } });
  });
  for (const k of Object.keys(samples.byKind)) {
    const signal = new AbortController().signal;
    assert.deepEqual(await f.api.directory(k, signal), samples.byKind[k].directory);
    const value = await f.api.export(k, query, signal);
    assert.deepEqual(value, samples.byKind[k].value); assert.equal(f.delivered.length, Object.keys(samples.byKind).indexOf(k));
    f.api.deliver(value); assert.throws(() => f.api.deliver(value), { name: "AbortError" });
  }
  await f.api.export(kind, query); assert.equal(calls.length, 9);
  for (const [url, init] of calls) {
    assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); assert.equal(init.body, undefined);
    assert.doesNotMatch(url, /workspaceId|actorId|pageSize|page=/);
    if (!url.includes("export-directory")) {
      const u = new URL(url); assert.equal(u.pathname, `/api${ENTERPRISE_AUDIT_EXPORT_PATH}/${u.pathname.split("/").at(-2)}/export`);
      assert.deepEqual(Object.fromEntries(u.searchParams), query);
    }
  }
});
test("applied list filters are preserved while original pagination is deliberately removed", () => {
  const applied = { ...query, page: 2, pageSize: 20, status: "failed", resourceId: "object-exact", correlationId: "cid-exact" };
  const exported = exportQueryFromAuditQuery(applied);
  assert.deepEqual(exported, { ...query, status: "failed", resourceId: "object-exact", correlationId: "cid-exact" });
  assert.throws(() => exportQuery(applied));
  for (const extra of [{ workspaceId: "other" }, { actorId: "other" }, { from: undefined }, { to: "2026-11-24" }, { status: "pending" }])
    assert.throws(() => exportQuery({ ...query, ...extra }));
});
test("kind-bound export directory and explicit capability control the button", () => {
  assert.deepEqual(exportDirectory(sample.directory, kind), sample.directory);
  assert.throws(() => exportDirectory(sample.directory, "trade-document"));
  for (const patch of [{ canExport: false }, { directory: null }, { directory: { ...sample.directory, enterprises: [] } },
    { directory: samples.byKind["trade-document"].directory }, { query: null }, { kind: null }, { onExport: undefined }, { pending: true }]) {
    assert.ok(exportDisabledReason(props(patch))); assert.match(html(patch), /<button[^>]*disabled=""/);
  }
  assert.equal(exportDisabledReason(props()), ""); assert.doesNotMatch(html(), /<button[^>]*disabled=""/);
  assert.match(html({ directory: null }), /重新验证当前功能的导出企业授权/);
});
test("controlled toolbar renders bounded current-filter text and accessible failures", () => {
  assert.match(html(), /导出脱敏 CSV/); assert.match(html(), /当前已应用筛选/); assert.match(html(), /500 条/);
  assert.match(html({ error: exportFailure({ status: 409 }) }), /role="alert"/);
  assert.match(html({ error: exportFailure({ status: 409 }) }), /缩短时间范围/);
  assert.match(html({ notice: "已下载 2 条脱敏审计记录。" }), /role="status"/);
  const expected = "<script>secret</script>", safeHtml = html({ error: expected });
  assert.doesNotMatch(safeHtml, /<script>/); assert.match(safeHtml, /&lt;script&gt;/);
});
test("controlled click rechecks disabled context before calling host", () => {
  let called = 0;
  for (const canExport of [false, true]) {
    const view = EnterpriseAuditExportToolbar(props({ canExport, onExport: () => called++ }));
    const button = view.props.children[0].props.children[0]; button.props.onClick();
  }
  assert.equal(called, 1);
});
test("scope/filename/header/count/extra fields mismatch fail before issuing a receipt", async () => {
  const v = sample.value;
  for (const patch of [{ filename: "../../audit.csv" }, { contentType: "text/html" }, { total: 501 }, { total: 0 },
    { csv: "SECRET" }, { csv: v.csv + "SECRET\r\n" }, { prompt: "SECRET" }, { scope: { ...v.scope, enterpriseId: "foreign" } },
    { scope: { ...v.scope, kind: "trade-document" } }, { scope: { ...v.scope, from: "2026-11-25T00:00:00.000Z" } }]) {
    const f = setup(async () => ({ ...v, ...patch })); await assert.rejects(f.api.export(kind, query)); assert.deepEqual(f.delivered, []);
    assert.throws(() => validateAuditExport({ ...v, ...patch }, kind, query));
  }
  assert.deepEqual(validateAuditExport(sample.empty, kind, query), sample.empty);
});
test("current auth errors use original SDK codes, invalidate fence and never expose arbitrary body", async t => {
  for (const s of Object.values(samples.errors)) {
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(s.body), { status: s.status, headers: s.headers }));
    const f = setup(createClientApi(() => "https://fixture.invalid/api"));
    await assert.rejects(f.api.export(kind, query), e => e instanceof ClientRequestFailure && e.status === s.status && e.code === s.headers["X-AIJ-Error-Code"]);
    assert.equal(f.denied(), [401, 403].includes(s.status) ? 1 : 0); assert.equal(f.delivered.length, 0);
    assert.doesNotMatch(exportFailure({ status: s.status, message: "SECRET_PROVIDER" }), /SECRET_PROVIDER/); t.mock.restoreAll();
  }
});
test("abort and identity replacement block late download and old identity denial", async () => {
  const delayed = deferred(), f = setup(() => delayed.promise), abort = new AbortController();
  const work = f.api.export(kind, query, abort.signal); abort.abort(); delayed.resolve(sample.value);
  await assert.rejects(work, { name: "AbortError" }); assert.equal(f.delivered.length, 0);
  const late = deferred(), old = setup(() => late.promise), oldWork = old.api.export(kind, query);
  old.fence.invalidate(); old.fence.activate(); late.reject({ status: 403 });
  await assert.rejects(oldWork, { name: "AbortError" }); assert.equal(old.denied(), 0); assert.doesNotThrow(() => old.fence.begin());
  const current = setup(), value = await current.api.export(kind, query); current.fence.invalidate();
  assert.throws(() => current.api.deliver(value), { name: "AbortError" }); assert.equal(current.delivered.length, 0);
});
