import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const require = createRequire(import.meta.url);
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
  moduleTypes: { [resolve(repository, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(repository, "packages/contracts/src/**/*.ts")]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: repository, paths: { "@aij/contracts": ["packages/contracts/src/index.ts"] } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// No local fallback samples: root integration consumes its actual backend producer by default.
const producer = resolve(process.env.API_PRODUCER_ROOT ?? repository, "apps/api/src/plugins/ai-itrade/trade-pdf-import/contract-samples.json");
const samples = JSON.parse(readFileSync(producer, "utf8"));
const { createClientApi, ClientRequestFailure } = require(resolve(repository, "packages/sdk/src/index.ts"));
const { createTradePdfImportApi, TRADE_PDF_IMPORT_PATH } = require("./api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createTradePdfController } = require("./state.ts"), model = require("./model.ts");
const { TradePdfImportPanel, TradePdfImportView } = require("./panel.tsx");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const enterpriseId = samples.summary.enterpriseId, upload = { ...samples.summary.file, status: "active" };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  const api = { preview: async () => samples.preview, create: async () => samples.summary, list: async () => samples.list,
    read: async () => samples.summary, source: async () => samples.detail, ...overrides };
  const props = { api, enterprise: { id: enterpriseId, name: "合成测试企业" }, identityKey: "identity-A", permissions: { view: true, operate: true },
    upload: async () => upload, ...patch };
  const c = createTradePdfController({ ...props, enterpriseId, requestKey: () => "b17-retry-1" });
  return { props, c };
}
const html = f => renderToStaticMarkup(React.createElement(TradePdfImportView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("actual A parser/serializer producer -> original SDK envelope -> B runtime validators", async t => {
  assert.match(samples.provenance, /REAL shared PdfKnowledgeParser/);
  assert.equal(samples.preview.pageCount, 2);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    const key = url.includes("/preview") ? "preview" : url.includes("/source?") ? "detail" : init.method === "POST" ? "summary" : url.includes(`${samples.summary.id}?`) ? "summary" : "list";
    return new Response(JSON.stringify(samples.envelopes[key]), { headers: { "content-type": "application/json" } });
  });
  const fence = new SideEffectFence(); fence.activate();
  const api = createTradePdfImportApi(createClientApi(() => "https://fixture.invalid/api"), fence);
  const signal = new AbortController().signal;
  assert.deepEqual(await api.preview({ ...samples.requests.preview, content: "FORGED" }, signal), samples.preview);
  assert.deepEqual(await api.create({ ...samples.requests.create, content: "FORGED", memberId: "FORGED", sourceRevision: 99 }, signal), samples.summary);
  assert.deepEqual(await api.list(enterpriseId, 1, 20, signal), samples.list);
  assert.deepEqual(await api.read(enterpriseId, samples.summary.id, signal), samples.summary);
  assert.deepEqual(await api.source(enterpriseId, samples.summary.id, signal), samples.detail);
  assert.deepEqual(JSON.parse(calls[0][1].body), samples.requests.preview);
  assert.deepEqual(JSON.parse(calls[1][1].body), samples.requests.create);
  assert.equal(calls[0][0], `https://fixture.invalid/api${TRADE_PDF_IMPORT_PATH}/preview`);
  assert.equal(calls[1][0], `https://fixture.invalid/api${TRADE_PDF_IMPORT_PATH}`);
  assert.equal(calls[2][0], `https://fixture.invalid/api${TRADE_PDF_IMPORT_PATH}?enterpriseId=${enterpriseId}&page=1&pageSize=20`);
  calls.forEach(([, init]) => { assert.equal(init.signal, signal); assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); });
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(samples.envelopes.empty)));
  assert.deepEqual(await api.list(enterpriseId, 1, 20), samples.empty);
});
test("A error header/envelope uses original SDK status/code and never displays arbitrary bodies", async t => {
  for (const sample of Object.values(samples.errors)) {
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(sample.body), { status: sample.status, headers: sample.headers }));
    const fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createTradePdfImportApi(createClientApi(() => "https://fixture.invalid/api"), fence, () => denied++);
    await assert.rejects(api.preview(samples.requests.preview), error => error instanceof ClientRequestFailure && error.status === sample.status && error.code === sample.headers["X-AIJ-Error-Code"]);
    assert.equal(denied, [401, 403].includes(sample.status) ? 1 : 0);
    const message = model.tradePdfFailure({ status: sample.status, code: sample.headers["X-AIJ-Error-Code"] }).message;
    assert.doesNotMatch(message, /b17-contract-sample|SESSION_REQUIRED/);
    t.mock.restoreAll();
  }
});
test("summary/detail binding, lower byte limits, exact UTF16 boundaries and empty pages fail closed", () => {
  const input = samples.requests.preview;
  assert.deepEqual(model.validateTradePdfPage(samples.empty, enterpriseId, 1, 20), samples.empty);
  for (const patch of [{ enterpriseId: "foreign" }, { recordId: "bad/route" }, { sourceRevision: 0 }, { synthetic: null }, { pageCount: 3 }, { createdAt: "2026-02-31T00:00:00.000Z" }, { file: { ...samples.summary.file, checksum: "bad" } }])
    assert.throws(() => model.validateTradePdfSummary({ ...samples.summary, ...patch }, enterpriseId));
  assert.throws(() => model.validateTradePdfPage({ ...samples.list, items: [] }, enterpriseId, 1, 20));
  assert.throws(() => model.validateTradePdfSource({ ...samples.detail, sourceRevision: 2 }, enterpriseId, samples.summary.id, samples.summary));
  assert.throws(() => model.validateTradePdfSource({ ...samples.detail, content: "wrong" }, enterpriseId, samples.summary.id));
  assert.throws(() => model.validateTradePdfCreated(samples.summary, { ...samples.requests.create, expectedChecksum: "0".repeat(64) }));
  const value = { ...samples.preview, content: "😀\n\n文字", pageCount: 3, pages: [{ page: 1, start: 0, end: 2 }, { page: 2, start: 2, end: 2 }, { page: 3, start: 4, end: 6 }] };
  assert.equal(model.validateTradePdfPreview(value, input).content.slice(4, 6), "文字");
  assert.throws(() => model.validateTradePdfPreview({ ...value, pages: [{ page: 1, start: 0, end: 1 }, { page: 2, start: 1, end: 2 }, { page: 3, start: 4, end: 6 }] }, input));
  assert.throws(() => model.validateTradePdfPreview({ ...value, content: "中".repeat(60001), pageCount: 1, pages: [{ page: 1, start: 0, end: 60001 }] }, input));
  assert.throws(() => model.validateTradePdfPreview({ ...samples.preview, file: { ...samples.preview.file, id: "other-file" } }, input));
});
test("explicit extraction then confirm posts only original references and stable retry key", async () => {
  const creates = [], opens = []; let failed = true;
  const f = fixture({ create: async input => { creates.push(input); if (failed) throw { status: 503 }; return samples.summary; } }, { onOpenRecord: id => opens.push(id) });
  f.c.selectFile(upload); await f.c.confirm(); assert.equal(creates.length, 0);
  await f.c.extract(); assert.equal(f.c.getSnapshot().imported, null); assert.match(html(f), /文字已提取，尚未导入/);
  await f.c.confirm(); assert.equal(f.c.getSnapshot().file.id, upload.id); assert.ok(f.c.getSnapshot().binding); assert.match(html(f), /结果待确认/);
  failed = false; await f.c.confirm(); assert.deepEqual(creates[0], creates[1]); assert.deepEqual(creates[1], samples.requests.create);
  assert.equal(f.c.getSnapshot().imported.recordId, samples.summary.recordId); f.c.openOriginal(); assert.deepEqual(opens, [samples.summary.recordId]);
  const rendered = html(f); assert.match(rendered, /识别：待原记录流程确认/); assert.match(rendered, /人工复核：待原记录流程确认/); assert.match(rendered, /报告保存：待原记录流程确认/);
  assert.doesNotMatch(rendered, /<textarea|<iframe|<object/);
  await f.c.extract(); assert.equal(f.c.getSnapshot().imported.recordId, samples.summary.recordId);
  assert.match(f.c.getSnapshot().notice, /已导入记录保持原源版本/);
});
test("long Chinese preview and saved source preserve final-page quote and removing input makes no deletion request", async () => {
  const content = "中".repeat(29996) + "😀\n\n" + "发票原文".repeat(7500), split = 30000;
  assert.equal(content.length, 60000); assert.equal(new TextEncoder().encode(content).length, 179994);
  const preview = { ...samples.preview, content, pageCount: 2, pages: [{ page: 1, start: 0, end: split - 2 }, { page: 2, start: split, end: 60000 }] };
  assert.equal(model.validateTradePdfPreview(preview, samples.requests.preview).content.slice(split, split + 4), "发票原文");
  const source = { ...samples.detail, ...preview };
  assert.equal(model.validateTradePdfSource(source, enterpriseId, samples.detail.id).content, content);
  const state = fixture(); state.c.selectFile(upload); await state.c.extract();
  state.c.selectFile(null); assert.equal(state.c.getSnapshot().preview, null); assert.equal(state.c.getSnapshot().binding, null);
  assert.match(state.c.getSnapshot().notice, /已保存记录仍保留/);
  assert.match(html(state), /支持的 PDF 与大小限制/);
});
test("409 and source reload preserve file/type, require new extraction, and retain same unchanged binding", async () => {
  let failed = true; const f = fixture({ create: async () => { if (failed) throw { status: 409 }; return samples.summary; } });
  f.c.selectFile(upload); await f.c.extract(); await f.c.confirm(); const binding = f.c.getSnapshot().binding;
  assert.equal(f.c.getSnapshot().conflict, true); assert.equal(f.c.getSnapshot().file.id, upload.id);
  failed = false; await f.c.confirm(); assert.equal(f.c.getSnapshot().imported, null);
  await f.c.extract(); await f.c.confirm(); assert.deepEqual(f.c.getSnapshot().binding, binding);
  await f.c.open(samples.summary.id); f.c.sourcePage(2); assert.equal(f.c.getSnapshot().sourcePage, 2);
  assert.match(html(f), /Invoice amount USD 1250/); assert.equal(f.c.getSnapshot().file.id, upload.id);
  f.props.api.source = async () => { throw { status: 409 }; };
  await f.c.open(samples.summary.id);
  assert.equal(f.c.getSnapshot().source, null); assert.equal(f.c.getSnapshot().conflict, false);
  assert.equal(f.c.getSnapshot().file.id, upload.id); assert.equal(f.c.getSnapshot().documentType, samples.requests.preview.documentType);
  assert.deepEqual(f.c.getSnapshot().binding, binding);
});
test("scoped abort and late old 401/403 cannot invalidate the active fence", async () => {
  for (const status of [401, 403]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createTradePdfImportApi(() => wait.promise, fence, () => denied++), abort = new AbortController();
    const pending = api.list(enterpriseId, 1, 20, abort.signal); abort.abort(); wait.reject({ status });
    await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0); assert.equal(typeof fence.begin(), "number");
    const old = deferred(), stale = createTradePdfImportApi(() => old.promise, fence, () => denied++).list(enterpriseId, 1, 20);
    fence.invalidate(); fence.activate(); old.reject({ status }); await assert.rejects(stale, { name: "AbortError" }); assert.equal(denied, 0);
  }
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred();
  const pending = createTradePdfImportApi(() => wait.promise, fence).preview(samples.requests.preview);
  fence.invalidate(); fence.activate(); wait.resolve(samples.preview); await assert.rejects(pending, { name: "AbortError" });
});
test("late upload/preview/source/list, cancelled requests and current denials clear private scope", async () => {
  const oldList = deferred(), list = fixture({ list: () => oldList.promise }); const starting = list.c.start(); list.c.clearPrivate(); oldList.resolve(samples.list); await starting;
  assert.equal(list.c.getSnapshot().list, null); assert.equal(list.c.getSnapshot().suspended, true);
  const oldUpload = deferred(), up = fixture({}, { upload: () => oldUpload.promise }); const uploading = up.c.upload(new File(["%PDF"], "test.pdf")); up.c.dispose(); oldUpload.resolve(upload); await uploading;
  assert.equal(up.c.getSnapshot().file, null);
  const oldPreview = deferred(), preview = fixture({ preview: () => oldPreview.promise }); preview.c.selectFile(upload); const extracting = preview.c.extract(); preview.c.dispose(); oldPreview.resolve(samples.preview); await extracting;
  assert.equal(preview.c.getSnapshot().preview, null);
  const oldSource = deferred(), source = fixture({ source: () => oldSource.promise }); const opening = source.c.open(samples.summary.id); await Promise.resolve(); source.c.clearPrivate(); oldSource.resolve(samples.detail); await opening;
  assert.equal(source.c.getSnapshot().source, null);
  const abort = deferred(), cancelled = fixture({ create: () => abort.promise }); cancelled.c.selectFile(upload); await cancelled.c.extract(); const importing = cancelled.c.confirm(); cancelled.c.cancelRequest(); abort.resolve(samples.summary); await importing;
  assert.equal(cancelled.c.getSnapshot().imported, null); assert.ok(cancelled.c.getSnapshot().binding); assert.equal(cancelled.c.getSnapshot().file.id, upload.id);
  const denied = fixture({ preview: async () => { throw { status: 403 }; } }); denied.c.selectFile(upload); await denied.c.extract();
  assert.equal(denied.c.getSnapshot().denied, true); assert.equal(denied.c.getSnapshot().file, null); assert.equal(denied.c.getSnapshot().preview, null);
});
test("read-only, empty, loading, unavailable and safe-text views remain honest", async () => {
  const read = fixture({}, { permissions: { view: true, operate: false } }); await read.c.start(); read.c.selectFile(upload); await read.c.extract(); assert.equal(read.c.getSnapshot().file, null); assert.match(html(read), /只读模式/);
  read.props.api.source = async () => { throw { status: 409 }; }; await read.c.open(samples.summary.id);
  read.props.api.source = async () => samples.detail; await read.c.open(samples.summary.id);
  assert.equal(read.c.getSnapshot().conflict, false); assert.equal(read.c.getSnapshot().source.id, samples.summary.id);
  const empty = fixture({ list: async () => samples.empty }); await empty.c.start(); assert.match(html(empty), /暂无可见/);
  const missing = { ...empty.props, api: undefined }; assert.match(renderToStaticMarkup(React.createElement(TradePdfImportPanel, missing)), /尚未接线/);
  assert.match(renderToStaticMarkup(React.createElement(TradePdfImportPanel, { ...empty.props, enterprise: null })), /选择已授权企业/);
  const waiting = deferred(), loading = fixture({ list: () => waiting.promise }); const pending = loading.c.start(); assert.match(html(loading), /正在处理文件或读取已保存记录/); waiting.resolve(samples.empty); await pending;
  const content = '<img src=x onerror="alert(1)">';
  const safe = fixture({ preview: async () => ({ ...samples.preview, content, pageCount: 1, pages: [{ page: 1, start: 0, end: content.length }] }) });
  safe.c.selectFile(upload); await safe.c.extract(); assert.match(html(safe), /&lt;img/); assert.doesNotMatch(html(safe), /<img/);
});

// Root integration: actual PDF producer text and ORIGINAL recognition parser; transport ports are test doubles.
const {loadPdfRecognitionEvidence}=require("./recognition-evidence.tsx");
const {parseRecognitionOutput}=require(resolve(repository,"apps/api/src/plugins/ai-itrade/trade-recognition/recognition-output.ts"));
function evidencePorts(patch={}) {
 const source=samples.detail,quote=source.content.slice(source.pages[1].start,source.pages[1].end);
 const suggestion=parseRecognitionOutput(JSON.stringify({documentType:source.documentType,summary:"Synthetic evidence",fields:[{id:"amount",label:"Amount",value:"USD 1250",quote,occurrence:1}]}),source.content,source.documentType);
 const recognition={id:"recognition-synthetic",recordId:source.recordId,enterpriseId:source.enterpriseId,sourceRevision:source.sourceRevision,status:"succeeded",parseErrorCode:null,runId:"run-synthetic"};
 let reads=0;
 return {source,pdf:{source:async()=>{reads++;return patch.source?patch.source(reads):source;}},reader:{list:async()=>({items:[recognition]}),detail:async()=>patch.detail??({recognition,suggestion,traceId:"trace-synthetic"})},reads:()=>reads};
}
test("PDF evidence maps original server-computed quote offsets to actual producer page two without model admission",async()=>{
 const f=evidencePorts();const v=await loadPdfRecognitionEvidence(f.source,f.pdf,f.reader,new AbortController().signal);
 assert.deepEqual(v.fields[0].pages,[2]);assert.equal(v.fields[0].quote,f.source.content.slice(v.fields[0].start,v.fields[0].end));assert.equal(f.reads(),2);
});
test("PDF evidence rejects foreign recognition, changed source, final source revocation and cancellation",async()=>{
 const foreign=evidencePorts({detail:{recognition:{id:"other"},suggestion:{fields:[]}}});await assert.rejects(loadPdfRecognitionEvidence(foreign.source,foreign.pdf,foreign.reader,new AbortController().signal));
 const changed=evidencePorts({source:()=>({...samples.detail,content:"changed"})});await assert.rejects(loadPdfRecognitionEvidence(changed.source,changed.pdf,changed.reader,new AbortController().signal));
 const revoked=evidencePorts({source:n=>{if(n===2)throw {status:403};return samples.detail;}});await assert.rejects(loadPdfRecognitionEvidence(revoked.source,revoked.pdf,revoked.reader,new AbortController().signal));
 const abort=new AbortController(),cancelled=evidencePorts({source:n=>{if(n===2)abort.abort();return samples.detail;}});await assert.rejects(loadPdfRecognitionEvidence(cancelled.source,cancelled.pdf,cancelled.reader,abort.signal));
});
