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
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Only backend producer samples. No hand-written frontend wire fixtures.
const producer = resolve(process.env.API_PRODUCER_ROOT ?? repository, "apps/api/src/plugins/ai-itrade/trade-pdf-evidence/contract-samples.json");
const samples = JSON.parse(readFileSync(producer, "utf8"));
const { createClientApi, ClientRequestFailure } = require(resolve(repository, "packages/sdk/src/index.ts"));
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createTradePdfEvidenceApi, TRADE_PDF_EVIDENCE_PATH } = require("./api.ts");
const { createEvidenceController } = require("./state.ts");
const { validateEvidenceManifest } = require("./model.ts");
const { TradePdfEvidenceView, TradePdfEvidencePanel } = require("./panel.tsx");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const file = () => ({ blob: new Blob([samples.downloadText], { type: "application/json" }), originalName: samples.manifest.download.originalName, digest: samples.manifest.evidenceDigest.value });
function fixture(patch = {}, canExport = true) {
  const delivered = [], selectors = { ...samples.selectors }, calls = [];
  const api = { read: async (s, signal) => { calls.push(["read", s, signal]); return samples.manifest; }, download: async (s, signal) => { calls.push(["download", s, signal]); return file(); }, deliver: f => delivered.push(f), ...patch };
  return { selectors, calls, delivered, api, c: createEvidenceController({ api, selectors, canExport }) };
}
const html = f => renderToStaticMarkup(React.createElement(TradePdfEvidenceView, { state: f.c.getSnapshot(), controller: f.c, canExport: true }));
test("actual evidence serializer -> original SDK envelope/binary -> runtime consumer and explicit original receipt sink", async t => {
  assert.match(samples.provenance, /REAL original B17/); const calls = [], delivered = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return url.includes("/download?") ? new Response(samples.downloadText, { headers: { "content-type": "application/json", "content-length": String(new TextEncoder().encode(samples.downloadText).length),
      "content-disposition": `attachment; filename="${samples.manifest.download.originalName}"` } })
      : new Response(JSON.stringify(samples.envelope), { headers: { "content-type": "application/json" } });
  });
  const fence = new SideEffectFence(); fence.activate();
  const api = createTradePdfEvidenceApi(createClientApi(() => "https://fixture.invalid/api"), fence, value => delivered.push(value));
  const abort = new AbortController(), selectors = { ...samples.selectors, forgedBody: "NEVER-SEND", checksum: "FORGED" };
  assert.deepEqual(await api.read(selectors, abort.signal), samples.manifest);
  const value = await api.download(selectors, abort.signal);
  assert.equal(await value.blob.text(), samples.downloadText); assert.equal(delivered.length, 0);
  api.deliver(value); assert.equal(delivered.length, 1); assert.throws(() => api.deliver(value), { name: "AbortError" });
  assert.equal(calls[0][0], `https://fixture.invalid/api${TRADE_PDF_EVIDENCE_PATH}/${samples.selectors.reportId}?enterpriseId=${samples.selectors.enterpriseId}&recordId=${samples.selectors.recordId}`);
  calls.forEach(([, init]) => { assert.equal(init.signal, abort.signal); assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); assert.equal(init.body, undefined); });
});
test("producer errors retain original status/code without exposing arbitrary response bodies or headers", async t => {
  for (const sample of Object.values(samples.errors)) {
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(sample.body), { status: sample.status, headers: sample.headers }));
    const fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createTradePdfEvidenceApi(createClientApi(() => "https://fixture.invalid/api"), fence, () => {}, () => denied++);
    await assert.rejects(api.read(samples.selectors), error => error instanceof ClientRequestFailure && error.status === sample.status && error.code === sample.headers["X-AIJ-Error-Code"]);
    assert.equal(denied, [401, 403].includes(sample.status) ? 1 : 0); t.mock.restoreAll();
  }
});
test("manifest mismatches and download header/body cross-scope mismatches fail closed", async () => {
  for (const patch of [{ enterpriseId: "foreign" }, { recordId: "foreign" }, { synthetic: false }, { schema: "other" },
    { sourceRevision: 2 }, { manualRevision: 1 }, { fieldCount: 0 }, { pageCount: 0 }, { report: { ...samples.manifest.report, id: "foreign" } }])
    assert.throws(() => validateEvidenceManifest({ ...samples.manifest, ...patch }, samples.selectors));
  for (const headers of [{ "content-type": "text/html" }, { "content-type": "application/json", "content-disposition": 'attachment; filename="bad.json"' }]) {
    const fence = new SideEffectFence(); fence.activate();
    const api = createTradePdfEvidenceApi(async () => ({ bytes: new TextEncoder().encode(samples.downloadText), headers: new Headers(headers) }), fence, () => {});
    await assert.rejects(api.download(samples.selectors));
  }
  const fence = new SideEffectFence(); fence.activate();
  const api = createTradePdfEvidenceApi(async () => ({ bytes: new TextEncoder().encode(JSON.stringify({ ...samples.bundle, recordId: "foreign" })),
    headers: new Headers({ "content-type": "application/json", "content-disposition": `attachment; filename="${samples.manifest.download.originalName}"` }) }), fence, () => {});
  await assert.rejects(api.download(samples.selectors));
});
test("summary read never downloads, download requires explicit selection and exact byte/digest binding", async () => {
  const f = fixture(); await f.c.download(); assert.equal(f.calls.length, 0);
  await f.c.read(); assert.equal(f.delivered.length, 0); assert.equal(f.calls.length, 1);
  await f.c.download(); assert.equal(f.delivered.length, 1); assert.equal(f.c.getSnapshot().manifest.report.id, f.selectors.reportId);
  const changed = fixture({ download: async () => ({ ...file(), digest: "0".repeat(64) }) }); await changed.c.read(); await changed.c.download();
  assert.equal(changed.delivered.length, 0); assert.equal(changed.c.getSnapshot().manifest, null);
});
test("503/404/409 and unsupported preserve controlled selectors, clear stale manifest and remain honest", async () => {
  for (const error of [{ status: 503 }, { status: 404 }, { status: 409 }, { status: 409, code: "PDF_EVIDENCE_UNSUPPORTED_REPORT" }, { status: 422, code: "PDF_EVIDENCE_UNSUPPORTED_SOURCE" }]) {
    const f = fixture({ download: async () => { throw error; } }), before = { ...f.selectors };
    await f.c.read(); await f.c.download();
    assert.deepEqual(f.selectors, before); assert.equal(f.c.getSnapshot().manifest, null); assert.equal(f.delivered.length, 0); assert.match(html(f), /role="alert"/);
    assert.equal(f.c.getSnapshot().unsupported, !!error.code);
  }
});
test("identity disposal, cancel, page-hide clear and late read/blob completion cannot deliver old private data", async () => {
  for (const stop of ["dispose", "clear", "cancel"]) {
    let signal; const wait = deferred(), f = fixture({ download: (_s, scopedSignal) => { signal = scopedSignal; return wait.promise; } }); await f.c.read();
    const pending = f.c.download(); f.c[stop]();
    wait.resolve(file()); await pending; assert.equal(f.delivered.length, 0); assert.equal(f.c.getSnapshot().manifest, null); assert.equal(signal.aborted, true);
  }
  const read = deferred(), f = fixture({ read: () => read.promise }), pending = f.c.read(); f.c.dispose(); read.resolve(samples.manifest); await pending;
  assert.equal(f.c.getSnapshot().manifest, null);
});
test("original fence rejects late identity Blob/old denials and does not invalidate the new session", async () => {
  for (const status of [401, 403]) {
    const fence = new SideEffectFence(); fence.activate(); const wait = deferred(); let denied = 0;
    const api = createTradePdfEvidenceApi(() => wait.promise, fence, () => {}, () => denied++), abort = new AbortController();
    const pending = api.read(samples.selectors, abort.signal); abort.abort(); wait.reject({ status }); await assert.rejects(pending, { name: "AbortError" });
    assert.equal(denied, 0); assert.equal(typeof fence.begin(), "number");
  }
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred(), delivered = [];
  const api = createTradePdfEvidenceApi(() => wait.promise, fence, f => delivered.push(f));
  const pending = api.download(samples.selectors); fence.invalidate(); fence.activate();
  wait.resolve({ bytes: new TextEncoder().encode(samples.downloadText), headers: new Headers({ "content-type": "application/json", "content-disposition": `attachment; filename="${samples.manifest.download.originalName}"` }) });
  await assert.rejects(pending, { name: "AbortError" }); assert.equal(delivered.length, 0);
});
test("current denials clear private manifest, read-only disables export, safe text and unwired states are explicit", async () => {
  const denied = fixture({ download: async () => { throw { status: 403 }; } }); await denied.c.read(); await denied.c.download();
  assert.equal(denied.c.getSnapshot().denied, true); assert.equal(denied.c.getSnapshot().manifest, null);
  const read = fixture({}, false); await read.c.read(); await read.c.download(); assert.equal(read.delivered.length, 0);
  const props = { ...samples.selectors, identityKey: "identity", permissions: { view: true, export: true } };
  assert.match(renderToStaticMarkup(React.createElement(TradePdfEvidencePanel, props)), /尚未接线/);
  assert.match(renderToStaticMarkup(React.createElement(TradePdfEvidencePanel, { ...props, reportId: "" })), /已保存报告/);
  assert.match(renderToStaticMarkup(React.createElement(TradePdfEvidencePanel, { ...props, unsupportedMessage: "v1不支持" })), /disabled/);
  const safe = fixture({ read: async () => ({ ...samples.manifest, disclaimer: '<img src=x onerror="alert(1)">' }) }); await safe.c.read();
  assert.match(html(safe), /&lt;img/); assert.doesNotMatch(html(safe), /<img/);
});
