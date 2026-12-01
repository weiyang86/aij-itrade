import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";
import { repository, require, producerRoot, producer, samples } from "./test-runtime.mjs";

const { createSuccessEnvelope } = require(resolve(repository, "packages/contracts/src/index.ts"));
const { createClientApi, ClientRequestFailure } = require(resolve(producerRoot, "packages/sdk/src/index.ts"));
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createKnowledgeIndexApi, KNOWLEDGE_INDEX_PATH } = require("./api.ts");
const { createKnowledgeIndexController } = require("./state.ts");
const model = require("./model.ts");
const { KnowledgeIndexPanel, KnowledgeIndexView } = require("./panel.tsx");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const enterpriseId = producer.sampleEnterpriseId;
const permissions = { view: true, operate: true, manage: true, query: true };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, rights = permissions, shared = false) {
  const server = producer.createIndexFixture(shared), calls = [];
  const q = (page, pageSize) => ({ enterpriseId, page: String(page), pageSize: String(pageSize) });
  const api = {
    sources: async (_e, page, pageSize, purpose, signal) => { calls.push(["sources", page, pageSize, purpose, signal]); return server.service.sources(server.request, { ...q(page, pageSize), purpose }); },
    indexes: async (_e, page, pageSize, signal) => { calls.push(["indexes", page, pageSize, signal]); return server.service.list(server.request, q(page, pageSize)); },
    build: async (_e, input, signal) => { calls.push(["build", structuredClone(input), signal]); return server.service.build(server.request, { enterpriseId, ...input }); },
    read: async (_e, id, signal) => { calls.push(["read", id, signal]); return server.service.read(server.request, id, { enterpriseId }); },
    chunks: async (_e, id, page, pageSize, signal) => { calls.push(["chunks", id, page, pageSize, signal]); return server.service.chunks(server.request, id, q(page, pageSize)); },
    search: async (_e, query, page, pageSize, signal) => { calls.push(["search", query, page, pageSize, signal]); return server.service.search(server.request, { ...q(page, pageSize), query }); },
    source: async (_e, id, chunkId, signal) => { calls.push(["source", id, chunkId, signal]); return server.service.source(server.request, id, chunkId, { enterpriseId }); },
    ...overrides,
  };
  let request = 0;
  const c = createKnowledgeIndexController({ api, enterpriseId, permissions: rights, requestKey: () => `stable-index-${++request}` });
  const props = { api, enterprise: { id: enterpriseId, name: "合成企业" }, sessionKey: "session-A", permissions: rights };
  return { server, api, c, calls, props };
}
const html = f => renderToStaticMarkup(React.createElement(KnowledgeIndexView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
async function selected(f) { await f.c.start(); f.c.select(f.c.getSnapshot().sources.items[0]); }
async function ready(f) { await selected(f); await f.c.build(); return f.c.getSnapshot().buildResult; }

test("actual serialized producer -> strict lists, null metadata, states, source text and query-only shapes", () => {
  const sources = model.validatePage(samples.sources, 1, 20, model.validateSelectableSource, x => model.sourceKey(x.source));
  assert.equal(sources.items[0].latestIndexVersion, 1);
  assert.equal(sources.items[0].source.documentId, producer.sampleDocumentId); // original CUID, not UUID
  assert.equal(model.validateIndex(samples.detail).chunkerVersion, "itrade-utf16/v1");
  assert.equal(model.validateBuild(samples.built).state, "ready");
  assert.equal(model.validateBuild(samples.failedBuild).state, "failed");
  assert.equal(model.validateIndex(samples.sharedQueryOnly.indexes.items[0]).capabilities.rebuild, false);
  assert.equal(model.validatePage(samples.emptySearch, 1, 20, model.validateHit, x => x.id).total, 0);
  assert.equal(model.validatePage(samples.indexPage2, 2, 20, model.validateIndex, x => x.id).items.length, 0);
  const chunk = model.validateChunk(samples.chunks.items[0], samples.detail);
  const source = model.validateChunkSource(samples.chunkSource, chunk, samples.detail);
  assert.equal(source.content, producer.sampleContent.slice(source.start, source.end));
  assert.ok(model.validateHit(samples.search.items[0]).matchingTerms.length);
});
test("decoder rejects missing latest attempt metadata, invalid IDs/nulls/dates/enums/counts/ranges and mismatched source", () => {
  for (const latestIndexVersion of [undefined, 0, -1, "1", 1.5]) assert.throws(() => model.validateSelectableSource({ ...samples.sources.items[0], latestIndexVersion }));
  for (const patch of [{ id: "not-uuid" }, { source: { ...samples.detail.source, publicationId: "private-cannot-publish" } },
    { source: { ...samples.detail.source, documentId: "bad/id" } }, { source: { ...samples.detail.source, sourceRevision: 0 } },
    { state: "submitted" }, { chunkCount: 0 }, { failureCode: undefined }, { createdAt: "2026-02-30T00:00:00.000Z" }, { active: "true" },
    { capabilities: { query: false, rebuild: true } }, { chunkerVersion: "vector-v2" }]) assert.throws(() => model.validateIndex({ ...samples.detail, ...patch }));
  for (const patch of [{ fileId: undefined }, { fileChecksum: "bad" }, { parserVersion: undefined }, { pages: [{ page: 1, start: 0, end: 10 }] }])
    assert.throws(() => model.validateSelectableSource({ ...samples.sources.items[0], ...patch }));
  assert.throws(() => model.validatePage({ ...samples.indexes, page: 2 }, 1, 20, model.validateIndex, x => x.id));
  assert.throws(() => model.validatePage({ ...samples.indexes, total: 2 }, 1, 20, model.validateIndex, x => x.id));
  assert.throws(() => model.validateChunkSource({ ...samples.chunkSource, content: "short" }, samples.chunks.items[0]));
  assert.throws(() => model.validateChunkSource({ ...samples.chunkSource, source: { ...samples.chunkSource.source, sourceRevision: 2 } }, samples.chunks.items[0]));
  assert.throws(() => model.validateHit({ ...samples.search.items[0], evidenceCoverage: 1.1 }));
});
test("actual producer DTOs through original success envelope/SDK to adapter, exact URLs and whitelist", async t => {
  const calls = [], payloads = [samples.sources, samples.indexes, samples.built, samples.detail, samples.chunks, samples.search, samples.chunkSource];
  t.mock.method(globalThis, "fetch", async (url, init) => { calls.push([url, init]); return new Response(JSON.stringify(createSuccessEnvelope(payloads.shift())), { headers: { "content-type": "application/json", "x-correlation-id": "cid-index-fixture" } }); });
  const fence = new SideEffectFence(); fence.activate();
  const api = createKnowledgeIndexApi(createClientApi(() => "https://fixture.invalid/api"), fence), abort = new AbortController();
  await api.sources(enterpriseId, 1, 20, "query", abort.signal); await api.indexes(enterpriseId, 1, 20, abort.signal);
  await api.build(enterpriseId, { source: { ...samples.built.source, forged: "DO_NOT_SEND" }, expectedIndexVersion: null, requestKey: "same-key", forged: "DO_NOT_SEND" }, abort.signal);
  await api.read(enterpriseId, samples.detail.id, abort.signal); await api.chunks(enterpriseId, samples.detail.id, 1, 20, abort.signal);
  await api.search(enterpriseId, "退款 & 期限", 1, 20, abort.signal); await api.source(enterpriseId, samples.detail.id, samples.chunkSource.id, abort.signal);
  assert.equal(calls[0][0], `https://fixture.invalid/api${KNOWLEDGE_INDEX_PATH}/sources?enterpriseId=${enterpriseId}&page=1&pageSize=20&purpose=query`);
  assert.equal(calls[5][0].endsWith("query=%E9%80%80%E6%AC%BE+%26+%E6%9C%9F%E9%99%90"), true);
  assert.deepEqual(JSON.parse(calls[2][1].body), { enterpriseId, source: samples.built.source, expectedIndexVersion: null, requestKey: "same-key" });
  calls.forEach(([, init]) => { assert.equal(init.credentials, "include"); assert.equal(init.cache, "no-store"); assert.equal(init.signal, abort.signal); });
});
test("original exception filter produces actual error/CID envelope; SDK retains trusted code/status without exposing body", async t => {
  const { ITradeExceptionFilter } = require(resolve(producerRoot, "apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts"));
  const { correlateRequest } = require(resolve(producerRoot, "packages/core/src/index.ts"));
  const { HttpException } = createRequire(resolve(producerRoot, "apps/api/package.json"))("@nestjs/common");
  for (const status of [400, 401, 403, 404, 409, 503]) {
    const headers = {}; let raw;
    const response = { statusCode: 0, setHeader: (key, value) => { headers[key] = value; }, end: value => { raw = value; } };
    const request = { headers: { "x-correlation-id": "cid-index-error" } }; correlateRequest(request, response);
    await new ITradeExceptionFilter().catch(new HttpException({ code: "UNTRUSTED_BACKEND_DETAIL", privateBody: "DO_NOT_EXPOSE" }, status),
      { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) });
    assert.equal(JSON.parse(raw).error.correlationId, "cid-index-error");
    assert.equal(raw.includes("DO_NOT_EXPOSE"), false);
    t.mock.method(globalThis, "fetch", async () => new Response(raw, { status: response.statusCode, headers }));
    const fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createKnowledgeIndexApi(createClientApi(() => "https://fixture.invalid/api"), fence, () => denied++);
    await assert.rejects(api.read(enterpriseId, samples.detail.id), e => e instanceof ClientRequestFailure && e.status === status && e.code === headers["X-AIJ-Error-Code"] && e.correlationId === "cid-index-error");
    assert.equal(denied, [401, 403].includes(status) ? 1 : 0);
    t.mock.restoreAll();
  }
  assert.match(model.failure({ status: 409, code: "VERSION_CONFLICT", correlationId: "cid-valid-123" }).message, /CID：cid-valid-123/);
  assert.equal(model.failure({ status: 409, correlationId: "<script>" }).cid, null);
});
test("invalid success envelope and malformed producer payload fail closed", async t => {
  for (const body of [{ data: samples.indexes }, { success: true, data: samples.indexes }, createSuccessEnvelope({ ...samples.indexes, total: "1" })]) {
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }));
    const fence = new SideEffectFence(); fence.activate();
    await assert.rejects(createKnowledgeIndexApi(createClientApi(() => "https://fixture.invalid/api"), fence).indexes(enterpriseId, 1, 20));
    t.mock.restoreAll();
  }
});
test("real producer controller builds persisted fixture chunks, lexical nonempty/empty, source detail and versions", async () => {
  const f = fixture(), built = await ready(f); assert.equal(built.state, "ready"); assert.equal(built.indexVersion, 1);
  await f.c.openIndex(built); assert.equal(f.c.getSnapshot().chunks.total, 2);
  await f.c.openSource(f.c.getSnapshot().chunks.items[0]); assert.equal(f.c.getSnapshot().source.content, producer.sampleContent.slice(0, 800));
  f.c.closeSource(); f.c.edit("退款期限是多少"); await f.c.search(); assert.ok(f.c.getSnapshot().hits.items.length);
  await f.c.openSource(f.c.getSnapshot().hits.items[0], f.c.getSnapshot().hits.items[0].matchingTerms);
  assert.equal(f.c.getSnapshot().source.source.sourceRevision, 1); f.c.closeSource();
  f.c.edit("量子传送原理"); await f.c.search(); assert.equal(f.c.getSnapshot().hits.total, 0);
  await f.c.build(); assert.equal(f.c.getSnapshot().buildResult.indexVersion, 2);
});
test("source revision upgrade uses actual producer latestIndexVersion although old authorized indexes disappear", async () => {
  const f = fixture(); await ready(f);
  f.server.state.source = { ...f.server.state.source, source: { ...f.server.state.source.source, sourceRevision: 2 } };
  await f.c.load(); assert.equal(f.c.getSnapshot().indexes.total, 0);
  const source = f.c.getSnapshot().sources.items[0]; assert.equal(source.latestIndexVersion, 1); assert.equal(source.source.sourceRevision, 2);
  f.c.select(source); await f.c.build();
  assert.equal(f.calls.filter(x => x[0] === "build").at(-1)[1].expectedIndexVersion, 1);
  assert.equal(f.c.getSnapshot().buildResult.indexVersion, 2);
});
test("uncertain build response preserves exact request key, expected CAS and source on retry", async () => {
  const f = fixture(); await selected(f); const build = f.api.build; let first = true;
  f.api.build = async (...args) => { const result = await build(...args); if (first) { first = false; throw { status: 503 }; } return result; };
  f.c.edit("保留这段检索输入"); await f.c.build(); assert.ok(f.c.getSnapshot().binding); assert.equal(f.c.getSnapshot().buildResult, null);
  const binding = structuredClone(f.c.getSnapshot().binding); await f.c.build();
  const calls = f.calls.filter(x => x[0] === "build"); assert.deepEqual(calls[0][1], binding); assert.deepEqual(calls[1][1], binding);
  assert.equal(f.c.getSnapshot().buildResult.idempotentReplay, true); assert.equal(f.c.getSnapshot().draft, "保留这段检索输入");
});
test("409 keeps input and original binding, requires explicit refreshed CAS before a new request", async () => {
  const f = fixture(); await selected(f); f.c.edit("退款");
  await f.server.service.build(f.server.request, f.server.input("competing-writer", null));
  await f.c.build(); assert.equal(f.c.getSnapshot().conflict, true); assert.equal(f.c.getSnapshot().draft, "退款"); assert.ok(f.c.getSnapshot().binding);
  await f.c.build(); assert.equal(f.calls.filter(x => x[0] === "build").length, 1);
  await f.c.recheck(); assert.equal(f.c.getSnapshot().draft, "退款"); assert.equal(f.c.getSnapshot().sources.items[0].latestIndexVersion, 1);
  assert.equal(f.c.getSnapshot().selected.latestIndexVersion, 1); assert.deepEqual(f.c.getSnapshot().selected.source, f.server.state.source.source);
  f.c.select(f.c.getSnapshot().sources.items[0]); await f.c.build(); assert.equal(f.c.getSnapshot().buildResult.indexVersion, 2);
});
test("building is never presented ready and same-key polling returns authoritative state", async () => {
  const building = { ...samples.built, state: "building", active: false, chunkCount: 0, idempotentReplay: false };
  const f = fixture({ build: async () => building }); await selected(f); await f.c.build();
  assert.equal(f.c.getSnapshot().buildResult.state, "building"); assert.ok(f.c.getSnapshot().binding); assert.equal(f.c.getSnapshot().chunks, null);
  assert.match(f.c.getSnapshot().notice, /尚不代表/); assert.match(html(f), /构建中/);
  await f.c.build(); assert.ok(f.c.getSnapshot().binding);
});
test("failed build remains failed with no derived source and permits a new CAS request", async () => {
  const f = fixture({ build: async () => samples.failedBuild }); await selected(f);
  // The actual failed sample has an oversized-source digest, matching that producer source is required.
  f.server.state.source = { ...f.server.state.source, contentDigest: samples.failedBuild.contentDigest, content: "x".repeat(50001) };
  await f.c.load(); f.c.select(f.c.getSnapshot().sources.items[0]); await f.c.build();
  assert.equal(f.c.getSnapshot().buildResult.state, "failed"); assert.equal(f.c.getSnapshot().binding, null); assert.equal(f.c.getSnapshot().chunks, null);
  assert.match(html(f), /SOURCE_LIMIT/);
});
test("query-only shared member can search and view exact source without build/manage", async () => {
  const f = fixture({}, { view: true, operate: false, manage: false, query: true }, true);
  await f.server.service.build(f.server.request, f.server.input()); f.server.state.manage = false;
  await selected(f); await f.c.build(); assert.equal(f.calls.filter(x => x[0] === "build").length, 0);
  f.c.edit("退款期限是多少"); await f.c.search(); await f.c.openSource(f.c.getSnapshot().hits.items[0]);
  assert.equal(f.c.getSnapshot().source.source.kind, "shared"); assert.match(html(f), /只读检索/);
});
test("all four collections request real page2 and preserve server totals (fault-injected pagination expansion)", async () => {
  const requests = [], f = fixture(); await ready(f); const detail = f.c.getSnapshot().buildResult;
  const pageOf = (kind, item) => async (...args) => {
    const page = args[kind === "sources" || kind === "indexes" ? 1 : 2]; requests.push([kind, page]);
    return { items: page === 1 ? Array.from({ length: 20 }, (_, n) => kind === "sources" ? { ...item, source: { ...item.source, documentId: `source${n}` } }
      : kind === "indexes" ? { ...item, id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` }
        : { ...item, id: `00000000-0000-5000-8000-${String(n).padStart(12, "0")}` }) : [item], total: 21, page, pageSize: 20 };
  };
  f.api.sources = pageOf("sources", f.c.getSnapshot().sources.items[0]); f.api.indexes = pageOf("indexes", detail);
  await f.c.load(); await f.c.sourceListPage(2); await f.c.indexListPage(2);
  f.api.chunks = pageOf("chunks", samples.chunks.items[0]); f.api.read = async () => samples.detail;
  // Selected index ID must match actual detail when opening the fault-injected chunk page.
  f.api.indexes = async () => samples.indexes; await f.c.load(); await f.c.openIndex(f.c.getSnapshot().indexes.items[0]); await f.c.chunkListPage(2);
  f.api.search = pageOf("search", samples.search.items[0]); f.c.edit("退款"); await f.c.search(); await f.c.search(2);
  assert.deepEqual(requests.filter(x => x[1] === 2).map(x => x[0]), ["sources", "indexes", "chunks", "search"]);
  assert.equal(f.c.getSnapshot().hits.total, 21);
});
test("source revocation/error removes all old source and match data, preserves input; no source download API exists", async () => {
  const f = fixture(); await ready(f); f.c.edit("退款期限是多少"); await f.c.search(); const hit = f.c.getSnapshot().hits.items[0];
  await f.c.openSource(hit); assert.ok(f.c.getSnapshot().source); f.c.closeSource(); f.server.state.withdrawn = true;
  await f.c.openSource(hit); assert.equal(f.c.getSnapshot().source, null); assert.equal(f.c.getSnapshot().hits, null); assert.equal(f.c.getSnapshot().draft, "退款期限是多少");
  assert.equal("download" in f.api, false);
});
test("dispose/pagehide/close cancel pending work; late source successes cannot restore data", async () => {
  for (const action of ["dispose", "clearPrivate", "closeSource"]) {
    const f = fixture(); const built = await ready(f); await f.c.openIndex(built); const chunk = f.c.getSnapshot().chunks.items[0];
    const wait = deferred(); let signal;
    f.api.source = (_e, _id, _chunk, currentSignal) => { signal = currentSignal; return wait.promise; };
    const pending = f.c.openSource(chunk); f.c[action](); wait.resolve(samples.chunkSource); await pending;
    assert.equal(signal.aborted, true); assert.equal(f.c.getSnapshot().source, null);
  }
});
test("new identity/api generation drops old list completion and denial", async () => {
  for (const late of ["success", "denial"]) {
    const wait = deferred(), f = fixture({ sources: () => wait.promise }); const pending = f.c.start();
    f.c.dispose(); const next = fixture(); await next.c.start();
    if (late === "success") wait.resolve(samples.sources); else wait.reject({ status: 403 }); await pending;
    assert.equal(f.c.getSnapshot().sources, null); assert.equal(next.c.getSnapshot().denied, false);
  }
});
test("SideEffectFence suppresses late success and 401/403 without revoking the new session", async () => {
  for (const result of ["success", 401, 403]) {
    const fence = new SideEffectFence(); fence.activate(); const wait = deferred(); let denied = 0;
    const api = createKnowledgeIndexApi(() => wait.promise, fence, () => denied++), pending = api.indexes(enterpriseId, 1, 20);
    fence.invalidate(); fence.activate(); if (result === "success") wait.resolve(samples.indexes); else wait.reject({ status: result });
    await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0); assert.equal(typeof fence.begin(), "number");
  }
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred(), abort = new AbortController(); let denied = 0;
  const pending = createKnowledgeIndexApi(() => wait.promise, fence, () => denied++).indexes(enterpriseId, 1, 20, abort.signal);
  abort.abort(); wait.reject({ status: 403 }); await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0);
});
test("permission denial clears private state and disables further calls", async () => {
  const f = fixture(); const built = await ready(f); await f.c.openIndex(built);
  f.api.source = async () => { throw { status: 403 }; }; await f.c.openSource(f.c.getSnapshot().chunks.items[0]);
  assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().sources, null); assert.equal(f.c.getSnapshot().selected, null);
  const count = f.calls.length; await f.c.search(); await f.c.build(); assert.equal(f.calls.length, count);
});
test("actual producer PDF page intersections and paragraph references use absolute UTF16 positions", async () => {
  const f = fixture();
  f.server.state.source = { ...f.server.state.source, fileId: "cfileindexoriginal00000001", fileChecksum: "a".repeat(64), parserVersion: "pdfjs-dist@6.5.438",
    pages: [{ page: 1, start: 0, end: 40 }, { page: 2, start: 40, end: producer.sampleContent.length }] };
  const built = await ready(f); await f.c.openIndex(built); const chunk = f.c.getSnapshot().chunks.items[0];
  await f.c.openSource(chunk); const source = f.c.getSnapshot().source;
  assert.deepEqual(source.pages, [{ page: 1, start: 0, end: 40 }, { page: 2, start: 40, end: 800 }]);
  f.c.page(2); assert.equal(f.c.getSnapshot().sourcePage, 2);
  assert.equal(source.content.slice(source.pages[1].start - source.start, source.pages[1].end - source.start), producer.sampleContent.slice(40, 800));
  assert.deepEqual(source.paragraphs, [1, 2]); f.c.page(99); assert.equal(f.c.getSnapshot().sourcePage, 2);
  f.c.page(null); assert.equal(f.c.getSnapshot().sourcePage, null);
});
test("cancel unknown build keeps request binding and late completion cannot restore source or result", async () => {
  const f = fixture(); await selected(f); const wait = deferred(); let signal;
  f.api.build = (_e, _input, currentSignal) => { signal = currentSignal; return wait.promise; };
  const pending = f.c.build(), binding = structuredClone(f.c.getSnapshot().binding); f.c.cancelPending();
  wait.resolve(samples.built); await pending;
  assert.equal(signal.aborted, true); assert.deepEqual(f.c.getSnapshot().binding, binding); assert.equal(f.c.getSnapshot().buildResult, null);
  assert.match(f.c.getSnapshot().error, /状态仍未知/);
});
test("exact whitespace-only saved chunk is preserved, never trimmed or rejected as empty source", async () => {
  const f = fixture(), content = `a${" ".repeat(1600)}`;
  f.server.state.source = { ...f.server.state.source, content, contentDigest: createHash("sha256").update(content).digest("hex") };
  const built = await ready(f); await f.c.openIndex(built); const chunk = f.c.getSnapshot().chunks.items[1];
  await f.c.openSource(chunk); const source = f.c.getSnapshot().source;
  assert.equal(source.content, content.slice(chunk.start, chunk.end)); assert.equal(source.content.trim(), "");
});
test("UTF16 literal highlight merge and safe long source text; protected empty/unwired states", async () => {
  assert.deepEqual(model.highlightRanges("a😀退款期限", ["😀", "退款", "款期"]), [{ start: 1, end: 6 }]);
  const f = fixture(); await ready(f); f.c.edit("退款"); await f.c.search(); assert.match(html(f), /词法检索/);
  assert.match(html(f), /原文版本/); assert.doesNotMatch(html(f), /向量分数|准确率|模型生成/);
  const props = { ...f.props, api: undefined }; assert.match(renderToStaticMarkup(React.createElement(KnowledgeIndexPanel, props)), /尚未接线/);
  assert.match(renderToStaticMarkup(React.createElement(KnowledgeIndexPanel, { ...props, enterprise: null })), /选择已授权企业/);
  assert.match(renderToStaticMarkup(React.createElement(KnowledgeIndexPanel, { ...props, permissions: { ...permissions, query: false } })), /没有知识查询权限/);
  const state = { ...f.c.getSnapshot(), error: "<img src=x onerror=alert(1)>" };
  const text = renderToStaticMarkup(React.createElement(KnowledgeIndexView, { props: f.props, state, controller: f.c }));
  assert.match(text, /&lt;img/); assert.doesNotMatch(text, /<img src=x/);
});
