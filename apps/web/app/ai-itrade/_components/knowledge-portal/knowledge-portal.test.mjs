import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

// Node 24's native TS stripping, with local extension resolution only. No borrowed dependencies.
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context);
  return nextResolve(specifier, context);
} });
const { createLakehouseController } = await import("./state.ts");
const { referencedIndexes, loadedBatchRows, loadedLineage, contextKey, adjacentTab } = await import("./model.ts");
const { validateBatch, validatePage } = await import("../industry-catalog/model.ts");
const { validateIndex } = await import("../knowledge-index/model.ts");
const rights = { view: true, operate: true, manage: true, query: true };
const digest = "a".repeat(64), secondDigest = "b".repeat(64), date = "2026-12-01T01:02:03.000Z";
const summary = (id = "batch-1") => ({ id, industry: "sample-industry-1", theme: "compliance", format: "csv", inputDigest: digest,
  status: "partial_failed", totalRows: 3, importedRows: 1, duplicateRows: 1, invalidRows: 1, createdAt: date });
const rows = [
  { id: "row-1", rowNumber: 1, inputDigest: digest, status: "imported", documentId: "original-document-1", revision: 2, checksum: digest, errorCode: null },
  { id: "row-2", rowNumber: 2, inputDigest: digest, status: "duplicate", documentId: "original-document-1", revision: 2, checksum: digest, errorCode: null },
  { id: "row-3", rowNumber: 3, inputDigest: digest, status: "invalid", documentId: null, revision: null, checksum: null, errorCode: "INVALID_DOCUMENT_FIELDS" },
];
const batch = (id = "batch-1") => ({ ...summary(id), rows, idempotentReplay: false });
const index = (patch = {}) => ({ id: "11111111-1111-4111-8111-111111111111", source: { kind: "private", documentId: "original-document-1", sourceRevision: 2, publicationId: null },
  title: "合成合同样本", contentDigest: digest, indexVersion: 3, chunkerVersion: "itrade-utf16/v1", state: "ready", active: true, chunkCount: 2,
  failureCode: null, createdAt: date, updatedAt: date, capabilities: { query: true, rebuild: true }, ...patch });
const page = (items, total = items.length, number = 1) => ({ items, total, page: number, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function fixture({ permissions = rights, catalog = {}, indexes = {}, enterpriseId = "enterprise-A" } = {}) {
  const calls = [];
  // Any accidental mutation, model action, content query or N+1 source read fails the test.
  const only = object => new Proxy(object, { get(target, key) {
    if (key in target) return target[key];
    return () => { throw new Error(`Unexpected API method: ${String(key)}`); };
  } });
  const catalogApi = only({ list: async (...args) => { calls.push(["catalog.list", ...args]); return page([summary()]); },
    detail: async (...args) => { calls.push(["catalog.detail", ...args]); return batch(args[1]); }, ...catalog });
  const indexApi = only({ indexes: async (...args) => { calls.push(["index.indexes", ...args]); return page([index()]); }, ...indexes });
  const c = createLakehouseController({ catalogApi, indexApi, enterpriseId, permissions });
  return { c, calls };
}

const producerSample = process.env.B23_PRODUCER_SAMPLE;
test("original serializer accepts the coordinator's actual successful catalog payload", { skip: !producerSample || !existsSync(producerSample) }, () => {
  const original = JSON.parse(readFileSync(producerSample, "utf8"));
  assert.equal(original.sourceSha, "844e37664f6b07e97098935a62abb9c4f9120227");
  assert.equal(original.serverProduced, true);
  const parsed = validatePage(original.catalog, 1);
  assert.equal(parsed.pageSize, 20);
  assert.deepEqual(new Set(parsed.items.map(item => item.status)), new Set(["succeeded", "partial_failed", "all_duplicate"]));
  const totals = loadedBatchRows(parsed);
  assert.equal(totals.total, parsed.items.reduce((sum, item) => sum + item.totalRows, 0));
  assert.equal(totals.imported + totals.duplicate + totals.invalid, totals.total);
});

test("refresh issues exactly two sequential authorized original list requests, with no automatic details or writes", async () => {
  const first = deferred(), calls = [];
  const f = fixture({ catalog: { list: async (...args) => { calls.push(["catalog", ...args]); return first.promise; } },
    indexes: { indexes: async (...args) => { calls.push(["index", ...args]); return page([index()]); } } });
  const pending = f.c.start();
  assert.deepEqual(calls.map(x => x[0]), ["catalog"]);
  assert.equal(calls[0][1], "enterprise-A"); assert.equal(calls[0][2], 1); assert.deepEqual(calls[0][3], {});
  assert.ok(calls[0][4] instanceof AbortSignal);
  first.resolve(page([summary()])); await pending;
  assert.deepEqual(calls.map(x => x[0]), ["catalog", "index"]);
  assert.deepEqual(calls[1].slice(1, 4), ["enterprise-A", 1, 20]);
  assert.equal(calls[1][4], calls[0][4]);
  assert.equal(f.c.getSnapshot().batches.total, 1); assert.equal(f.c.getSnapshot().indexes.total, 1);
  assert.equal(f.c.getSnapshot().batch, null); assert.equal(f.c.getSnapshot().pending, null);
});

test("permission matrix follows original owner requirements; operate never grants read permission", async () => {
  for (const [permissions, expected] of [
    [{ view: false, operate: true, manage: true, query: true }, []],
    [{ view: true, operate: true, manage: false, query: false }, []],
    [{ view: true, operate: false, manage: true, query: false }, ["catalog.list"]],
    [{ view: true, operate: false, manage: false, query: true }, ["index.indexes"]],
    [{ view: true, operate: false, manage: true, query: true }, ["catalog.list", "index.indexes"]],
  ]) {
    const f = fixture({ permissions }); await f.c.start();
    assert.deepEqual(f.calls.map(x => x[0]), expected);
  }
});

test("detail is explicit, bounded to loaded IDs, validated by the original serializer including null/error/version fields", async () => {
  const f = fixture(); await f.c.start();
  await f.c.selectBatch("unseen-batch"); assert.equal(f.calls.length, 2);
  await f.c.selectBatch("batch-1");
  assert.equal(f.calls.length, 3); assert.equal(f.calls[2][0], "catalog.detail");
  assert.deepEqual(f.c.getSnapshot().batch, validateBatch(batch(), "batch-1"));
  assert.equal(f.c.getSnapshot().batch.rows[2].documentId, null);
  assert.equal(f.c.getSnapshot().batch.rows[0].revision, 2);
  assert.equal(f.c.getSnapshot().batch.rows[2].errorCode, "INVALID_DOCUMENT_FIELDS");
  for (const patch of [{ revision: null }, { checksum: null }, { status: "repaired" }])
    assert.throws(() => validateBatch({ ...batch(), rows: [{ ...rows[0], ...patch }, ...rows.slice(1)] }));
});

test("page controls preserve exact page/pageSize/total and do not fetch other pages or make unbounded requests", async () => {
  const catalogCalls = [], indexCalls = [];
  const f = fixture({ catalog: { list: async (_e, number, filters, signal) => {
    catalogCalls.push([number, filters, signal]); return page(number === 1 ? Array.from({ length: 20 }, (_, i) => summary(`batch-${i}`)) : [summary("batch-last")], 21, number);
  } }, indexes: { indexes: async (_e, number, size) => {
    indexCalls.push([number, size]); return page(number === 1 ? Array.from({ length: 20 }, (_, i) => index({ id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}` })) : [index()], 21, number);
  } } });
  await f.c.start(); await f.c.batchPage(2); await f.c.indexPage(2);
  assert.deepEqual(catalogCalls.map(x => x[0]), [1, 2]); assert.deepEqual(indexCalls, [[1, 20], [2, 20]]);
  assert.deepEqual(f.c.getSnapshot().batches, page([summary("batch-last")], 21, 2));
  assert.equal(f.c.getSnapshot().indexes.page, 2); assert.equal(f.c.getSnapshot().indexes.total, 21);
  await f.c.batchPage(3); await f.c.indexPage(0); await f.c.indexPage(1.5); await f.c.batchPage(10001);
  assert.equal(catalogCalls.length, 2); assert.equal(indexCalls.length, 2);
});

test("malformed payloads fail closed; refresh errors preserve a previous valid snapshot without inventing totals", async () => {
  let attempts = 0;
  const f = fixture({ catalog: { list: async () => ++attempts === 1 ? page([summary()]) : { ...page([summary()]), total: "1" } } });
  await f.c.start(); const good = f.c.getSnapshot().batches;
  await f.c.reload(); assert.equal(f.c.getSnapshot().batches, good);
  assert.match(f.c.getSnapshot().error, /读取未完成/); assert.equal(f.calls.length, 1); // only first index read
  assert.throws(() => validateIndex(index({ state: "ready", failureCode: "FAILED" })));
  assert.throws(() => validateIndex(index({ source: { ...index().source, publicationId: "untrusted" } })));
});

test("401/403 clear all metadata and stop the sequential read; ordinary errors expose only bounded codes and CID", async () => {
  for (const status of [401, 403]) {
    let denied = false;
    const f = fixture({ catalog: { list: async () => { if (denied) throw { status }; return page([summary()]); } } });
    await f.c.start(); await f.c.selectBatch("batch-1"); denied = true; await f.c.reload();
    const s = f.c.getSnapshot(); assert.equal(s.denied, true); assert.equal(s.batches, null); assert.equal(s.indexes, null); assert.equal(s.batch, null);
    assert.equal(s.pending, null); await f.c.reload(); assert.equal(f.calls.filter(x => x[0] === "index.indexes").length, 1);
  }
  const f = fixture({ indexes: { indexes: async () => { throw { status: 503, code: "ORIGINAL_UNAVAILABLE", correlationId: "cid-safe-123", message: "SECRET_BODY" }; } } });
  await f.c.start(); assert.match(f.c.getSnapshot().error, /ORIGINAL_UNAVAILABLE.*cid-safe-123/);
  assert.doesNotMatch(f.c.getSnapshot().error, /SECRET_BODY/);
});

test("session disposal aborts late reads, never starts the next request, and cannot alter a new enterprise", async () => {
  const late = deferred(); let oldSignal;
  const old = fixture({ catalog: { list: async (_e, _p, _f, signal) => { oldSignal = signal; return late.promise; } } });
  const pending = old.c.start(); old.c.dispose(); assert.equal(oldSignal.aborted, true);
  const fresh = fixture({ enterpriseId: "enterprise-B" }); await fresh.c.start();
  late.resolve(page([summary("private-A")])); await pending;
  assert.equal(old.c.getSnapshot().batches, null); assert.equal(old.calls.length, 0);
  assert.equal(fresh.calls[0][1], "enterprise-B"); assert.equal(fresh.c.getSnapshot().batches.items[0].id, "batch-1");
  assert.notEqual(contextKey("session-A", "enterprise-A"), contextKey("session-B", "enterprise-A"));
  assert.notEqual(contextKey("session-A", "enterprise-A"), contextKey("session-A", "enterprise-B"));
  assert.notEqual(contextKey("session-A", "enterprise-A", [true]), contextKey("session-A", "enterprise-A", [false]));
});

test("pagehide suspension discards late errors and can explicitly resume; late denied reads do not poison a new start", async () => {
  const wait = deferred(); let calls = 0;
  const f = fixture({ catalog: { list: async () => ++calls === 1 ? wait.promise : page([summary()]) } });
  const old = f.c.start(); f.c.clearPrivate(); await f.c.resume();
  wait.reject({ status: 403 }); await old;
  assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().suspended, false);
  assert.equal(f.c.getSnapshot().batches.items[0].id, "batch-1");
  assert.equal(f.calls.length, 1); // resumed index read only
});

test("lineage requires exact private saved version and digest; absent page match never fabricates an index", () => {
  const exact = validateIndex(index()), inactive = validateIndex(index({ id: "22222222-2222-4222-8222-222222222222", active: false }));
  const others = [index({ contentDigest: secondDigest }), index({ source: { ...exact.source, sourceRevision: 1 } }),
    index({ source: { ...exact.source, documentId: "other-original-document" } }),
    index({ source: { ...exact.source, kind: "shared", publicationId: "33333333-3333-4333-8333-333333333333" } })].map(x => validateIndex(x));
  assert.deepEqual(referencedIndexes(rows[0], [exact, ...others, inactive]), [exact, inactive]);
  assert.deepEqual(referencedIndexes(rows[2], [exact]), []);
  assert.deepEqual(loadedLineage(batch(), [exact]).map(x => x.indexes.length), [1, 1, 0]);
  assert.deepEqual(referencedIndexes(rows[0], []), []);
  assert.deepEqual(loadedBatchRows(page([summary()], 101)), { total: 3, imported: 1, duplicate: 1, invalid: 1 });
});

test("keyboard tabs wrap in both directions and support Home/End without treating Enter as a model action", () => {
  const tabs = ["questions", "catalog", "indexes"];
  assert.equal(adjacentTab(tabs, "questions", "ArrowLeft"), "indexes");
  assert.equal(adjacentTab(tabs, "indexes", "ArrowRight"), "questions");
  assert.equal(adjacentTab(tabs, "catalog", "Home"), "questions");
  assert.equal(adjacentTab(tabs, "catalog", "End"), "indexes");
  assert.equal(adjacentTab(tabs, "questions", "Enter"), null);
});
