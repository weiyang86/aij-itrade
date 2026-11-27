import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createPersonalFilesStore, validateFile, MAX_FILE_BYTES, FILE_ACCEPT, sizeLabel } = require("./store.ts");
const { PersonalFilesPanel } = require("./index.ts");
const { PersonalFilesView } = require("./personal-files-panel.tsx");
const row = (id = "synthetic-file") => ({ id, originalName: `测试附件-${id}.txt`, mimeType: "text/plain", size: 4, status: "active", createdAt: "2026-11-28T00:00:00.000Z" });
const page = (items = [row()], number = 1, total = items.length, pageSize = 20) => ({ items, page: number, pageSize, total });
const file = () => new File(["test"], "待上传.txt", { type: "text/plain" });
const failure = status => Object.assign(new Error("DO-NOT-EXPOSE-SERVER-DETAIL"), { status });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, options = {}) {
  const calls = { list: [], upload: [], download: [], save: [], unauthorized: 0 };
  const api = {
    async list(query) { calls.list.push(query); return page([row()], query.page, 1, query.pageSize); },
    async upload(value) { calls.upload.push(value); return row("uploaded"); },
    async download(id) { calls.download.push(id); return new Blob(["test"], { type: "text/plain" }); },
    ...overrides,
  };
  const store = createPersonalFilesStore(api, { onUnauthorized: () => { calls.unauthorized++; }, saveBlob: (...args) => calls.save.push(args), ...options });
  return { api, calls, store, state: () => store.getSnapshot() };
}
const render = (store, snapshot = store.getSnapshot()) => renderToStaticMarkup(React.createElement(PersonalFilesView, { store, snapshot, currentUserLabel: "测试本人" }));

test("file validation matches actual API MIME list, rejects empty/over-limit/unknown MIME, accepts exactly 5 MiB", () => {
  assert.equal(FILE_ACCEPT, "image/jpeg,image/png,image/webp,application/pdf,text/plain");
  for (const type of FILE_ACCEPT.split(",")) assert.equal(validateFile({ name: "附件", type, size: MAX_FILE_BYTES }), null);
  for (const value of [{ name: " ", type: "text/plain", size: 1 }, { name: "empty.txt", type: "text/plain", size: 0 },
    { name: "large.pdf", type: "application/pdf", size: MAX_FILE_BYTES + 1 }, { name: "fake.exe", type: "application/octet-stream", size: 1 },
    { name: "unknown.txt", type: "", size: 1 }, { name: "negative.txt", type: "text/plain", size: -1 }]) assert.ok(validateFile(value));
  assert.equal(sizeLabel(MAX_FILE_BYTES), "5.0 MB");
});

test("loading begins empty; actual list projection strips storage URLs and renders own scope with native controls", async () => {
  const f = fixture({ list: async () => page([{ ...row(), url: "https://invalid.test/private", path: "DO-NOT-RENDER-PATH" }]) });
  assert.equal(f.state().phase, "loading");
  assert.equal(f.state().items.length, 0);
  assert.match(render(f.store), /正在读取个人附件/);
  await f.store.start();
  assert.equal(f.state().phase, "ready");
  assert.equal(f.state().items[0].url, undefined);
  const html = render(f.store);
  for (const text of ["测试本人", "个人附件", "企业贸易文档", "不会自动进入企业资料或知识库", "可下载", "4 B", "下载"]) assert.ok(html.includes(text), text);
  assert.ok(html.includes('type="file"'));
  assert.ok(html.includes('aria-label="个人附件分页"'));
  assert.ok(!html.includes("<a "));
  assert.ok(!html.includes("invalid.test") && !html.includes("DO-NOT-RENDER"));
});

test("empty success has no seeded file or download, and upload stays disabled before selecting a valid file", async () => {
  const f = fixture({ list: async () => page([]) }); await f.store.start();
  const html = render(f.store);
  assert.match(html, /还没有个人附件/);
  assert.ok(!html.includes("测试附件-"));
  await f.store.upload(); await f.store.download("forged");
  assert.equal(f.calls.upload.length, 0); assert.equal(f.calls.download.length, 0);
  f.store.select(new File([], "empty.txt", { type: "text/plain" }));
  assert.equal(f.state().selected, null); assert.match(f.state().error, /空文件/);
  f.store.select(file()); assert.equal(f.state().selected.name, "待上传.txt");
  f.store.select(null); assert.equal(f.state().selected, null);
});

test("upload awaits the actual response, prevents double submission and refreshes page one after success", async () => {
  const upload = deferred(); let uploads = 0;
  const f = fixture({ upload: () => { uploads++; return upload.promise; } }); await f.store.start();
  f.store.select(file()); const pending = f.store.upload();
  assert.equal(f.state().uploading, true); assert.equal(f.state().notice, "");
  await f.store.upload(); await f.store.load(2);
  assert.equal(uploads, 1); assert.equal(f.calls.list.length, 1);
  upload.resolve(row("uploaded")); await pending;
  assert.equal(f.state().uploading, false); assert.equal(f.state().selected, null);
  assert.equal(f.state().phase, "ready"); assert.match(f.state().notice, /上传成功/);
  assert.deepEqual(f.calls.list.at(-1), { page: 1, pageSize: 20 });
});

for (const status of [400, 413, 503]) test(`upload ${status} is honest, retains selection for retry and never invents a row`, async () => {
  const f = fixture({ upload: async () => { throw failure(status); } }); await f.store.start(); f.store.select(file()); await f.store.upload();
  assert.equal(f.state().items.length, 1); assert.equal(f.state().uploading, false); assert.ok(f.state().selected);
  assert.equal(f.state().notice, ""); assert.ok(f.state().error); assert.ok(!render(f.store).includes("DO-NOT-EXPOSE"));
});

test("list failure removes stale files, shows retry and can recover", async () => {
  const f = fixture(); await f.store.start(); f.api.list = async () => { throw failure(503); };
  await f.store.load(); assert.equal(f.state().phase, "error"); assert.deepEqual(f.state().items, []);
  const html = render(f.store); assert.match(html, /重新加载/); assert.ok(!html.includes(row().originalName));
  f.api.list = async () => page(); await f.store.load(); assert.equal(f.state().phase, "ready");
});

for (const status of [401, 403]) for (const action of ["list", "upload", "download"]) test(`${action} ${status} immediately clears private data, selection and other results`, async () => {
  const f = fixture(); await f.store.start(); f.store.select(file());
  f.api[action] = async () => { throw failure(status); };
  if (action === "list") await f.store.load(); else await f.store[action](row().id);
  assert.equal(f.state().phase, status === 401 ? "unauthorized" : "forbidden");
  assert.deepEqual(f.state().items, []); assert.equal(f.state().selected, null); assert.equal(f.state().downloading, null);
  assert.equal(f.calls.unauthorized, status === 401 ? 1 : 0);
  const html = render(f.store); assert.ok(!html.includes(row().originalName)); assert.ok(!html.includes('type="file"')); assert.match(html, /role="alert"/);
  const before = structuredClone(f.calls); await f.store.load(); await f.store.upload(); await f.store.download(row().id); f.store.select(file());
  assert.deepEqual(f.calls, before); assert.equal(f.state().selected, null);
});

test("a pending download cannot save its Blob after a concurrent list 401", async () => {
  const download = deferred(); const f = fixture({ download: () => download.promise }); await f.store.start();
  const pending = f.store.download(row().id); f.api.list = async () => { throw failure(401); }; await f.store.load();
  download.resolve(new Blob(["test"])); await pending;
  assert.equal(f.state().phase, "unauthorized"); assert.equal(f.calls.save.length, 0);
});

test("newer list results win and an older rejection cannot invalidate the new result", async () => {
  const first = deferred(), second = deferred(); let count = 0;
  const f = fixture({ list: () => ++count === 1 ? first.promise : second.promise });
  const start = f.store.start(); const next = f.store.load(2); second.resolve(page([row("newer")], 2, 21)); await next;
  first.reject(failure(401)); await start;
  assert.equal(f.state().page, 2); assert.equal(f.state().items[0].id, "newer"); assert.equal(f.calls.unauthorized, 0);
});

for (const action of ["list", "upload", "download"]) for (const reject of [false, true]) test(`stopping an identity rejects its late ${action} ${reject ? "401" : "success"}`, async () => {
  const late = deferred(); const f = fixture(); await f.store.start();
  f.api[action] = () => late.promise;
  if (action === "upload") f.store.select(file());
  const pending = action === "list" ? f.store.load() : f.store[action](row().id);
  f.store.stop();
  assert.equal(f.state().items.length, 0); assert.equal(f.state().selected, null);
  if (reject) late.reject(failure(401)); else late.resolve(action === "list" ? page([row("old-account")]) : action === "upload" ? row("old-account") : new Blob(["test"]));
  await pending;
  assert.equal(f.calls.save.length, 0); assert.equal(f.calls.unauthorized, 0); assert.equal(f.state().notice, ""); assert.equal(f.state().items.length, 0);
});

test("StrictMode stop/start lifecycle never resurrects a pre-cleanup request", async () => {
  const late = deferred(); let count = 0;
  const f = fixture({ list: () => ++count === 1 ? late.promise : Promise.resolve(page([row("second-mount")])) });
  const first = f.store.start(); f.store.stop(); await f.store.start(); late.resolve(page([row("first-mount")])); await first;
  assert.equal(f.state().items[0].id, "second-mount");
});

test("downloads only current active row via the Blob port, suppresses duplicates and handles missing/corrupt rows", async () => {
  const pending = deferred(); let downloads = 0;
  const f = fixture({ list: async () => page([row(), { ...row("missing"), status: "missing" }, { ...row("corrupt"), status: "corrupt" }]),
    download: () => { downloads++; return pending.promise; } });
  await f.store.start();
  for (const id of ["forged", "missing", "corrupt"]) await f.store.download(id);
  assert.equal(downloads, 0);
  const html = render(f.store); assert.match(html, /文件缺失/); assert.match(html, /校验失败/);
  const actual = f.store.download(row().id); await f.store.download(row().id); assert.equal(downloads, 1);
  pending.resolve(new Blob(["test"])); await actual;
  assert.equal(f.calls.save.length, 1); assert.ok(f.calls.save[0][0] instanceof Blob); assert.equal(f.calls.save[0][1], row().originalName);
  assert.match(f.state().notice, /交给浏览器/); assert.equal(f.state().downloading, null);
});

for (const value of ["https://untrusted.example/private", new Blob([]), new Blob(["wrong-size"])]) test(`invalid download port result ${typeof value} never creates a download`, async () => {
  const f = fixture({ download: async () => value }); await f.store.start(); await f.store.download(row().id);
  assert.equal(f.calls.save.length, 0); assert.ok(f.state().error); assert.equal(f.state().notice, "");
});

test("404 download exposes an actionable safe failure and clears busy state", async () => {
  const f = fixture({ download: async () => { throw failure(404); } }); await f.store.start(); await f.store.download(row().id);
  assert.match(f.state().error, /刷新列表/); assert.equal(f.state().downloading, null); assert.equal(f.calls.save.length, 0);
});

test("pagination passes exact page and size, rejects invalid requests and corrects a now-empty last page", async () => {
  const calls = []; const f = fixture({ list: async query => { calls.push(query); return page(query.page === 1 ? [row()] : [], query.page, 1, query.pageSize); } });
  await f.store.start(); await f.store.load(3); assert.equal(f.state().page, 1);
  assert.deepEqual(calls.slice(-2), [{ page: 3, pageSize: 20 }, { page: 1, pageSize: 20 }]);
  await f.store.load(1, 10); assert.equal(f.state().pageSize, 10);
  const before = calls.length;
  for (const query of [[0, 20], [10001, 20], [1, 7], [1.5, 20]]) await f.store.load(...query);
  assert.equal(calls.length, before);
});

test("malformed list/upload responses fail safely without a fake success", async () => {
  for (const response of [null, { ...page(), page: 2 }, page([{ ...row(), status: "unsafe-new-status" }]), page([{ ...row(), size: -1 }]), { ...page(), total: -1 }]) {
    const f = fixture({ list: async () => response }); await f.store.start();
    assert.equal(f.state().phase, "error"); assert.equal(f.state().items.length, 0);
  }
  const f = fixture({ upload: async () => ({ url: "https://not-a-file.example" }) }); await f.store.start(); f.store.select(file()); await f.store.upload();
  assert.equal(f.state().notice, ""); assert.ok(f.state().error);
});

test("loading, failed and denied rendering hides deliberately retained private rows", async () => {
  const f = fixture(); await f.store.start();
  for (const phase of ["loading", "error", "unauthorized", "forbidden"]) {
    const html = render(f.store, { ...f.state(), phase, error: "safe-error" });
    assert.ok(!html.includes(row().originalName), phase);
    assert.ok(!html.includes(`下载 ${row().originalName}`), phase);
  }
});

test("empty identity scope makes no API call and does not mount file controls", () => {
  const f = fixture();
  for (const change of [{ contextKey: "", currentUserLabel: "本人" }, { contextKey: "valid-scope", currentUserLabel: "" }]) {
    const html = renderToStaticMarkup(React.createElement(PersonalFilesPanel, { ...change, api: f.api }));
    assert.match(html, /确认当前登录身份/); assert.ok(!html.includes('type="file"'));
  }
  assert.equal(f.calls.list.length, 0);
});
