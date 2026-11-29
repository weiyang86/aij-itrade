import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true, compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { EnterpriseKnowledgePanel, EnterpriseKnowledgeView } = require("./panel.tsx");
const { createEnterpriseKnowledgeController } = require("./state.ts");
const { createEnterpriseKnowledgeApi } = require("./api.ts");
const { validateSource, validateQuestion, validateSearch } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const docId = "cknowledge00000000000001", questionId = "cquestion000000000000001";
const version = "2026-11-29T00:00:00.000Z";
const content = "售后响应时限为两个工作日。售后工单需要记录资料编号。";
const document = () => ({ id: docId, workspaceId: "workspace-A", documentCode: "synthetic-support", title: "合成售后资料", content, status: "active", createdAt: version, updatedAt: version });
const evidence = () => ({ documentId: docId, documentCode: "synthetic-support", title: "合成售后资料", excerpt: content, evidenceCoverage: 1, updatedAt: version,
  locations: [{ start: 0, end: content.length, text: content }] });
const search = () => ({ result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1, citations: [evidence()] });
const source = () => ({ ...evidence(), content, checksum: createHash("sha256").update(content).digest("hex"), sourceState: "CURRENT" });
const question = (status = "queued") => ({ id: questionId, status, answer: status === "answered" ? "合成答案，按资料为两个工作日。" : null,
  citations: status === "refused" ? [] : [evidence()], refusalCode: status === "refused" ? "INSUFFICIENT_EVIDENCE" : null,
  failureCode: null, idempotentReplay: false, createdAt: version, updatedAt: version });
const page = (items, n = 1) => ({ items, total: items.length, page: n, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  const api = { list: async () => page([document()]), create: async () => document(), importFile: async () => document(), read: async () => document(), update: async () => document(),
    query: async () => search(), source: async () => source(), submitQuestion: async () => question(), listQuestions: async () => page([]), readQuestion: async () => question("answered"),
    citation: async () => ({ ...source(), questionId }), ...overrides };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A",
    permissions: { view: true, operate: true, manage: true, query: true }, ...patch };
  const c = createEnterpriseKnowledgeController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => "original-request-key-0001" });
  return { api, props, c };
}
const html = f => renderToStaticMarkup(React.createElement(EnterpriseKnowledgeView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("original pending/failed Run evidence is accepted without pretending an answer exists", () => {
  for (const status of ["queued", "running", "failed"]) {
    assert.equal(validateQuestion(question(status)).status, status);
    assert.throws(() => validateQuestion({ ...question(status), answer: "premature answer" }));
  }
  assert.throws(() => validateQuestion({ ...question("refused"), citations: [evidence()] }));
});

test("API adapter freezes enterprise/body/version/abort and uses original SDK fence", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createEnterpriseKnowledgeApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.create("enterprise A", { documentCode: "safe", title: "合成", content: "正文", workspaceId: "forged" }, signal);
  await api.update("enterprise A", "id /?", version, { title: "改名", workspaceId: "forged", expectedUpdatedAt: "forged" }, signal);
  await api.source("enterprise A", evidence(), "售后时限", signal); await api.list("enterprise A", 2, "inactive", signal);
  await api.submitQuestion("enterprise A", "售后时限", "same-key", signal);
  assert.deepEqual(JSON.parse(calls[0][1].body), { enterpriseId: "enterprise A", documentCode: "safe", title: "合成", content: "正文" });
  assert.deepEqual(JSON.parse(calls[1][1].body), { enterpriseId: "enterprise A", expectedUpdatedAt: version, title: "改名" });
  assert.match(calls[1][0], /id%20%2F%3F$/); assert.match(calls[2][0], /expectedUpdatedAt=2026-11-29/);
  assert.match(calls[3][0], /enterpriseId=enterprise\+A&page=2&pageSize=20&status=inactive$/);
  assert.deepEqual(JSON.parse(calls[4][1].body), { enterpriseId: "enterprise A", query: "售后时限", idempotencyKey: "same-key" });
  calls.forEach(([, init]) => { assert.equal(init.signal, signal); assert.equal(init.cache, "no-store"); assert.equal(init.workspaceId, undefined); });
});

test("SDK current denial invalidates once while old identity denial stays cancelled", async () => {
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createEnterpriseKnowledgeApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(api.list("enterprise-A", 1, "all"), e => e.status === 403); assert.equal(denied, 1);
  fence.activate(); const wait = deferred(), old = createEnterpriseKnowledgeApi(() => wait.promise, fence, () => denied++).list("enterprise-A", 1, "all");
  fence.invalidate(); fence.activate(); wait.reject({ status: 401 });
  await assert.rejects(old, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 1); assert.doesNotThrow(() => fence.begin());
});

test("question submit is closed by default; read-only UI and controller cannot write", async () => {
  let writes = 0;
  const f = fixture({ submitQuestion: async () => { writes++; return question(); }, create: async () => { writes++; return document(); } },
    { permissions: { view: true, operate: false, manage: true, query: true } });
  await f.c.start(); f.c.newDocument(); f.c.setQuestionQuery("售后时限"); await f.c.save(); await f.c.submitQuestion();
  assert.equal(writes, 0); assert.equal(f.c.getSnapshot().draft, null);
  assert.match(html(f), /问答暂未开放/); assert.match(html(f), /资料只读/);
  assert.match(renderToStaticMarkup(React.createElement(EnterpriseKnowledgePanel, { ...f.props, enterprise: null })), /请先选择已授权企业/);
});

test("409 preserves draft and original CAS; only explicit adoption uses freshly read version", async () => {
  const calls = []; let latest = version;
  const f = fixture({ read: async () => ({ ...document(), updatedAt: latest }), update: async (_enterprise, _id, expected, input) => {
    calls.push({ expected, input }); if (calls.length === 1) throw { status: 409 }; return { ...document(), updatedAt: latest, content: input.content };
  } });
  await f.c.start(); await f.c.openDocument(docId, true); f.c.changeDraft({ content: "未提交的人工合并正文" }); await f.c.save();
  assert.equal(f.c.getSnapshot().draft.content, "未提交的人工合并正文"); assert.equal(f.c.getSnapshot().draft.expectedUpdatedAt, version);
  assert.equal(f.c.getSnapshot().document, null); assert.match(f.c.getSnapshot().error, /未提交内容已保留/);
  latest = "2026-11-29T01:00:00.000Z"; await f.c.readLatest();
  assert.equal(f.c.getSnapshot().draft.expectedUpdatedAt, version); f.c.adoptLatestVersion(); await f.c.save();
  assert.equal(calls[1].expected, latest); assert.equal(calls[1].input.content, "未提交的人工合并正文");
});

test("real source checksum, current version and exact UTF16 slices are checked; malformed source refuses", async () => {
  const signal = new AbortController().signal;
  await validateSource(source(), { documentId: docId, updatedAt: version }, signal);
  for (const value of [{ ...source(), checksum: "0".repeat(64) }, { ...source(), updatedAt: "2026-11-28T00:00:00.000Z" },
    { ...source(), locations: [{ start: 1, end: 5, text: "伪造位置" }] }, { ...source(), documentId: questionId }, { ...source(), sourceState: "SNAPSHOT" }]) {
    await assert.rejects(validateSource(value, { documentId: docId, updatedAt: version }, signal));
  }
  assert.throws(() => validateQuestion({ ...question("answered"), citations: [{ ...evidence(), updatedAt: undefined }] }));
  assert.throws(() => validateSearch({ ...search(), citations: [evidence(), evidence()] }));
});

test("search renders server locations; inactive/deleted/changed source clears previous private evidence", async () => {
  for (const status of [404, 409]) {
    const f = fixture({ source: async () => { throw { status }; } });
    f.c.setQuery("售后响应时限"); await f.c.search();
    assert.match(html(f), /文本位置 0/); await f.c.source(f.c.getSnapshot().search.citations[0]);
    assert.equal(f.c.getSnapshot().source, null); assert.equal(f.c.getSnapshot().search, null);
    assert.match(f.c.getSnapshot().error, status === 404 ? /已不可用/ : /版本已变化/);
  }
});

test("401/403 purge draft, document, source, questions and history; no further operation is issued", async () => {
  for (const status of [401, 403]) {
    let reads = 0;
    const f = fixture({ query: async () => { throw { status }; }, list: async () => { reads++; return page([document()]); } });
    await f.c.start(); f.c.newDocument(); f.c.changeDraft({ content: "私有输入" }); f.c.setQuery("售后响应时限"); await f.c.search();
    const state = f.c.getSnapshot();
    for (const key of ["draft", "documents", "document", "source", "question", "history"]) assert.equal(state[key], null);
    assert.equal(state.denied, true); await f.c.loadDocuments(); assert.equal(reads, 1); assert.doesNotMatch(html(f), /私有输入/);
  }
});

test("identity disposal and privacy clear abort pending response, never resurrect old source or draft", async () => {
  for (const clear of ["dispose", "clearPrivate"]) {
    const wait = deferred(); let signal;
    const f = fixture({ list: async (_enterprise, _page, _status, s) => { signal = s; return wait.promise; } });
    const pending = f.c.start(); f.c[clear](); assert.equal(signal.aborted, true); wait.resolve(page([document()])); await pending;
    assert.equal(f.c.getSnapshot().documents, null); assert.equal(f.c.getSnapshot().draft, null);
  }
});

test("empty/loading/failure states stay honest and retryable; native picker can resume cleared UI", async () => {
  const wait = deferred(), f = fixture({ list: () => wait.promise });
  const pending = f.c.start(); assert.match(html(f), /正在核验并读取资料/); wait.resolve(page([])); await pending;
  assert.match(html(f), /还没有本人资料/);
  f.api.list = async () => { throw { status: 503 }; }; await f.c.loadDocuments(); assert.match(html(f), /资料服务暂时不可用/);
  let imports = 0; f.api.importFile = async () => { imports++; return document(); };
  f.c.clearPrivate(); await f.c.importFile(new File(["synthetic"], "sample.md", { type: "text/markdown" }), true);
  assert.equal(imports, 1); assert.equal(f.c.getSnapshot().suspended, false); assert.match(f.c.getSnapshot().notice, /已导入/);
});

test("uncertain question submit preserves original key; manual refresh reads same question; expired history clears answer", async () => {
  const calls = []; let count = 0;
  const f = fixture({ submitQuestion: async (_enterprise, query, key) => { calls.push({ query, key }); if (++count === 1) throw { status: 503 }; return question(); } }, { questionsEnabled: true });
  f.c.setQuestionQuery("售后响应时限"); await f.c.submitQuestion(); f.c.setQuestionQuery("不得替换原问题"); await f.c.submitQuestion();
  assert.deepEqual(calls[0], calls[1]); assert.equal(calls[0].query, "售后响应时限");
  await f.c.openQuestion(questionId); assert.match(html(f), /合成答案/);
  f.api.readQuestion = async () => { throw { status: 410 }; }; await f.c.openQuestion(questionId);
  assert.equal(f.c.getSnapshot().question, null); assert.match(f.c.getSnapshot().error, /七天/);
});
