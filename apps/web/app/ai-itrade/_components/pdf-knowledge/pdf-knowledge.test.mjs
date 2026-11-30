import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true },
  moduleTypes: { [fileURLToPath(new URL("../../../../../../packages/ui/src/index.ts", import.meta.url))]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: fileURLToPath(new URL("../../../../../..", import.meta.url)), paths: { "@aij/ui": ["packages/ui/src/index.ts"] } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const { pdfKnowledgeContractSamples } = require("../../../../../api/src/plugins/ai-itrade/pdf-knowledge/contract-sample.ts");
const { createPdfController } = require("./state.ts"), model = require("./model.ts");
const { createPdfKnowledgeApi } = require("./api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { PdfKnowledgePanel, PdfKnowledgeView } = require("./panel.tsx");
const samples = await pdfKnowledgeContractSamples(); // Actual Controller + DTO + PDF.js, owner simulated. No DB/HTTP evidence.
const enterpriseId = samples.detail.enterpriseId, memberId = samples.detail.memberId;
const upload = { ...samples.detail.file, status: "active" };
const scope = { enterpriseId, memberId };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  const api = { list: async () => samples.nonEmpty, create: async () => samples.created, read: async () => samples.detail, source: async () => samples.source, ...overrides };
  const props = { api, enterprise: { id: enterpriseId, name: "合成企业" }, sessionKey: "lifecycle-A", memberId,
    permissions: { view: true, operate: true, manage: true }, upload: async () => upload, ...patch };
  const c = createPdfController({ ...props, enterpriseId, requestKey: () => "stable-key" }); return { props, c };
}
const html = f => renderToStaticMarkup(React.createElement(PdfKnowledgeView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
test("UI validates actual Controller samples including empty/pagination/immutable source", () => {
  assert.equal(model.validatePage(samples.nonEmpty, scope, 1, 20).total, 1);
  assert.equal(model.validatePage(samples.empty, scope, 1, 20).total, 0);
  assert.equal(model.validatePage(samples.paginated, scope, 2, 20).total, 21);
  assert.equal(model.validateSource(samples.source, scope, samples.detail).sourceRevision, 1);
  for (const patch of [{ enterpriseId: "foreign" }, { memberId: "foreign" }, { sourceRevision: 0 }, { pageCount: 3 },
    { pages: [{ page: 1, start: 3, end: 5 }] }, { file: { ...samples.detail.file, checksum: "bad" } }]) {
    assert.throws(() => model.validateImport({ ...samples.detail, ...patch }, scope));
  }
  assert.throws(() => model.validateSource({ ...samples.source, content: "short" }, scope, samples.detail));
  assert.throws(() => model.validateSource({ ...samples.source, sourceRevision: 2 }, scope, samples.detail));
  assert.throws(() => model.validateSource({ ...samples.source, title: "changed" }, scope, samples.detail));
});
test("adapter exact routes/whitelist/no-store and old success/denial response fences", async () => {
  const fence = new SideEffectFence(); fence.activate(); const calls = [], signal = new AbortController().signal;
  const api = createPdfKnowledgeApi(async (...args) => { calls.push(args); return {}; }, fence);
  await api.list("enterprise A", 2, 20, signal);
  await api.create(enterpriseId, { fileAssetId: upload.id, documentCode: "synthetic-pdf", title: "标题", idempotencyKey: "key", content: "forged", memberId: "forged" }, signal);
  await api.read(enterpriseId, "id /?", signal); await api.source(enterpriseId, "id /?", signal);
  assert.match(calls[0][0], /imports\?enterpriseId=enterprise\+A&page=2&pageSize=20$/);
  assert.deepEqual(JSON.parse(calls[1][1].body), { enterpriseId, fileAssetId: upload.id, documentCode: "synthetic-pdf", title: "标题", idempotencyKey: "key" });
  assert.match(calls[2][0], /imports\/id%20%2F%3F\?enterpriseId=/); assert.match(calls[3][0], /\/source\?enterpriseId=/);
  calls.forEach(([, init]) => { assert.equal(init.cache, "no-store"); assert.equal(init.signal, signal); });
  const late = deferred(); let denied = 0;
  const staleApi = createPdfKnowledgeApi(() => late.promise, fence, () => denied++), request = staleApi.list(enterpriseId, 1, 20);
  fence.invalidate(); fence.activate(); late.reject({ status: 403 });
  await assert.rejects(request, { name: "AbortError" }); assert.equal(denied, 0);
});
test("failed import preserves file/title/code and retries the exact idempotency key", async () => {
  const calls = []; let fail = true;
  const f = fixture({ create: async (_enterprise, body) => { calls.push(body); if (fail) throw { status: 400, code: "PDF_ENCRYPTED" }; return samples.created; } });
  f.c.changeDraft({ documentCode: "synthetic-pdf", title: "合成标题" }); f.c.selectFile(upload);
  await f.c.submit(); const failed = f.c.getSnapshot();
  assert.equal(failed.file.id, upload.id); assert.equal(failed.draft.title, "合成标题"); assert.match(failed.error, /加密/);
  fail = false; await f.c.submit(); assert.deepEqual(calls[0], calls[1]); assert.equal(f.c.getSnapshot().selected.id, samples.created.id);
  assert.match(html(f), /原知识版本 1/);
});
test("late upload/list/source responses and denied state cannot survive cleared or disposed scope", async () => {
  const list = deferred(), f = fixture({ list: () => list.promise });
  const running = f.c.start(); f.c.clearPrivate(); list.resolve(samples.nonEmpty); await running;
  assert.equal(f.c.getSnapshot().list, null); assert.equal(f.c.getSnapshot().suspended, true);
  const uploadResult = deferred(), up = fixture({}, { upload: () => uploadResult.promise });
  const uploading = up.c.upload(new File(["%PDF-1.7"], "synthetic.pdf", { type: "application/pdf" }));
  up.c.dispose(); uploadResult.resolve(upload); await uploading; assert.equal(up.c.getSnapshot().file, null);
  const source = deferred(), src = fixture({ source: () => source.promise });
  const opening = src.c.open(samples.detail.id); await Promise.resolve(); src.c.clearPrivate(); source.resolve(samples.source); await opening;
  assert.equal(src.c.getSnapshot().source, null);
  const denied = fixture({ list: async () => { throw { status: 403 }; } }); await denied.c.start(); denied.c.clearPrivate(); await denied.c.resume();
  assert.equal(denied.c.getSnapshot().denied, true); assert.equal(denied.c.getSnapshot().list, null);
});
test("view uses existing shell, permission/unwired states, real upload and page controls", async () => {
  const missing = fixture({}, { api: undefined });
  assert.match(renderToStaticMarkup(React.createElement(PdfKnowledgePanel, missing.props)), /尚未接线/);
  const denied = fixture({}, { permissions: { view: true, operate: true, manage: false } });
  assert.match(renderToStaticMarkup(React.createElement(PdfKnowledgePanel, denied.props)), /没有本人资料管理权限/);
  const f = fixture(); await f.c.start(); const rendered = html(f);
  assert.match(rendered, /上传本人PDF/); assert.match(rendered, /合成文字PDF/); assert.match(rendered, /PDF导入记录分页/);
  assert.doesNotMatch(rendered, /client-forged body|textarea/);
  await f.c.open(samples.detail.id); f.c.page(2);
  assert.equal(f.c.getSnapshot().sourcePage, 2);
  const p = f.c.getSnapshot().source.pages[1]; assert.equal(f.c.getSnapshot().source.content.slice(p.start, p.end), "Synthetic invoice. Total USD 120.");
});
