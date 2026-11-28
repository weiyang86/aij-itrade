import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ transpileOnly: true, skipProject: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" } });
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) }; };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { InboxModel, parseInboxMessage, parseInboxPage } = require("./model.ts");
const { ClientInbox, ClientInboxView } = require("./client-inbox.tsx");
const id = "a6540980-87db-4d02-89a7-d16d5ac37755", id2 = "b6540980-87db-4d02-89a7-d16d5ac37755";
const summary = changes => ({ id, title: "任务状态已更新", createdAt: "2026-11-28T00:00:00.000Z", readAt: null, ...changes });
const message = changes => ({ ...summary(), body: "你的任务状态已更新，请返回任务页面查看。", ...changes });
const page = (items = [summary()], changes = {}) => ({ items, total: items.length, page: 1, pageSize: 20, ...changes });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settle = () => new Promise(resolve => setImmediate(resolve));
function elements(node, type, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) { node.forEach(child => elements(child, type, found)); return found; }
  if (node.type === type) found.push(node);
  elements(node.props?.children, type, found); return found;
}
function label(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(label).join("");
  return label(node.props?.children);
}
function harness(api, readOnly = false, expired) {
  const model = new InboxModel(api, readOnly, expired);
  const props = () => ({ model, id: "inbox-test", state: model.getSnapshot() });
  const tree = () => ClientInboxView(props());
  return { model, tree, html: () => renderToStaticMarkup(React.createElement(ClientInboxView, props())),
    button: text => elements(tree(), "button").find(b => label(b) === text) };
}

test("actual React SSR starts loading with disabled controls and no fabricated notifications", () => {
  const html = renderToStaticMarkup(React.createElement(ClientInbox, { api: async () => invalid(), identityKey: "memberA:projectA:session1" }));
  assert.match(html, /站内消息/); assert.match(html, /正在加载消息/); assert.match(html, /disabled=""/);
  assert.doesNotMatch(html, /任务状态已更新|暂无站内消息/);
});
function invalid() { throw Error("must not request during SSR"); }
test("React load → open → mark read → refresh uses original api paths, explicit PATCH, and displays read timestamp", async () => {
  const calls = [], at = "2026-11-28T02:00:00.000Z";
  let readAt = null;
  const h = harness(async (path, options) => {
    calls.push({ path, options });
    if (options.method === "PATCH") { readAt = at; return { id, readAt }; }
    return path.includes("?") ? page([summary({ readAt })]) : message({ readAt });
  });
  h.model.activate(); await settle(); assert.match(h.html(), /共 1 条/); assert.match(h.html(), /未读/);
  const row = elements(h.tree(), "button").find(b => label(b).includes("任务状态已更新")); row.props.onClick(); await settle();
  assert.match(h.html(), /这条消息尚未标为已读/); h.button("标为已读").props.onClick(); await settle();
  assert.equal(h.model.getSnapshot().selected.readAt, at); assert.match(h.html(), /已读时间/); assert.equal(h.button("已读").props.disabled, true);
  assert.equal(calls.filter(c => c.options.method === "PATCH").length, 1);
  const patch = calls.find(c => c.options.method === "PATCH"); assert.equal(patch.path, `/client/notifications/in-app/${id}/read`);
  assert.equal(patch.options.body, "{}"); assert.ok(patch.options.signal instanceof AbortSignal); assert.equal(patch.options.cache, "no-store");
  h.button("刷新").props.onClick(); await settle(); assert.equal(h.model.getSnapshot().selected, null);
  h.model.dispose();
});
test("React filters reset page, pagination requests real pages, empty state and retry have real handlers", async () => {
  const calls = []; let fail = false;
  const h = harness(async path => {
    calls.push(path); if (fail) throw Error("transport"); const q = new URL(path, "http://local.test").searchParams;
    return page(q.get("filter") === "unread" ? [] : [summary()], { total: q.get("filter") === "unread" ? 0 : 41, page: Number(q.get("page")) });
  });
  h.model.activate(); await settle(); h.button("下一页").props.onClick(); await settle();
  assert.match(calls.at(-1), /page=2/); assert.match(h.html(), /第 2 页/);
  elements(h.tree(), "select")[0].props.onChange({ currentTarget: { value: "unread" } }); await settle();
  assert.match(calls.at(-1), /page=1.*filter=unread/); assert.match(h.html(), /暂无未读消息/);
  fail = true; h.button("刷新").props.onClick(); await settle(); assert.match(h.html(), /role="alert"/);
  fail = false; h.button("重试").props.onClick(); await settle(); assert.equal(h.model.getSnapshot().error, ""); h.model.dispose();
});
test("unread/read filter has no successful fixture rows on empty response", async () => {
  const h = harness(async () => page([])); h.model.activate(); await settle();
  assert.match(h.html(), /暂无站内消息/); assert.doesNotMatch(h.html(), /任务状态已更新/);
  await h.model.load("read", 1); assert.match(h.html(), /暂无已读消息/); h.model.dispose();
});
test("readonly hides mark action but preserves opening and refresh", async () => {
  const calls = []; const h = harness(async (path, options) => { calls.push(options.method); return path.includes("?") ? page() : message(); }, true);
  h.model.activate(); await settle(); await h.model.open(id); await h.model.markRead();
  assert.match(h.html(), /当前为只读/); assert.match(h.html(), /你的任务状态已更新/); assert.equal(h.button("标为已读"), undefined);
  assert.ok(!calls.includes("PATCH")); h.model.dispose();
});
test("text content is escaped by actual React and never creates HTML or notification links", async () => {
  const body = '<img src=x onerror=alert(1)> https://evil.test javascript:alert(1)';
  const h = harness(async path => path.includes("?") ? page() : message({ body })); h.model.activate(); await settle(); await h.model.open(id);
  const html = h.html(); assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img|<a |dangerouslySetInnerHTML/); h.model.dispose();
});
test("identity key remounts entire model; old success and 401 after dispose cannot alter new identity or expire it", async () => {
  const first = deferred(), oldCalls = []; let expired = 0;
  const old = harness((path, options) => { oldCalls.push({ path, options }); return first.promise; }, false, () => expired++);
  old.model.activate(); const oldKey = ClientInbox({ identityKey: "memberA:session1", api: async () => page() }).key;
  old.model.dispose(); const fresh = harness(async () => page([]), false, () => expired++); fresh.model.activate(); await settle();
  assert.notEqual(oldKey, ClientInbox({ identityKey: "memberB:session2", api: async () => page() }).key);
  first.reject({ status: 401 }); await settle(); assert.equal(expired, 0); assert.equal(fresh.model.getSnapshot().items.length, 0);
  assert.equal(old.model.getSnapshot().items.length, 0); assert.equal(oldCalls[0].options.signal.aborted, true); fresh.model.dispose();
});
test("stale list result is discarded even when api ignores cancellation", async () => {
  const first = deferred(), second = deferred(); let n = 0;
  const h = harness(() => ++n === 1 ? first.promise : second.promise); h.model.activate(); const next = h.model.load("unread", 1);
  second.resolve(page([])); await next; first.resolve(page()); await settle();
  assert.equal(h.model.getSnapshot().filter, "unread"); assert.equal(h.model.getSnapshot().items.length, 0); h.model.dispose();
});
test("disposed identity drops successful read receipt and never starts a stale refresh", async () => {
  const patch = deferred(), calls = [];
  const old = harness((path, options) => { calls.push(path); return options.method === "PATCH" ? patch.promise : Promise.resolve(path.includes("?") ? page() : message()); });
  old.model.activate(); await settle(); await old.model.open(id); const reading = old.model.markRead(); old.model.dispose();
  const fresh = harness(async () => page([])); fresh.model.activate(); await settle();
  patch.resolve({ id, readAt: "2026-11-28T02:00:00.000Z" }); await reading;
  assert.equal(calls.length, 3); assert.equal(old.model.getSnapshot().selected, null); assert.equal(fresh.model.getSnapshot().items.length, 0); fresh.model.dispose();
});
test("timed-out request reported as 401 by a faulty adapter still cannot expire the session", async t => {
  const timeout = new AbortController(), job = deferred(); let expired = 0;
  t.mock.method(AbortSignal, "timeout", () => timeout.signal);
  const h = harness(() => job.promise, false, () => expired++); h.model.activate(); timeout.abort(); job.reject({ status: 401 }); await settle();
  assert.equal(expired, 0); assert.match(h.html(), /暂时无法加载/); assert.doesNotMatch(h.html(), /登录已失效/); h.model.dispose();
});
test("newer opened detail wins and refresh discards pending body", async () => {
  const a = deferred(), b = deferred();
  const h = harness(path => path.includes("?") ? Promise.resolve(page([summary(), summary({ id: id2 })])) : path.endsWith(id2) ? b.promise : a.promise);
  h.model.activate(); await settle(); const oldOpen = h.model.open(id), newOpen = h.model.open(id2);
  b.resolve(message({ id: id2 })); await newOpen; a.resolve(message()); await oldOpen;
  assert.equal(h.model.getSnapshot().selected.id, id2); h.model.dispose();
});
test("duplicate markRead synchronously locks and failure keeps unread state without optimistic success", async () => {
  const patch = deferred(); let writes = 0;
  const h = harness((path, options) => options.method === "PATCH" ? (writes++, patch.promise) : Promise.resolve(path.includes("?") ? page() : message()));
  h.model.activate(); await settle(); await h.model.open(id);
  const first = h.model.markRead(); await h.model.markRead(); assert.equal(writes, 1); assert.equal(h.button("标为已读").props.disabled, true);
  patch.reject(Error("audit failed")); await first; assert.equal(h.model.getSnapshot().selected.readAt, null); assert.match(h.html(), /暂时无法加载/); h.model.dispose();
});
test("abort error never fabricates 401/session expiry; actual current 401 clears content once", async () => {
  let expired = 0, failure = new DOMException("aborted", "AbortError");
  const h = harness(async path => { if (path.includes("?")) return page(); throw failure; }, false, () => expired++);
  h.model.activate(); await settle(); await h.model.open(id);
  assert.equal(expired, 0); assert.match(h.html(), /暂时无法加载/);
  failure = { status: 401 }; await h.model.open(id); assert.equal(expired, 1); assert.equal(h.model.getSnapshot().items.length, 0); assert.match(h.html(), /登录已失效/); h.model.dispose();
});
for (const status of [403, 404]) test(`current ${status} clears detail/list and never returns stale body`, async () => {
  let deny = false; const h = harness(async path => { if (deny) throw { status }; return path.includes("?") ? page() : message(); });
  h.model.activate(); await settle(); await h.model.open(id); deny = true; await h.model.markRead();
  assert.equal(h.model.getSnapshot().selected, null); assert.equal(h.model.getSnapshot().items.length, 0); assert.match(h.html(), /消息不可用/); h.model.dispose();
});
test("response validation rejects wrong page/ids/malformed readAt/unknown fields and unsafe pagination", () => {
  for (const v of [page([], { page: 2 }), page([], { total: -1 }), page([summary(), summary()]), page([summary({ id: "../other" })]),
    page([summary({ readAt: "not-a-date" })]), { ...page(), projectId: "other" }]) assert.throws(() => parseInboxPage(v, 1, 20));
  for (const v of [message({ body: "" }), message({ readAt: undefined }), { ...message(), href: "javascript:alert(1)" }]) assert.throws(() => parseInboxMessage(v));
  assert.equal(parseInboxMessage(message()).body, message().body);
});
test("mismatched read receipt cannot mark selected message as read", async () => {
  const h = harness(async (path, options) => options.method === "PATCH" ? { id: id2, readAt: "2026-11-28T02:00:00Z" } : path.includes("?") ? page() : message());
  h.model.activate(); await settle(); await h.model.open(id); await h.model.markRead();
  assert.equal(h.model.getSnapshot().selected.readAt, null); assert.ok(h.model.getSnapshot().error); h.model.dispose();
});
