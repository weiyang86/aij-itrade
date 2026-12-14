import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { Drawer } = require("antd");
const { renderToStaticMarkup } = require("react-dom/server");
const { MarketingTasksView, MarketingTasksPanel } = require("./marketing-tasks-panel.tsx");
const { createMarketingTasksController } = require("./marketing-tasks-state.ts");
const { createMarketingTasksApi } = require("./marketing-tasks-api.ts");
const { saveMarketingTask } = require("./model.ts");
const { MarketingConversation } = require("../marketing-experience/conversation.tsx");
const { MarketingChannelWorkspace } = require("../marketing-experience/channel-workspace.tsx");

const draft = () => ({ enterpriseId: "enterprise-A", product: "合成工业设备", markets: ["东南亚"], countries: ["越南"], languages: ["英语", "越南语"], goal: "获取潜在客户询盘" });
const task = (id = "record-A", revision = 1, input = draft(), step = 2) => ({ id, revision, draft: structuredClone(input), step,
  enterpriseId: input.enterpriseId, ownerMemberId: "trusted-owner", synthetic: true,
  createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:01:00Z" });
const version = value => ({ revision: value.revision, draft: structuredClone(value.draft), step: value.step, actorMemberId: "trusted-actor", createdAt: value.updatedAt });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, options = {}) {
  const calls = [];
  const exports = [];
  const implementations = {
    list: async (_enterpriseId, page, pageSize) => ({ items: [], total: 0, page, pageSize }),
    detail: async (_enterpriseId, id) => task(id),
    create: async body => task("server-created", 1, body.draft, body.step),
    update: async (id, body) => task(id, body.expectedRevision + 1, body.draft, body.step),
    versions: async () => [version(task("server-created"))],
    exportSnapshot: async (_enterpriseId, id) => ({ format: "ai-itrade-marketing-task/v1", exportedAt: "2026-11-28T00:02:00Z", task: task(id) }),
    ...overrides,
  };
  const api = Object.fromEntries(Object.entries(implementations).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  const controller = createMarketingTasksController({ api, enterpriseId: "enterprise-A", canOperate: true, canExport: true, onExport: value => { exports.push(value); }, ...options });
  const enterprise = { id: "enterprise-A", name: "授权合成企业 A", canEdit: options.canOperate ?? true, canExport: options.canExport ?? true };
  return { api, controller, calls, exports, enterprise };
}
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  // Inspect supplied Drawer children without invoking AntD hooks outside React.
  if (typeof node.type === "function" && ![Drawer, MarketingConversation, MarketingChannelWorkspace].includes(node.type)) return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result);
  return result;
}
function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf(node.props?.children);
}
const props = (f, patch = {}) => ({ enterprise: f.enterprise, state: f.controller.getSnapshot(), controller: f.controller, exportAvailable: true, ...patch });
const view = (f, patch) => captureRender(MarketingTasksView, props(f, patch));
const button = (f, text, patch) => nodes(view(f, patch), node => node.type === "button" && textOf(node) === text)[0];
const html = f => renderToStaticMarkup(React.createElement(MarketingTasksView, props(f)));
const savedFixture = (revision = 2, overrides = {}, options = {}) => fixture({
  list: async (_enterpriseId, page, pageSize) => ({ items: [task("record-A", revision)], total: 1, page, pageSize }),
  detail: async (_enterpriseId, id) => task(id, revision),
  versions: async () => [version(task("record-A", revision))], ...overrides,
}, options);

test("B43 viewing steps and no-op saves make zero writes and preserve the backend saved step/revision", async () => {
  const f = savedFixture(14); await f.controller.start(); const before = f.calls.length, saved = structuredClone(f.controller.getSnapshot().task);
  for (const step of [3, 4, 1, 2, 3]) {
    f.controller.changeStep(step); assert.equal(f.controller.getSnapshot().dirty, false); await f.controller.save();
    assert.equal(f.controller.getSnapshot().step, step); assert.deepEqual(f.controller.getSnapshot().task, saved);
    assert.match(f.controller.getSnapshot().notice, /已保存，版本 14/);
  }
  assert.equal(f.calls.length, before, "no PATCH, create, history refresh or other API call");
  await f.controller.chooseTask("other-task"); assert.equal(f.controller.getSnapshot().pendingSelection, null);
  const fresh = fixture(); await fresh.controller.start(); fresh.controller.changeStep(2); assert.equal(fresh.controller.getSnapshot().dirty, false);
});

test("B43 genuine edits still protect task switching and CAS-save once; reverting content after browsing is a no-op", async () => {
  const f = savedFixture(14, { versions: async () => [version(task("record-A", 15)), version(task("record-A", 14))] });
  await f.controller.start(); f.controller.changeStep(3); f.controller.changeDraft({ ...draft(), product: "新业务内容" });
  assert.equal(f.controller.getSnapshot().dirty, true); await f.controller.chooseTask("other-task");
  assert.ok(f.controller.getSnapshot().pendingSelection); f.controller.cancelSelection();
  await f.controller.save(); const update = f.calls.find(call => call.name === "update");
  assert.equal(update.args[1].expectedRevision, 14); assert.equal(update.args[1].step, 3); assert.equal(update.args[1].draft.product, "新业务内容");
  assert.equal(f.controller.getSnapshot().task.revision, 15); assert.equal(f.controller.getSnapshot().dirty, false);
  f.controller.changeStep(4); f.controller.changeDraft({ ...f.controller.getSnapshot().draft, goal: "暂时修改" });
  f.controller.changeDraft(f.controller.getSnapshot().task.draft); assert.equal(f.controller.getSnapshot().dirty, false);
  const count = f.calls.length; await f.controller.save(); assert.equal(f.calls.length, count);
  assert.equal(f.controller.getSnapshot().task.step, 3); assert.equal(f.controller.getSnapshot().step, 4);
});

test("B43 restoring an identical historical draft with a different viewed step does not invent a version", async () => {
  const current = task("record-A", 14, draft(), 2), old = task("record-A", 12, draft(), 4);
  const f = savedFixture(14, { versions: async () => [version(current), version(old)] }); await f.controller.start();
  f.controller.selectVersion(12); f.controller.restoreVersion(); const count = f.calls.length;
  assert.equal(f.controller.getSnapshot().dirty, false); assert.equal(f.controller.getSnapshot().step, 4);
  await f.controller.save(); assert.equal(f.calls.length, count); assert.equal(f.controller.getSnapshot().task.step, 2);
});

test("B15 maps a late five-language default only onto an untouched new task", async () => {
  const f = fixture(); await f.controller.start();
  f.controller.setDefaultBusinessLanguage("en"); assert.deepEqual(f.controller.getSnapshot().draft.languages, ["英语"]);
  f.controller.setDefaultBusinessLanguage("vi"); assert.deepEqual(f.controller.getSnapshot().draft.languages, ["越南语"]);
  assert.equal(f.calls.some(call => ["create", "update"].includes(call.name)), false);
});
test("B15 preserves every saved language and order, including languages outside the preference whitelist", async () => {
  const saved = task("record-A", 1, { ...draft(), languages: ["阿拉伯语", "西班牙语", "英语"] });
  const f = fixture({ list: async (_e, page, pageSize) => ({ items: [saved], total: 1, page, pageSize }), detail: async () => saved, versions: async () => [version(saved)] }, { defaultBusinessLanguage: "vi" });
  await f.controller.start(); f.controller.setDefaultBusinessLanguage("zh");
  assert.deepEqual(f.controller.getSnapshot().draft.languages, saved.draft.languages);
  assert.deepEqual(saved.draft.languages, ["阿拉伯语", "西班牙语", "英语"]);
});
test("B15 never overwrites a manual draft; the new preference is used by the next explicitly confirmed new task", async () => {
  const f = fixture(); await f.controller.start();
  f.controller.changeDraft({ ...draft(), languages: ["泰语", "葡萄牙语"] });
  f.controller.setDefaultBusinessLanguage("vi"); assert.deepEqual(f.controller.getSnapshot().draft.languages, ["泰语", "葡萄牙语"]);
  await f.controller.chooseTask(null); assert.ok(f.controller.getSnapshot().pendingSelection);
  await f.controller.confirmSelection(); assert.deepEqual(f.controller.getSnapshot().draft.languages, ["越南语"]);
});

test("adapter delegates all operations to the existing SDK with encoded enterprise/id and exact write payloads", async () => {
  const calls = [];
  const api = createMarketingTasksApi(async (...args) => { calls.push(args); return "SDK-result"; });
  const signal = new AbortController().signal;
  const body = { enterpriseId: "enterprise-A", draft: draft(), step: 3 };
  await api.list("A&B", 2, 20, signal); await api.detail("A&B", "a/b", signal);
  await api.create(body, signal); await api.update("a/b", { ...body, expectedRevision: 7 }, signal);
  await api.versions("A&B", "a/b", signal); await api.exportSnapshot("A&B", "a/b", signal);
  assert.deepEqual(calls.map(call => call[0]), [
    "/client/plugins/ai-itrade/marketing-tasks?enterpriseId=A%26B&page=2&pageSize=20",
    "/client/plugins/ai-itrade/marketing-tasks/a%2Fb?enterpriseId=A%26B",
    "/client/plugins/ai-itrade/marketing-tasks", "/client/plugins/ai-itrade/marketing-tasks/a%2Fb",
    "/client/plugins/ai-itrade/marketing-tasks/a%2Fb/versions?enterpriseId=A%26B",
    "/client/plugins/ai-itrade/marketing-tasks/a%2Fb/export?enterpriseId=A%26B",
  ]);
  assert.deepEqual(JSON.parse(calls[2][1].body), body);
  assert.deepEqual(JSON.parse(calls[3][1].body), { ...body, expectedRevision: 7 });
  assert.equal(calls[2][1].method, "POST"); assert.equal(calls[3][1].method, "PATCH");
  assert.ok(calls.every(call => call[1].signal === signal && !Object.hasOwn(call[1], "credentials")));
});

test("fresh mount and a new post-login controller recover the first real server task and persisted step/versions", async () => {
  const latest = task("server-latest", 5, { ...draft(), product: "已保存的已存产品" }, 4);
  const overrides = {
    list: async (_id, page, pageSize) => ({ items: [latest], total: 1, page, pageSize }),
    detail: async () => latest, versions: async () => [version(latest)],
  };
  const f = fixture(overrides);
  await f.controller.start();
  assert.deepEqual(f.calls.map(call => call.name), ["list", "detail", "versions"]);
  assert.equal(f.controller.getSnapshot().task.id, "server-latest");
  assert.equal(f.controller.getSnapshot().step, 4); assert.equal(f.controller.getSnapshot().draft.product, "已保存的已存产品");
  assert.equal(f.controller.getSnapshot().dirty, false);
  f.controller.changeDraft({ ...draft(), product: "未保存的新输入" });
  f.controller.dispose();
  const relogin = fixture(overrides);
  await relogin.controller.start();
  assert.equal(relogin.controller.getSnapshot().draft.product, "已保存的已存产品");
  assert.equal(relogin.controller.getSnapshot().selectedRevision, 5);
  assert.ok(!html(relogin).includes("未保存的新输入"));
});

test("initialTaskId restores an explicit server task even when it is outside the current list page", async () => {
  const f = fixture({ detail: async (_enterpriseId, id) => task(id, 7), versions: async () => [version(task("outside-page", 7))] }, { initialTaskId: "outside-page" });
  await f.controller.start();
  assert.equal(f.controller.getSnapshot().task.id, "outside-page");
  assert.ok(html(f).includes("合成工业设备 · 版本 7"));
  assert.equal(f.calls[1].args[1], "outside-page");
});

test("rendered save handler waits for the real promise; no task/version/success before response, duplicate save is suppressed", async () => {
  const pending = deferred();
  const saved = task("real-response-id", 1, draft(), 3);
  const f = fixture({ create: () => pending.promise, versions: async () => [version(saved)] });
  await f.controller.start();
  f.controller.changeDraft(draft()); f.controller.changeStep(3);
  assert.equal(button(f, "保存任务").props.disabled, false);
  button(f, "保存任务").props.onClick();
  assert.equal(f.controller.getSnapshot().pending, "save");
  assert.equal(f.controller.getSnapshot().task, null); assert.deepEqual(f.controller.getSnapshot().versions, []);
  assert.equal(f.controller.getSnapshot().notice, null);
  assert.equal(button(f, "正在保存…").props.disabled, true);
  assert.equal(button(f, "新建任务").props.disabled, true);
  await f.controller.save();
  assert.equal(f.calls.filter(call => call.name === "create").length, 1);
  f.controller.changeDraft({ ...draft(), product: "cannot race pending save" });
  assert.equal(f.controller.getSnapshot().draft.product, draft().product);
  pending.resolve(saved); await tick();
  assert.equal(f.controller.getSnapshot().task.id, "real-response-id");
  assert.equal(f.controller.getSnapshot().selectedRevision, 1);
  assert.match(f.controller.getSnapshot().notice, /已保存，版本 1/);
  assert.equal(f.controller.getSnapshot().pending, null);
});

test("400/401/403/409/503 save failures retain exact input/step/revision and never create optimistic versions or expose raw errors", async () => {
  for (const status of [400, 401, 403, 409, 503]) {
    const f = savedFixture(2, { update: async () => { throw Object.assign(new Error("SECRET response body"), { status }); } });
    await f.controller.start();
    f.controller.changeDraft({ ...draft(), product: `未保存的输入-${status}` }); f.controller.changeStep(3);
    const before = structuredClone(f.controller.getSnapshot());
    await f.controller.save();
    const after = f.controller.getSnapshot();
    assert.deepEqual(after.draft, before.draft); assert.equal(after.step, 3); assert.equal(after.task.revision, 2);
    assert.deepEqual(after.versions, before.versions); assert.equal(after.dirty, true);
    assert.equal(after.notice, null); assert.ok(after.error); assert.ok(!html(f).includes("SECRET"));
    assert.equal(f.calls.filter(call => call.name === "versions").length, 1);
    if (status === 409) assert.match(after.error, /任务已被更新/);
    if (status === 401) assert.match(after.error, /重新登录/);
  }
});

test("revision updates send the loaded expectedRevision, and save survives a subsequent history read failure with honest status", async () => {
  let historyReads = 0;
  const f = savedFixture(4, { versions: async () => { if (++historyReads > 1) throw new Error("history unavailable"); return [version(task("record-A", 4))]; } });
  await f.controller.start();
  f.controller.changeDraft({ ...draft(), product: "修改后产品" });
  await f.controller.save();
  const call = f.calls.find(call => call.name === "update");
  assert.equal(call.args[0], "record-A"); assert.equal(call.args[1].expectedRevision, 4);
  assert.equal(f.controller.getSnapshot().task.revision, 5); assert.equal(f.controller.getSnapshot().dirty, false);
  assert.match(f.controller.getSnapshot().notice, /已保存，版本 5/);
  assert.match(f.controller.getSnapshot().error, /版本记录暂时无法加载/);
});

test("task switch asks before replacing unsaved inputs; cancel and detail failure preserve current editor", async () => {
  const f = savedFixture(2, { detail: async (_id, id) => { if (id === "other") throw Object.assign(new Error("private"), { status: 403 }); return task(id, 2); } });
  await f.controller.start();
  f.controller.changeDraft({ ...draft(), product: "必须保留" });
  await f.controller.chooseTask("other");
  assert.equal(f.calls.filter(call => call.name === "detail").length, 1);
  assert.ok(html(f).includes("确认替换未保存输入"));
  button(f, "保留当前输入").props.onClick();
  assert.equal(f.controller.getSnapshot().pendingSelection, null);
  await f.controller.chooseTask("other");
  button(f, "放弃未保存输入并继续").props.onClick(); await tick();
  assert.equal(f.controller.getSnapshot().task.id, "record-A");
  assert.equal(f.controller.getSnapshot().draft.product, "必须保留");
  assert.equal(f.controller.getSnapshot().dirty, true);
  assert.match(f.controller.getSnapshot().error, /无权/);
});

test("history selection is view-only; explicit restore only changes editor, next save creates a new revision", async () => {
  const old = task("record-A", 1, { ...draft(), product: "历史产品" }, 1);
  const current = task("record-A", 3);
  let reads = 0;
  const f = savedFixture(3, { versions: async () => ++reads === 1 ? [version(current), version(old)] : [version(task("record-A", 4, old.draft, 1)), version(current), version(old)] });
  await f.controller.start();
  const historyButton = nodes(view(f), node => node.type === "button" && textOf(node).includes("保存版本 1 · 步骤 1"))[0];
  historyButton.props.onClick();
  assert.equal(f.controller.getSnapshot().selectedRevision, 1);
  assert.equal(f.controller.getSnapshot().draft.product, draft().product);
  const count = f.calls.length;
  button(f, "将此版本恢复到编辑区").props.onClick();
  assert.equal(f.calls.length, count); assert.equal(f.controller.getSnapshot().task.revision, 3);
  assert.equal(f.controller.getSnapshot().draft.product, "历史产品"); assert.equal(f.controller.getSnapshot().step, 1);
  assert.equal(f.controller.getSnapshot().dirty, true);
  await f.controller.save();
  assert.equal(f.controller.getSnapshot().task.revision, 4);
  assert.equal(f.calls.find(call => call.name === "update").args[1].expectedRevision, 3);
});

test("read-only/no-operate controllers reject writes and UI does not grant rights; export is independent", async () => {
  const f = savedFixture(2, {}, { canOperate: false, canExport: true });
  await f.controller.start();
  f.controller.changeDraft({ ...draft(), product: "forbidden" });
  await f.controller.save(); await f.controller.chooseTask(null); f.controller.restoreVersion();
  assert.equal(f.controller.getSnapshot().draft.product, draft().product);
  assert.equal(f.calls.some(call => ["create", "update"].includes(call.name)), false);
  assert.equal(button(f, "保存任务").props.disabled, true);
  assert.equal(button(f, "新建任务").props.disabled, true);
  assert.equal(button(f, "将此版本恢复到编辑区").props.disabled, true);
  await f.controller.exportSnapshot(); assert.equal(f.exports.length, 1);
  const base = { enterprises: [{ id: "enterprise-A", name: "A", canEdit: true }], status: "ready", draft: draft(), step: 1,
    selectedVersionId: null, onDraftChange() {}, persistence: { saving: false, onSave() { throw new Error("must not run"); } } };
  for (const patch of [{ readOnly: true }, { onDraftChange: undefined }, { draft: { ...draft(), product: "" } }, { persistence: { ...base.persistence, saving: true } }]) {
    saveMarketingTask({ ...base, ...patch });
  }
});

test("export waits for real API then host download, uses saved snapshot rather than dirty input, and never succeeds on refusal", async () => {
  const response = deferred(); const download = deferred(); const delivered = [];
  const snapshot = { format: "ai-itrade-marketing-task/v1", exportedAt: "2026-11-28T00:02:00Z", task: task("record-A", 2) };
  const f = savedFixture(2, { exportSnapshot: () => response.promise }, { onExport: value => { delivered.push(value); return download.promise; } });
  await f.controller.start(); f.controller.changeDraft({ ...draft(), product: "尚未保存" });
  const operation = f.controller.exportSnapshot();
  assert.equal(delivered.length, 0); assert.equal(f.controller.getSnapshot().notice, null);
  response.resolve(snapshot); await tick();
  assert.deepEqual(delivered, [snapshot]); assert.equal(delivered[0].task.draft.product, draft().product);
  assert.equal(f.controller.getSnapshot().notice, null);
  download.resolve(); await operation;
  assert.match(f.controller.getSnapshot().notice, /已导出已保存版本 2/);
  assert.equal(f.controller.getSnapshot().draft.product, "尚未保存");
  const denied = savedFixture(2, { exportSnapshot: async () => { throw { status: 403 }; } });
  await denied.controller.start(); await denied.controller.exportSnapshot();
  assert.equal(denied.exports.length, 0); assert.equal(denied.controller.getSnapshot().notice, null);
  assert.match(denied.controller.getSnapshot().error, /无权/);
  const failedDownload = savedFixture(2, {}, { onExport: async () => { throw new Error("SECRET download failure"); } });
  await failedDownload.controller.start(); await failedDownload.controller.exportSnapshot();
  assert.equal(failedDownload.controller.getSnapshot().notice, null);
  assert.ok(failedDownload.controller.getSnapshot().error);
  assert.ok(!html(failedDownload).includes("SECRET download failure"));
  const noPort = savedFixture(2, {}, { onExport: undefined });
  await noPort.controller.start(); await noPort.controller.exportSnapshot();
  assert.equal(noPort.calls.some(call => call.name === "exportSnapshot"), false);
  assert.equal(button(noPort, "导出已保存 JSON 快照", { exportAvailable: false }).props.disabled, true);
});

test("unmounted/session-switched controllers abort and discard late responses, including exports", async () => {
  const response = deferred(); const f = fixture({ list: () => response.promise });
  const start = f.controller.start();
  f.controller.dispose();
  assert.equal(f.calls[0].args[3].aborted, true);
  response.resolve({ items: [task()], total: 1, page: 1, pageSize: 20 }); await start;
  assert.equal(f.controller.getSnapshot().task, null); assert.deepEqual(f.controller.getSnapshot().page.items, []);
  const exportResponse = deferred(); const exported = savedFixture(2, { exportSnapshot: () => exportResponse.promise });
  await exported.controller.start(); const exportOperation = exported.controller.exportSnapshot();
  exported.controller.dispose();
  exportResponse.resolve({ format: "ai-itrade-marketing-task/v1", exportedAt: "2026-11-28T00:02:00Z", task: task("record-A", 2) });
  await exportOperation; assert.equal(exported.exports.length, 0);
});

test("cross-enterprise responses and host loading/error/empty state never display protected task data", async () => {
  const foreign = task("foreign", 1, { ...draft(), enterpriseId: "enterprise-B", product: "SECRET FOREIGN" });
  const f = fixture({ list: async (_id, page, pageSize) => ({ items: [foreign], total: 1, page, pageSize }) });
  await f.controller.start();
  assert.equal(f.controller.getSnapshot().listStatus, "error"); assert.equal(f.controller.getSnapshot().task, null);
  assert.ok(!html(f).includes("SECRET FOREIGN"));
  for (const patch of [{ status: "loading" }, { status: "error", errorMessage: "企业授权读取失败" }, { enterprise: null }, { sessionKey: "" }]) {
    const rendered = renderToStaticMarkup(React.createElement(MarketingTasksPanel, { api: f.api, sessionKey: "session-A", enterprise: f.enterprise, ...patch }));
    assert.ok(!rendered.includes("SECRET FOREIGN")); assert.ok(!rendered.includes("trusted-owner"));
  }
  const empty = fixture(); await empty.controller.start();
  assert.ok(html(empty).includes("暂无已保存任务"));
  assert.ok(html(empty).includes('aria-label="任务分页"'));
});

test("live workbench keeps generation explicit and shows channel suggestions at step four", async () => {
  const f = savedFixture(2); await f.controller.start();
  for (const step of [1, 2, 3, 4]) {
    f.controller.changeStep(step);
    const unavailable = nodes(view(f), node => node.type === "button" && ["生成方案", "生成内容", "重新生成内容", "发布活动"].includes(textOf(node)));
    assert.ok(unavailable.length <= 1);
    if (unavailable.length) { assert.equal(unavailable[0].props.disabled, true); assert.equal(unavailable[0].props.onClick, undefined); }
  }
  assert.ok(nodes(view(f), node => node.type === "summary").some(node => textOf(node).includes("输入快照")));
  assert.ok(html(f).includes('role="status"'));
});

test("step four offers channel and deployment suggestions without invoking the old review stage", async () => {
  const f = savedFixture(4); await f.controller.start();
  f.controller.changeDraft({ ...draft(), product: "尚未保存的产品" });
  const received = [];
  const renderPublicationStage = saved => { received.push(saved); return React.createElement("p", null, `原活动任务 ${saved.id} · 保存版本 ${saved.revision}`); };
  const before = f.calls.length;
  for (const step of [1, 2, 3]) { f.controller.changeStep(step); view(f, { renderPublicationStage }); }
  assert.equal(received.length, 0);
  f.controller.changeStep(4);
  const markup = renderToStaticMarkup(React.createElement(MarketingTasksView, props(f, { renderPublicationStage })));
  assert.deepEqual(received, []);
  for (const channel of ["微信朋友圈", "X", "YouTube", "Bilibili"]) assert.ok(markup.includes(channel));
  assert.doesNotMatch(markup, /原活动任务|审核/);
  assert.equal(f.calls.length, before, "step navigation performs no save, export or model request");
  assert.equal(f.controller.getSnapshot().draft.product, "尚未保存的产品");
  const current = f.controller.getSnapshot();
  for (const state of [{ ...current, task: null }, { ...current, task: task("foreign", 1, { ...draft(), enterpriseId: "enterprise-B" }) }]) {
    view(f, { state, renderPublicationStage });
  }
  assert.equal(received.length, 0, "navigation never mounts the old review stage");
});

test("saved history opens only on explicit action and retains legacy interaction guards", async () => {
  const f = savedFixture(2); await f.controller.start();
  const opened = [];
  const tools = { active: null, open: value => opened.push(value), close() {} };
  const closedHistory = nodes(view(f, { tools }), node => node.type === Drawer && node.props.title === "任务历史与导出")[0];
  assert.ok(closedHistory); assert.equal(closedHistory.props.open, false); assert.equal(closedHistory.props.destroyOnHidden, false);
  button(f, "任务历史与导出", { tools }).props.onClick(); assert.deepEqual(opened, ["history"]);
  assert.equal(nodes(view(f, { tools: { ...tools, active: "history" } }), node => node.type === Drawer)[0].props.open, true);
  for (const legacyInteraction of [{ dirty: true, pending: false }, { dirty: false, pending: true }]) {
    assert.equal(button(f, "新建任务", { legacyInteraction }).props.disabled, true);
    assert.equal(button(f, "载入已保存版本", { legacyInteraction }).props.disabled, true);
    assert.equal(button(f, "保存任务", { legacyInteraction }).props.disabled, true);
  }
  assert.doesNotMatch(html(f), /示例数据/);
});

test("output integration is forwarded to the original generation owner without navigation side effects", async () => {
  const f = savedFixture(2); await f.controller.start(); f.controller.changeStep(4);
  const state = f.controller.getSnapshot();
  const output = { canPublish: true, onPublish() { throw new Error("Navigation must not publish"); } };
  const planFlow = { selection: null, planDirty: false, planBusy: false, copyDirty: false, copyBusy: false };
  const tree = view(f, { state, sessionKey: "session-A", output, planGeneration: { api: {} }, planFlow });
  const workbench = tree.props.children.find(node => node?.props?.contentStage);
  assert.equal(workbench.props.contentStage.props.output, output);
  assert.equal(f.calls.some(call => ["exportSnapshot", "create", "update"].includes(call.name)), false);
});

test("return from content selects the plan review or brief tab without saving or generating", async () => {
  const f = savedFixture(2); await f.controller.start(); f.controller.changeStep(3);
  const tabs = [], planNavigation = { id: "local-plan", active: "answers", onChange: tab => tabs.push(tab) };
  const planFlow = { selection: null, planDirty: false, planBusy: false, copyDirty: false, copyBusy: false };
  const content = patch => view(f, { planGeneration: { api: {} }, planFlow, planNavigation, ...patch }).props.children
    .find(node => node?.props?.contentStage).props.contentStage;
  const before = f.calls.length;
  content().props.onReturnToPlan(); assert.equal(f.controller.getSnapshot().step, 2); assert.deepEqual(tabs, ["review"]);
  f.controller.changeStep(3); f.controller.changeDraft({ ...f.controller.getSnapshot().draft, product: "尚未保存的产品" });
  content().props.onReturnToPlan(); assert.equal(f.controller.getSnapshot().step, 2); assert.deepEqual(tabs, ["review", "brief"]);
  assert.equal(f.calls.length, before); assert.equal(f.controller.getSnapshot().draft.product, "尚未保存的产品");
  assert.equal(content({ planFlow: { ...planFlow, copyDirty: true } }).props.onReturnToPlan, undefined);
});

test("disabled content navigation explains missing plan, changed task input and unsaved plan without executing a request", async () => {
  const f = savedFixture(2); await f.controller.start();const before=f.calls.length;
  const planFlow={selection:null,planDirty:false,planBusy:false,copyDirty:false,copyBusy:false,onPlanSelection(){},onCopyInteraction(){}};
  // Workbench is expanded by the event harness; inspect its visible original actions instead.
  assert.equal(button(f,"生成内容",{planGeneration:{api:{}},planFlow,mountedStages:{content:false}}).props.disabled,true);
  const raw=view(f,{plan:{api:{},rights:{canView:true}},planGeneration:{api:{}},planFlow});const workbench=raw.props.children.find(node=>node?.props?.actionReasons);
  assert.match(workbench.props.actionReasons.content,/2.4.*载入已有方案/);
  assert.match(workbench.props.actionReasons.content,/尚无方案时.*2.3.*生成/);
  assert.doesNotMatch(workbench.props.actionReasons.content,/账号或环境.*未开放/);
  f.controller.changeDraft({...f.controller.getSnapshot().draft,product:'修改输入'});
  const changed=view(f,{planFlow}).props.children.find(node=>node?.props?.actionReasons);
  assert.match(changed.props.actionReasons.content,/输入已修改/);
  const dirty=view(f,{planFlow:{...planFlow,planDirty:true}}).props.children.find(node=>node?.props?.actionReasons);
  assert.match(dirty.props.actionReasons.content,/方案有未保存修改/);
  assert.equal(f.calls.length,before);
});
