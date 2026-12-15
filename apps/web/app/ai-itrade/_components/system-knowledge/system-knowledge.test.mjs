import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createSystemKnowledgeApi } = require("./api.ts");
const { createSystemKnowledgeController } = require("./state.ts");
const { SystemKnowledgeView, SystemKnowledgePanel } = require("./panel.tsx");
const { validateAnswer, generalNotice } = require("./model.ts");
const { savedThreads, emptyProjects, moveRuns, savedProject } = require("./history.ts");
const empty = () => ({ systemStatus: "no_records", answer: "在本次有权检索的范围内，没有找到你的匹配保存或操作记录。", citations: [], coverage: [{ domain: "trade-documents", status: "searched" }] });
const pending = () => ({ ...empty(), general: { status: "queued", label: "一般知识，非本系统记录", runId: "run-a" } });
const read = (runId = "run-a") => ({ systemStatus: "not_rechecked", answer: "本次未重新查询系统记录。", citations: [], coverage: [],
  general: { runId, status: "succeeded", label: "一般知识，非本系统记录", text: "FOB 是一般贸易术语。" } });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  const calls = [], api = { query: async (...args) => { calls.push(args); return empty(); }, read: async () => read(), deliver: (v, sink) => sink(v), ...overrides };
  const props = { api, enterprise: { id: "enterprise-a", name: "合成企业 A", synthetic: true }, sessionKey: "session-a",
    permissions: { view: true, query: true, operate: true, aiExecute: true, aiRead: true }, ...patch };
  let keys = 0;
  const c = createSystemKnowledgeController({ api, enterpriseId: props.enterprise.id, permissions: props.permissions, requestKey: () => `original-request-${++keys}` });
  return { api, calls, props, c };
}
const html = f => renderToStaticMarkup(React.createElement(SystemKnowledgeView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("saved turns group under their original conversation and restore through authorized reads only", async () => {
  const head = { id: "first-run", parentId: null, question: "首个问题", createdAt: "2026-12-11T10:00:00Z" };
  const child = { id: "next-run", parentId: head.id, question: "第二个问题", createdAt: "2026-12-11T10:05:00Z" };
  const foreign = { ...head, id: "../invalid" };
  const groups = savedThreads([child, foreign, head]);
  assert.deepEqual(groups, [{ id: "saved:first-run", title: head.question, runs: [head, child] }]);
  const preferences = { ...emptyProjects(), projects: [{ id: "project-a", name: "业务项目" }] };
  const assigned = moveRuns(preferences, [head.id, child.id], "project-a");
  assert.equal(savedProject(assigned, groups[0].runs), "project-a");
  assert.doesNotMatch(JSON.stringify(assigned), /首个问题|第二个问题/);
  assert.equal(savedProject(moveRuns(assigned, [head.id, child.id], ""), groups[0].runs), "");
  const reads = [], f = fixture({ read: async (enterprise, id) => { reads.push([enterprise, id]); return read(id); } });
  await f.c.restore(groups[0].runs);
  assert.deepEqual(reads, [["enterprise-a", child.id], ["enterprise-a", head.id]]);
  assert.deepEqual(f.calls, []);
  const previous = f.c.getSnapshot();
  assert.equal(previous.history[0].query, head.question);
  assert.equal(previous.binding.query, child.question);
  f.c.switchConversation();
  assert.equal(f.c.getSnapshot().binding, null);
  assert.equal(f.c.switchConversation(previous), true);
  assert.equal(f.c.getSnapshot().binding.runId, child.id);
});

test("a deterministic lead lookup is omitted from later model conversation context", async () => {
  const calls = [], f = fixture({ query: async (...args) => {
    calls.push(args);
    return calls.length === 1 ? { lookup: "lead-contact", systemStatus: "no_records", answer: "未找到联系人的记录。", citations: [],
      coverage: [{ domain: "leads", status: "searched" }] } : empty();
  } });
  f.c.setQuery("线索里有没有陈海？"); await f.c.submit();
  assert.match(html(f), /活动线索查询/);
  f.c.setQuery("介绍贸易文档"); await f.c.submit();
  assert.deepEqual(calls[1][4], { history: [] });
});

test("factory uses the original SDK and fences final UI delivery with exact POST/GET selectors", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createSystemKnowledgeApi(async (...args) => { calls.push(args); return empty(); }, fence);
  const signal = new AbortController().signal, result = await api.query("enterprise-a", "原问题", "same-request-key", signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/system-knowledge/queries");
  assert.deepEqual(JSON.parse(calls[0][1].body), { enterpriseId: "enterprise-a", query: "原问题", requestKey: "same-request-key" });
  assert.equal(calls[0][1].signal, signal); assert.equal(calls[0][1].cache, "no-store");
  let deliveries = 0; api.deliver(result, () => deliveries++); assert.equal(deliveries, 1);
  assert.throws(() => api.deliver(result, () => deliveries++));
  const stale = await api.read("enterprise-a", "run-a", signal); fence.invalidate();
  assert.throws(() => api.deliver(stale, () => deliveries++));
  assert.match(calls[1][0], /\/runs\/run-a\?enterpriseId=enterprise-a$/);
  assert.equal(calls[1][1].method, undefined);
});

test("late denial cannot invalidate a new session", async () => {
  const old = deferred(), fence = new SideEffectFence(); fence.activate(); let denials = 0;
  const api = createSystemKnowledgeApi(async () => old.promise, fence, () => denials++);
  const call = api.query("enterprise-a", "question", "original-key");
  fence.invalidate(); fence.activate(); old.reject({ status: 403 });
  await assert.rejects(call, error => error.name === "AbortError");
  assert.equal(denials, 0); assert.doesNotThrow(() => fence.begin());
});

test("pagehide clears private data, cancels late answers, and retains the original unknown key for same-session retry", async () => {
  const old = deferred(), calls = [];
  const f = fixture({ query: async (...args) => { calls.push(args); return calls.length === 1 ? old.promise : empty(); } });
  f.c.setQuery("刚才我保存的贸易文档是什么"); const call = f.c.submit();
  const key = f.c.getSnapshot().binding.key; f.c.clearPrivate(); old.resolve(pending()); await call;
  assert.equal(f.c.getSnapshot().answer, null); assert.equal(f.c.getSnapshot().query, ""); assert.equal(f.c.getSnapshot().binding.query, "");
  assert.equal(f.c.getSnapshot().binding.key, key); assert.equal(f.c.getSnapshot().suspended, true);
  f.c.resume(); f.c.setQuery("刚才我保存的贸易文档是什么"); await f.c.submit();
  assert.equal(calls[1][2], calls[0][2]); assert.equal(calls[1][0], "enterprise-a");
});

test("transport uncertainty keeps immutable question/key and never creates a second key automatically", async () => {
  const calls = [], f = fixture({ query: async (...args) => { calls.push(args); throw new Error("network lost"); } });
  f.c.setQuery("FOB 是什么"); await f.c.submit(); const binding = f.c.getSnapshot().binding;
  f.c.setQuery("CIF 是什么"); f.c.newQuestion();
  assert.deepEqual(f.c.getSnapshot().binding, binding); await f.c.submit();
  assert.equal(calls[0][1], calls[1][1]); assert.equal(calls[0][2], calls[1][2]);
  assert.match(f.c.getSnapshot().error, /不能判断是否有记录/); assert.equal(f.c.getSnapshot().answer, null);
});

test("a known Run is only read; same-Run general result preserves original system fact and coverage", async () => {
  let posts = 0, gets = 0;
  const f = fixture({ query: async () => { posts++; return pending(); }, read: async () => { gets++; return read(); } });
  f.c.setQuery("FOB 是什么"); await f.c.submit(); f.c.newQuestion();
  assert.equal(f.c.getSnapshot().binding.runId, "run-a");
  await f.c.submit(); assert.equal(posts, 1); assert.equal(gets, 1);
  const value = f.c.getSnapshot().answer;
  assert.equal(value.systemStatus, "no_records"); assert.equal(value.coverage.length, 1); assert.equal(value.general.runId, "run-a");
  assert.equal(value.general.label, "一般知识，非本系统记录"); assert.equal(value.citations.length, 0);
  f.c.newQuestion(); assert.equal(f.c.getSnapshot().binding, null); assert.equal(f.c.getSnapshot().history.length, 1);
});

test("different Run response and stale enterprise response cannot replace the current binding", async () => {
  const f = fixture({ query: async () => pending(), read: async () => read("foreign-run") });
  f.c.setQuery("FOB 是什么"); await f.c.submit(); await f.c.read();
  assert.equal(f.c.getSnapshot().binding.runId, "run-a"); assert.equal(f.c.getSnapshot().answer.general.status, "queued");
  assert.match(f.c.getSnapshot().error, /本次回答暂未更新/);
  const old = deferred(), a = fixture({ query: async () => old.promise });
  a.c.setQuery("private A"); const call = a.c.submit(); a.c.dispose();
  const b = fixture({}, { enterprise: { id: "enterprise-b", name: "B" }, sessionKey: "session-b" });
  old.resolve(pending()); await call;
  assert.equal(a.c.getSnapshot().answer, null); assert.equal(b.c.getSnapshot().answer, null); assert.equal(b.c.getSnapshot().binding, null);
});

test("query-only client can search and cannot synchronize AI without aiRead", async () => {
  let gets = 0;
  const f = fixture({ query: async () => pending(), read: async () => { gets++; return read(); } },
    { permissions: { view: true, query: true, operate: false, aiExecute: false, aiRead: false } });
  f.c.setQuery("系统记录"); await f.c.submit(); await f.c.read(); assert.equal(gets, 0);
  assert.match(html(f), /AI 回答还需企业操作与 AI 执行权限/);
});

test("rendered synthetic fixtures show exact metadata/source/time and separate general answer with actionable limits", async () => {
  const value = { systemStatus: "records", answer: "找到真实保存记录。", citations: [{ id: "document-a", domain: "trade-documents", title: "合成合同.pdf",
    excerpt: "保存原文摘录：付款条件。", href: "/ai-itrade/trade-documents?enterpriseId=enterprise-a&recordId=document-a", source: "贸易文档保存原文",
    uploadedAt: "2026-12-03T01:00:00.000Z", savedAt: "2026-12-05T01:00:00.000Z", operatedAt: "2026-12-05T01:00:00.000Z", revision: 2, synthetic: true,
    file: { originalName: "合成合同.pdf", mimeType: "application/pdf", size: 456, status: "active" } }], coverage: [{ domain: "trade-documents", status: "searched" }] };
  const f = fixture({ query: async () => value }); f.c.setQuery("刚才保存了什么"); await f.c.submit();
  const rendered = html(f);
  for (const text of ["合成合同.pdf", "上传时间", "资料保存时间", "北京时间", "贸易文档保存原文", "456 字节", "打开原业务入口"]) assert.ok(rendered.includes(text), text);
  const g = fixture({ query: async () => ({ ...empty(), general: { status: "unavailable", label: "一般知识，非本系统记录", code: "MODEL_REQUEST_LIMIT_REACHED" } }) });
  g.c.setQuery("FOB 是什么"); await g.c.submit(); assert.match(html(g), /累计调用次数已用尽/); assert.match(html(g), /一般知识，非本系统记录/);
  assert.match(generalNotice("MODEL_BUDGET_EXHAUSTED"), /预算额度不足/);
  assert.ok(!html(fixture()).includes("请使用原文关键词"));
  assert.match(renderToStaticMarkup(React.createElement(SystemKnowledgePanel, { ...f.props, enterprise: null })), /请选择有系统查询权限的企业/);
});

test("validator rejects fabricated card domains, arbitrary links, general citations and model Run changes", () => {
  assert.equal(validateAnswer(empty()).systemStatus, "no_records");
  assert.throws(() => validateAnswer({ ...empty(), systemStatus: "records" }));
  assert.throws(() => validateAnswer({ ...read(), general: { ...read().general, runId: "other" } }, "run-a"));
  assert.throws(() => validateAnswer({ ...pending(), citations: [{ id: "made-up", href: "https://evil.example" }] }));
  assert.throws(() => validateAnswer({ ...empty(), general: { label: "系统记录", status: "succeeded", text: "fake", runId: "run-a" } }));
});

const grounded = (status = "succeeded", runId = "chat-run-a") => ({
  systemStatus: "records", answer: status === "succeeded" ? "付款条件为装船前结清，收到付款后十五天交付。" : "正在整理回答。",
  citations: [{ id: "private-a", domain: "knowledge", citationId: "knowledge:private-a", title: "付款与交付约定", excerpt: "原文：装船前结清。十五天交付。",
    href: "/ai-itrade/enterprise-knowledge?enterpriseId=enterprise-a&recordId=private-a", source: "本人知识资料", synthetic: true }],
  coverage: [{ domain: "knowledge", status: "searched" }],
  chat: { status, runId, basis: "sources", ...(status === "succeeded" ? { citationIds: ["knowledge:private-a"] } : {}) },
});

test("continuous chat sends an explicit follow-up with server Run selection and bounded history, without a new-question step", async () => {
  const f = fixture({ query: async (...args) => { f.calls.push(args); return grounded("succeeded", `chat-run-${f.calls.length}`); } });
  f.c.setQuery("合同付款条件是什么"); await f.c.submit();
  assert.equal(f.c.getSnapshot().query, ""); assert.equal(f.c.getSnapshot().binding.uncertain, false);
  f.c.setQuery("它对交付有什么影响"); await f.c.submit();
  assert.equal(f.calls.length, 2); assert.notEqual(f.calls[0][2], f.calls[1][2]);
  const sent = f.calls[1][4];
  assert.deepEqual(sent.continuation, { runId: "chat-run-1", sources: [{ domain: "knowledge", id: "private-a" }] });
  assert.deepEqual(sent.history.map(h => h.role), ["user", "assistant"]);
  assert.match(sent.history[1].content, /装船前结清/); assert.equal(f.c.getSnapshot().history.length, 1);
  assert.match(html(f), /发送追问/); assert.match(html(f), /<details[^>]*><summary>核对 1 条引用/); assert.match(html(f), /本次引用/);
});

test("only actual request states advance the progress display and completed answers omit standalone filler", async () => {
  const pending = deferred();
  const f = fixture({ query: () => pending.promise, read: async () => ({ ...grounded(), answer: "当然可以！\n装船前结清。" }) });
  f.c.setQuery("付款条件"); const submission = f.c.submit();
  assert.match(html(f), /data-knowledge-phase="search"/);
  pending.resolve(grounded("queued")); await submission;
  assert.match(html(f), /data-knowledge-phase="queued"/);
  assert.match(html(f), /已核对 1 个检索范围，找到 1 份资料/);
  await f.c.read();
  assert.doesNotMatch(html(f), /data-knowledge-phase|当然可以/);
  assert.match(html(f), /装船前结清/);
  assert.match(f.c.getSnapshot().answer.answer, /当然可以/);
});

test("chat polling replaces the answer and sources using only GET; failed and unknown requests never auto-submit", async () => {
  let posts = 0, gets = 0;
  const f = fixture({ query: async () => { posts++; return grounded("queued"); }, read: async () => { gets++; return grounded(); } });
  f.c.setQuery("付款条件"); await f.c.submit(); await f.c.submit();
  assert.equal(posts, 1); assert.equal(gets, 1); assert.match(f.c.getSnapshot().answer.answer, /装船前结清/);
  assert.equal(f.c.getSnapshot().binding.uncertain, false); assert.equal(f.c.getSnapshot().answer.chat.status, "succeeded");
  const broken = fixture({ query: async (...args) => { broken.calls.push(args); throw new Error("network loss"); } });
  broken.c.setQuery("付款条件"); await broken.c.submit();
  const frozen = broken.c.getSnapshot().binding;
  broken.c.setQuery("其他问题"); broken.c.newQuestion(); await broken.c.submit();
  assert.equal(broken.calls.length, 2); assert.deepEqual(broken.calls[0].slice(0, 3), broken.calls[1].slice(0, 3));
  assert.deepEqual(broken.calls[0][4], broken.calls[1][4]); assert.equal(broken.c.getSnapshot().binding.key, frozen.key);
});

test("fence revalidation aborts an in-flight delivery while preserving same-session conversation and its immutable receipt", async () => {
  const next = deferred(); let calls = 0;
  const f = fixture({ query: async () => ++calls === 1 ? grounded() : next.promise });
  f.c.setQuery("付款条件"); await f.c.submit(); f.c.setQuery("它怎么交付"); const pendingCall = f.c.submit();
  next.reject({ name: "AbortError" }); await pendingCall;
  assert.equal(f.c.getSnapshot().history.length, 1); assert.match(f.c.getSnapshot().history[0].answer.answer, /装船前结清/);
  assert.equal(f.c.getSnapshot().binding.uncertain, true); assert.equal(f.c.getSnapshot().suspended, false);
  f.c.dispose(); assert.equal(f.c.getSnapshot().history.length, 0); assert.equal(f.c.getSnapshot().binding, null);
});

test("withdrawn source and changed permissions clear private conversation before late deliveries", async () => {
  const f = fixture({ query: async () => grounded("queued"), read: async () => { throw { status: 404 }; } });
  f.c.setQuery("付款条件"); await f.c.submit(); await f.c.read();
  assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().answer, null); assert.equal(f.c.getSnapshot().binding, null);
  const old = deferred(), a = fixture({ query: async () => old.promise });
  a.c.setQuery("secret A"); const call = a.c.submit(); a.c.dispose();
  const b = fixture({}, { permissions: { view: true, query: false, operate: false, aiExecute: false, aiRead: false }, sessionKey: "new-permission-key" });
  old.resolve(grounded()); await call; assert.equal(a.c.getSnapshot().answer, null); assert.equal(b.c.getSnapshot().history.length, 0);
});

test("chat validation rejects illegal citation IDs, conflicting labels and stale Run responses", () => {
  assert.equal(validateAnswer(grounded()).chat.status, "succeeded");
  assert.throws(() => validateAnswer({ ...grounded(), chat: { ...grounded().chat, citationIds: ["knowledge:foreign"] } }));
  assert.throws(() => validateAnswer({ ...grounded(), chat: { ...grounded().chat, basis: "general" } }));
  assert.throws(() => validateAnswer(grounded(), "different-run"));
  assert.throws(() => validateAnswer({ ...grounded(), general: { status: "queued", runId: "chat-run-a", label: "一般知识，非本系统记录" } }));
});

test("an explicit new conversation clears ephemeral context without a paid call, while unresolved requests remain bound", async () => {
  const f = fixture({ query: async (...args) => { f.calls.push(args); return grounded(); } });
  f.c.setQuery("付款条件"); await f.c.submit(); f.c.resetConversation();
  assert.equal(f.calls.length, 1); assert.equal(f.c.getSnapshot().answer, null); assert.equal(f.c.getSnapshot().history.length, 0);
  f.c.setQuery("另一个话题"); await f.c.submit(); assert.deepEqual(f.calls[1][4], { history: [] });
  const pendingQuestion = fixture({ query: async () => grounded("queued") }); pendingQuestion.c.setQuery("付款条件"); await pendingQuestion.c.submit();
  const binding = pendingQuestion.c.getSnapshot().binding; pendingQuestion.c.resetConversation(); assert.deepEqual(pendingQuestion.c.getSnapshot().binding, binding);
});
