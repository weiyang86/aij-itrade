import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../../apps/api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" }, moduleTypes: { "**/packages/ui/src/**/*.ts": "cjs" } });
// Resolve the existing UI source in this isolated checkout; no generated package or
// dependency link is borrowed from root/another worktree.
const Module = require("node:module"), originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) { return name === "@aij/ui" ? fileURLToPath(new URL("../../../../../../packages/ui/src/index.ts", import.meta.url)) : originalResolve.call(this, name, ...args); };
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { IndustryCatalogView, IndustryCatalogPanel } = require("./panel.tsx");
const { createIndustryCatalogController } = require("./state.ts");
const { createIndustryCatalogApi } = require("./api.ts");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { industryCatalogMessages, industryNames, themeNames } = require("./messages.ts");
const { industrySample, sampleCsv, SAMPLE_DATASET_VERSION } = require("./samples.ts");
const dataset = require("../../../../../../fixtures/ai-itrade/industry-samples-v2026-12/samples.json");
const { parseKnowledgeCsvRows } = require("../../../../../../apps/api/src/plugins/aij-ai/knowledge-csv-parser.ts");
const { validateDirectory, validatePage, validateBatch, validateSource, validateSearch } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { fixture, importInput } = require("../../../../../../apps/api/src/plugins/ai-itrade/industry-catalog/test-fixture.ts");
const wire = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
async function producer() {
  const f = fixture(), raw = { enterpriseId: "enterprise-A" }, batch = await f.service.import(f.request, importInput());
  f.searchable(batch.rows[0].documentId);
  return { directory: wire(await f.service.directory(f.request, raw)), batch: wire(batch), page: wire(await f.service.list(f.request, raw)),
    source: wire(await f.service.source(f.request, batch.rows[0].id, raw)), search: wire(await f.service.query(f.request, { ...raw, query: "售后响应" })) };
}
function client(p, overrides = {}, patch = {}) {
  const api = { directory: async () => p.directory, list: async () => p.page, import: async () => p.batch,
    detail: async () => p.batch, source: async () => p.source, query: async () => p.search, ...overrides };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A", enabled: true,
    permissions: { view: true, operate: true, manage: true, query: true }, ...patch };
  return { props, c: createIndustryCatalogController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => "stable-key-1" }) };
}
const html = f => renderToStaticMarkup(React.createElement(IndustryCatalogView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
const localizedHtml = (f, locale) => renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(IndustryCatalogView, { props: f.props, state: f.c.getSnapshot(), controller: f.c })));
const escaped = value => renderToStaticMarkup(React.createElement(React.Fragment, null, value));

test("all nine versioned samples round-trip through the existing CSV parser without translated content", () => {
  assert.equal(SAMPLE_DATASET_VERSION, "v2026.12");
  for (const sample of dataset.documents) {
    assert.deepEqual(industrySample(sample.industry, sample.theme), sample);
    const csv = sampleCsv(sample), parsed = parseKnowledgeCsvRows(csv);
    assert.deepEqual(parsed.headers, ["documentCode", "title", "content"]);
    assert.deepEqual(parsed.rows, [[sample.documentCode, sample.title, sample.content]]);
    assert.ok(Buffer.byteLength(csv, "utf8") < 50 * 1024);
    assert.ok(parsed.rows[0].every(value => [...value].length <= 2000 && !/^[=+@-]/.test(value)));
  }
});
test("explicit sample load fills only the selected original draft, preserves format and never submits", async () => {
  const p = await producer(), calls = [], f = client(p, { import: async (...args) => { calls.push(args); return p.batch; } });
  const beforeReady = f.c.getSnapshot(); f.c.loadSample(); assert.equal(f.c.getSnapshot(), beforeReady);
  await f.c.start();
  for (const sample of dataset.documents) for (const format of ["text", "csv"]) {
    f.c.changeDraft({ industry: sample.industry, theme: sample.theme, format, content: "自由原文" });
    f.c.loadSample(); const state = f.c.getSnapshot();
    assert.deepEqual(state.draft, { industry: sample.industry, theme: sample.theme, format, documentCode: sample.documentCode, title: sample.title, content: sample.content, csv: sampleCsv(sample) });
    assert.equal(state.binding, null); assert.equal(state.batch, null); assert.equal(calls.length, 0);
    assert.match(state.notice, /尚未导入/);
  }
  // Loading keeps the original editable import path; only the original submit sends it.
  f.c.changeDraft({ format: "text", documentCode: "manual-document", title: "用户标题", content: "用户正文\n保持原文" });
  await f.c.submit(); assert.equal(calls.length, 1);
  assert.equal(calls[0][1].documentCode, "manual-document"); assert.equal(calls[0][1].content, "用户正文\n保持原文");
});
test("sample load cannot change bound, pending, denied, suspended, disabled or read-only requests", async () => {
  const p = await producer(), calls = [], wait = deferred();
  const f = client(p, { import: async (...args) => { calls.push(args); throw new Error("unknown result"); } });
  await f.c.start(); f.c.loadSample(); await f.c.submit();
  const bound = f.c.getSnapshot(); f.c.loadSample(); assert.equal(f.c.getSnapshot(), bound);
  await f.c.submit(); assert.deepEqual(calls[0].slice(0, 3), calls[1].slice(0, 3));
  assert.match(html(f), /<button[^>]*type="button"[^>]*disabled=""[^>]*><span>载入本行业样例/);
  const pending = client(p, { list: () => wait.promise }); const loading = pending.c.start();
  const snapshot = pending.c.getSnapshot(); pending.c.loadSample(); assert.equal(pending.c.getSnapshot(), snapshot);
  wait.resolve(p.page); await loading;
  const cases = [client(p, {}, { enabled: false }), client(p, {}, { permissions: { view: true, manage: true, operate: false, query: true } }),
    client(p, {}, { permissions: { view: false, manage: true, operate: true, query: true } }), client(p, {}, { permissions: { view: true, manage: false, operate: true, query: true } })];
  for (const denied of cases) { await denied.c.start(); const before = denied.c.getSnapshot(); denied.c.loadSample(); assert.equal(denied.c.getSnapshot(), before); }
  f.c.clearPrivate(); const suspended = f.c.getSnapshot(); f.c.loadSample(); assert.equal(f.c.getSnapshot(), suspended);
  const denied = client(p, { detail: async () => { throw { status: 403 }; } }); await denied.c.start(); await denied.c.detail(p.batch.id);
  const forbidden = denied.c.getSnapshot(); denied.c.loadSample(); assert.equal(denied.c.getSnapshot(), forbidden);
});
test("catalog messages cover five languages and preserve every interpolation token", () => {
  const tokens = value => [...value.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]).sort();
  for (const [source, translations] of Object.entries(industryCatalogMessages)) {
    assert.equal(translations.length, 4);
    assert.equal(new Set(translations).size, 4, source);
    translations.forEach(value => { assert.ok(value.trim()); assert.deepEqual(tokens(value), tokens(source), source); });
    assert.equal(businessText("zh", industryCatalogMessages, source), source);
  }
});
test("five-language rendering changes interface labels while retaining original draft, query, evidence and binding", async () => {
  const p = await producer(), calls = [];
  p.search.items[0].title = "校验并导入"; p.search.items[0].excerpt = "资料正文";
  p.search.items[0].locations = [{ start: 0, end: 4, text: "导入成功" }];
  const f = client(p, { import: async (...args) => { calls.push(args); throw new Error("unknown result"); } });
  f.props.enterprise.name = "贸易合规";
  await f.c.start(); f.c.changeQuery("贸易合规"); await f.c.query();
  f.c.changeDraft({ documentCode: "manual-01", title: "校验并导入", content: "导入成功", csv: 'documentCode,title,content\nmanual-01,资料标题,"原文"' });
  const original = f.c.getSnapshot();
  for (const locale of ["zh", "en", "id", "th", "vi"]) {
    const output = localizedHtml(f, locale), t = source => businessText(locale, industryCatalogMessages, source);
    assert.ok(output.includes(escaped(t("行业主题样例资料目录")))); assert.ok(output.includes(escaped(t("载入本行业样例"))));
    assert.ok(output.includes(t(industryNames["sample-industry-1"]))); assert.ok(output.includes(t(themeNames.compliance)));
    assert.ok(output.includes("value=\"校验并导入\"")); assert.ok(output.includes("value=\"贸易合规\""));
    assert.ok(output.includes("<h3>校验并导入</h3>")); assert.ok(output.includes("<p>资料正文</p>"));
    assert.ok(output.includes("导入成功</li>")); assert.equal(f.c.getSnapshot(), original); assert.equal(calls.length, 0);
  }
  f.c.changeDraft({ format: "csv" }); const csvState = f.c.getSnapshot();
  for (const locale of ["zh", "en", "id", "th", "vi"]) { assert.ok(localizedHtml(f, locale).includes("manual-01,资料标题,&quot;原文&quot;")); assert.equal(f.c.getSnapshot(), csvState); }
  await f.c.submit(); const bound = f.c.getSnapshot();
  for (const locale of ["zh", "en", "id", "th", "vi"]) { localizedHtml(f, locale); assert.equal(f.c.getSnapshot(), bound); }
  assert.equal(calls.length, 1); assert.equal(calls[0][1].csv, csvState.draft.csv); assert.equal(bound.binding.key, "stable-key-1");
});
test("loaded sample language stays original and sample button uses a non-submit action", async () => {
  const p = await producer(), f = client(p); await f.c.start(); f.c.changeDraft({ industry: "sample-industry-3", theme: "overseas-market" }); f.c.loadSample();
  const loaded = f.c.getSnapshot(), sample = industrySample("sample-industry-3", "overseas-market");
  for (const locale of ["zh", "en", "id", "th", "vi"]) {
    const output = localizedHtml(f, locale);
    assert.ok(output.includes(sample.title)); assert.ok(output.includes("【合成演练资料｜datasetVersion=v2026.12】"));
    assert.equal(f.c.getSnapshot(), loaded);
    const label = businessText(locale, industryCatalogMessages, "载入本行业样例");
    const sampleButton = output.match(/<button\b[^>]*><span>[^<]*<\/span><\/button>/g).find(button => button.includes(escaped(label)));
    assert.ok(sampleButton); assert.ok(sampleButton.includes('type="button"'));
    const uri = output.match(/href="(data:text\/csv;charset=utf-8,[^"]+)"/)[1];
    assert.equal(decodeURIComponent(uri.slice("data:text/csv;charset=utf-8,".length)), sampleCsv(sample));
    assert.ok(output.includes(`download="${sample.documentCode}.csv"`));
  }
});

test("actual server DTO/service/serializer JSON is consumed by every client validator", async () => {
  const p = await producer();
  assert.equal(validateDirectory(p.directory).sampleOnly, true); assert.equal(validatePage(p.page, 1).total, 1);
  assert.equal(validateBatch(p.batch).rows[0].revision, 1);
  assert.equal((await validateSource(p.source, p.batch.rows[0])).content, importInput().content);
  assert.equal(validateSearch(p.search).result, "EVIDENCE_FOUND");
  assert.equal(validateSearch(p.search).items[0].rowId, p.batch.rows[0].id);
  assert.equal(validateSearch({ items: [], result: "REFUSED" }).result, "REFUSED");
  assert.throws(() => validateBatch({ ...p.batch, rows: [{ ...p.batch.rows[0], checksum: null }] }));
  assert.throws(() => validatePage({ ...p.page, total: 21 }, 1));
  assert.throws(() => validateBatch({ ...p.batch, importedRows: 0 }));
  await assert.rejects(validateSource({ ...p.source, content: "tampered" }, p.batch.rows[0]));
  await assert.rejects(validateSource({ ...p.source, revision: 2 }, p.batch.rows[0]));
});
test("SDK whitelists inputs, encodes source IDs and freezes pagination/signal/no-store", async () => {
  const calls = [], p = await producer(), fence = new SideEffectFence(); fence.activate();
  const api = createIndustryCatalogApi(async (...args) => { calls.push(args); return p.batch; }, fence), signal = new AbortController().signal;
  await api.import("enterprise-A", { format: "text", industry: "sample-industry-1", theme: "compliance", documentCode: "sample-01", title: "title", content: "body", memberId: "forged" }, "key", signal);
  await api.source("enterprise A", "row /?", signal); await api.list("enterprise-A", 2, { industry: "sample-industry-2" }, signal);
  await api.directory("enterprise-A", signal); await api.detail("enterprise-A", p.batch.id, signal); await api.query("enterprise-A", "售后响应", signal);
  assert.deepEqual(JSON.parse(calls[0][1].body), { enterpriseId: "enterprise-A", format: "text", industry: "sample-industry-1", theme: "compliance", documentCode: "sample-01", title: "title", content: "body", idempotencyKey: "key" });
  assert.match(calls[1][0], /sources\/row%20%2F%3F\?enterpriseId=enterprise\+A$/);
  assert.match(calls[2][0], /page=2&pageSize=20&industry=sample-industry-2$/);
  calls.forEach(([path, init]) => { assert.ok(path.startsWith("/client/plugins/ai-itrade/industry-catalog/")); assert.equal(init.signal, signal); assert.equal(init.cache, "no-store"); });
});
test("same import input/key survives unknown result, editing is frozen until a new import", async () => {
  const p = await producer(), calls = []; let attempts = 0;
  const f = client(p, { import: async (...args) => { calls.push(args); if (++attempts === 1) throw new Error("network"); return p.batch; } });
  await f.c.start(); f.c.changeDraft({ documentCode: "sample-01", title: "title", content: "body" }); await f.c.submit();
  assert.equal(f.c.getSnapshot().binding.key, "stable-key-1"); f.c.changeDraft({ content: "changed" }); await f.c.submit();
  assert.deepEqual(calls[0].slice(0, 3), calls[1].slice(0, 3)); assert.equal(f.c.getSnapshot().draft.content, "body");
  assert.equal(f.c.getSnapshot().batch.id, p.batch.id); f.c.newImport(); assert.equal(f.c.getSnapshot().binding, null); assert.equal(f.c.getSnapshot().draft.content, "");
});
test("identity dispose and blur clear private state and reject late source/detail responses", async () => {
  const p = await producer(), wait = deferred(), f = client(p, { detail: () => wait.promise }); await f.c.start();
  const pending = f.c.detail(p.batch.id); f.c.dispose(); wait.resolve(p.batch); await pending;
  assert.equal(f.c.getSnapshot().batch, null); assert.equal(f.c.getSnapshot().directory, null);
  const wait2 = deferred(), g = client(p, { source: () => wait2.promise }); await g.c.start(); await g.c.detail(p.batch.id);
  const source = g.c.source(p.batch.rows[0]); g.c.clearPrivate(); wait2.resolve(p.source); await source;
  assert.equal(g.c.getSnapshot().source, null); assert.equal(g.c.getSnapshot().batch, null); assert.equal(g.c.getSnapshot().suspended, true);
});
test("current denial clears drafts; stale SDK denial cannot invalidate a new identity", async () => {
  const p = await producer(), f = client(p, { detail: async () => { throw { status: 403 }; } }); await f.c.start();
  f.c.changeDraft({ content: "private draft" }); await f.c.detail(p.batch.id);
  assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().draft.content, ""); assert.equal(f.c.getSnapshot().batches, null);
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred(); let denied = 0;
  const api = createIndustryCatalogApi(() => wait.promise, fence, () => denied++); const old = api.detail("enterprise-A", "old");
  fence.invalidate(); fence.activate(); wait.reject({ status: 401 }); await assert.rejects(old, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
});
test("disabled host and read-only permission prevent all imports and preserve clear empty/error states", async () => {
  const p = await producer(); let calls = 0;
  const closed = client(p, { directory: async () => { calls++; return p.directory; } }, { enabled: false }); await closed.c.start(); await closed.c.submit(); assert.equal(calls, 0); assert.match(html(closed), /资料目录尚未开放/);
  const read = client(p, {}, { permissions: { view: true, manage: true, operate: false, query: true } }); await read.c.start(); read.c.changeDraft({ content: "forged" }); await read.c.submit(); assert.equal(read.c.getSnapshot().binding, null); assert.match(html(read), /当前为只读访问/);
  const empty = client(p, { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }) }); await empty.c.start(); assert.match(html(empty), /还没有本人导入批次/);
  const failure = client(p, { list: async () => { throw { status: 503 }; } }); await failure.c.start(); assert.match(html(failure), /资料能力暂未就绪/);
  const denied = renderToStaticMarkup(React.createElement(IndustryCatalogPanel, { ...closed.props, permissions: { view: false } })); assert.match(denied, /当前没有企业资料访问权限/);
});
test("producer batch detail and exact source render with escaped content and row provenance", async () => {
  const p = await producer(), f = client(p); await f.c.start(); await f.c.detail(p.batch.id);
  assert.match(html(f), /批次逐行结果/); assert.match(html(f), /准确原版本 v1/);
  await f.c.source(p.batch.rows[0]); assert.equal(f.c.getSnapshot().source.content, p.source.content);
  // Ant Modal portals are browser-owned; SSR checks the content-independent view;
  // root verifies actual modal and 1440/390 layouts in the native host.
  f.c.closeSource(); f.c.dispose(); assert.equal(f.c.getSnapshot().source, null);
});
test("filter and page requests use the current selection, pending state blocks a second read", async () => {
  const p = await producer(), wait = deferred(), calls = [];
  const f = client(p, { list: async (...args) => { calls.push(args); return args[1] === 2 ? wait.promise : p.page; } });
  await f.c.start(); const read = f.c.reload(2, { industry: "sample-industry-2", theme: "overseas-market" });
  await f.c.reload(3); assert.equal(f.c.getSnapshot().pending, "list"); assert.equal(f.c.getSnapshot().batches, null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2); assert.equal(calls[1][1], 2); assert.deepEqual(calls[1][2], { industry: "sample-industry-2", theme: "overseas-market" });
  wait.resolve({ items: [], total: 20, page: 2, pageSize: 20 }); await read; assert.equal(f.c.getSnapshot().batches.page, 2);
});
test("server query evidence stays text and renders source positions without HTML execution", async () => {
  const p = await producer(); p.search.items[0].excerpt = "<script>alert(1)</script>";
  const f = client(p); await f.c.start(); f.c.changeQuery("售后响应"); await f.c.query();
  const output = html(f); assert.match(output, /文本位置/); assert.match(output, /&lt;script&gt;/); assert.ok(!output.includes("<script>alert(1)</script>"));
});
test("actual title-only revision responses keep historical source and current search consistent", async () => {
  const f = fixture(), raw = { enterpriseId: "enterprise-A" }, q = { ...raw, query: "售后响应" };
  const old = wire(await f.service.import(f.request, importInput()));
  f.reviseTitle(old.rows[0].documentId, "v2 new title"); f.searchable(old.rows[0].documentId);
  const stale = validateSearch(wire(await f.service.query(f.request, q)));
  assert.equal(stale.result, "REFUSED"); assert.equal(stale.items.length, 0);
  const oldSource = await validateSource(wire(await f.service.source(f.request, old.rows[0].id, raw)), old.rows[0]);
  assert.equal(oldSource.revision, 1); assert.equal(oldSource.title, importInput().title);
  const currentBatch = validateBatch(wire(await f.service.import(f.request, { ...importInput(), idempotencyKey: "v2-reference" })));
  const current = validateSearch(wire(await f.service.query(f.request, q))), match = current.items[0];
  assert.equal(match.revision, 2); assert.equal(match.title, "v2 new title");
  const source = await validateSource(wire(await f.service.source(f.request, match.rowId, raw)), currentBatch.rows[0]);
  assert.equal(source.revision, match.revision); assert.equal(source.title, match.title);
});
