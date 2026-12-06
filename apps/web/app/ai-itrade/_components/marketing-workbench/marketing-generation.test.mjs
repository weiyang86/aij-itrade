import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createMarketingGenerationController, marketingGenerationFailure } = require("./marketing-generation-state.ts");
const { createMarketingGenerationMonitor, marketingGenerationAutoRefreshEligible } = require("./marketing-generation-refresh.ts");
const { MarketingGenerationView, MarketingGenerationPanel } = require("./marketing-generation-panel.tsx");
const { createMarketingGenerationApi, deliverMarketingResultExport } = require("./marketing-generation-api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const draft = () => ({ enterpriseId: "enterprise-A", product: "合成工业设备", markets: ["东南亚"], countries: ["越南"], languages: ["英语", "越南语"], goal: "获取潜在客户询盘" });
const task = () => ({ id: "record-A", enterpriseId: "enterprise-A", ownerMemberId: "member-A", revision: 3, draft: draft(), step: 2,
  createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z", synthetic: true });
const row = (patch = {}) => ({ id: "generation-A", recordId: "record-A", enterpriseId: "enterprise-A", sourceRevision: 3, sourceIsCurrent: true,
  language: "英语", status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1",
  errorCode: null, createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z", ...patch });
const version = (revision = 1, text = "Original saved copy", origin = "generated") => ({ revision, text, origin, actorMemberId: "member-A",
  runId: "run-A", promptVersion: "itrade-marketing-copy/v1", createdAt: "2026-11-28T00:00:00Z" });
const detail = (patch = {}, versions = [version()]) => ({ generation: row(patch), versions });
const snapshot = (revision = 1) => ({ format: "ai-itrade-marketing-result/v1", exportedAt: "2026-11-28T00:00:00Z",
  generation: row(), source: { revision: 3, draft: draft() }, version: version(revision) });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, options = {}) {
  const calls = [], exports = [];
  const methods = {
    list: async (_enterprise, _record, page) => ({ items: [], total: 0, page, pageSize: 20 }),
    detail: async () => detail(), submit: async () => detail(), refresh: async () => detail(),
    save: async (_record, _id, body) => detail({ resultRevision: 2 }, [version(2, body.text.trim(), "edited"), version()]),
    exportVersion: async (_enterprise, _record, _id, revision) => snapshot(revision), ...overrides,
  };
  const api = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  let keys = 0;
  const controller = createMarketingGenerationController({ api, task: task(), canOperate: true, canExport: true,
    onExport: value => { exports.push(value); }, requestKey: () => `user-generated-key-${++keys}`, ...options });
  const enterprise = { id: "enterprise-A", name: "授权合成企业 A", canEdit: options.canOperate ?? true, canExport: options.canExport ?? true };
  return { api, calls, exports, controller, enterprise };
}
const savedFixture = (overrides = {}, options = {}) => fixture({ list: async (_e, _r, page) => ({ items: [row()], total: 1, page, pageSize: 20 }), ...overrides }, options);
const props = (f, patch = {}) => ({ enterprise: f.enterprise, task: task(), sourceDirty: false, state: f.controller.getSnapshot(), controller: f.controller, exportAvailable: true, ...patch });
const html = (f, patch) => renderToStaticMarkup(React.createElement(MarketingGenerationView, props(f, patch)));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
function text(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return text(node.props?.children);
}
const find = (f, type, label, patch) => nodes(captureRender(MarketingGenerationView, props(f, patch)), node => node.type === type && (!label || text(node) === label))[0];

function statusMonitor(fixture, patch = {}) {
  let visible = true, callback = null, pausedId = null;
  const context = { canOperate: true, readRunAllowed: true, sourceDirty: false, sourceBusy: false, taskRevision: 3, ...patch };
  const monitor = createMarketingGenerationMonitor(fixture.controller, { context: () => context, visible: () => visible,
    schedule: next => { callback = next; return next; }, cancel: () => { callback = null; }, paused: id => { pausedId = id; } });
  return { context, monitor, scheduled: () => callback !== null, pausedId: () => pausedId,
    visible(value) { visible = value; monitor.check(); },
    async next() { assert.ok(callback, "Expected a same-request status refresh"); const pending = callback; callback = null; pending(); await tick(); },
  };
}

test("restored queued request automatically reconciles the already successful run with execution disabled and no submit", async () => {
  const queued = detail({ status: "queued", resultRevision: 0 }, []);
  const fixture = savedFixture({ detail: async () => queued }, { executeAllowed: false });
  await fixture.controller.start();
  const monitor = statusMonitor(fixture);
  await monitor.next();
  assert.equal(fixture.controller.getSnapshot().detail.generation.status, "succeeded");
  assert.equal(fixture.controller.getSnapshot().editor, "Original saved copy");
  assert.equal(monitor.scheduled(), false);
  assert.deepEqual(fixture.calls.filter(call => call.name === "refresh").map(call => call.args.slice(0, 3)), [["enterprise-A", "record-A", "generation-A"]]);
  assert.equal(fixture.calls.filter(call => call.name === "submit").length, 0);
  monitor.monitor.dispose();
});

test("unrelated page updates cannot postpone an already scheduled status read indefinitely", async () => {
  const queued = detail({ status: "queued", resultRevision: 0 }, []);
  const current = savedFixture({ detail: async () => queued }); await current.controller.start();
  let schedules = 0, scheduled = null;
  const monitor = createMarketingGenerationMonitor(current.controller, {
    context: () => ({ canOperate: true, readRunAllowed: true, sourceDirty: false, sourceBusy: false, taskRevision: 3 }),
    visible: () => true, schedule: callback => { schedules++; scheduled = callback; return callback; }, cancel: () => { scheduled = null; }, paused: () => {},
  });
  for (let update = 0; update < 20; update++) monitor.check();
  assert.equal(schedules, 1); assert.ok(scheduled);
  const read = scheduled; scheduled = null; read(); await tick();
  assert.equal(current.controller.getSnapshot().detail.generation.status, "succeeded");
  assert.equal(current.calls.filter(call => call.name === "refresh").length, 1);
  assert.equal(current.calls.some(call => call.name === "submit"), false); monitor.dispose();
});

test("automatic queued/running lifecycle stops on failure or unknown and keeps prior history without a duplicate paid submission", async () => {
  for (const outcomeUncertain of [false, true]) {
    let reads = 0;
    const queued = detail({ status: "queued", resultRevision: 0 }, []);
    const previousFailure = row({ id: "previous-failed", status: "failed", resultRevision: 0, errorCode: "MODEL_FAILED" });
    const fixture = savedFixture({ list: async () => ({ items: [queued.generation, previousFailure], total: 2, page: 1, pageSize: 20 }),
      detail: async () => queued, refresh: async () => ++reads === 1
      ? detail({ status: "running", resultRevision: 0 }, [])
      : detail({ status: "failed", resultRevision: 0, errorCode: "MODEL_FAILED", outcomeUncertain }, []) });
    await fixture.controller.start(); const monitor = statusMonitor(fixture);
    await monitor.next(); assert.equal(fixture.controller.getSnapshot().detail.generation.status, "running");
    await monitor.next(); assert.equal(fixture.controller.getSnapshot().detail.generation.status, "failed");
    assert.equal(monitor.scheduled(), false); assert.equal(fixture.controller.getSnapshot().page.items.length, 2);
    assert.deepEqual(fixture.controller.getSnapshot().page.items[1], previousFailure);
    assert.equal(fixture.controller.getSnapshot().detail.generation.id, "generation-A");
    assert.equal(fixture.calls.some(call => call.name === "submit"), false);
    if (outcomeUncertain) { await fixture.controller.generate(); assert.equal(fixture.calls.some(call => call.name === "submit"), false); assert.match(html(fixture), /联系管理员核查/); }
    monitor.monitor.dispose();
  }
});

test("automatic refresh requires bound current owned request, clean input, live scope and run-read authorization", async () => {
  const queued = detail({ status: "queued", resultRevision: 0 }, []);
  const fixture = savedFixture({ detail: async () => queued }); await fixture.controller.start();
  const monitor = statusMonitor(fixture), state = fixture.controller.getSnapshot();
  assert.equal(marketingGenerationAutoRefreshEligible(state, monitor.context), true);
  for (const patch of [{ runId: null }, { requestedByCurrentMember: false }, { sourceIsCurrent: false }, { sourceRevision: 2 }, { outcomeUncertain: true }]) {
    assert.equal(marketingGenerationAutoRefreshEligible({ ...state, detail: { ...queued, generation: { ...queued.generation, ...patch } } }, monitor.context), false);
  }
  for (const patch of [{ canOperate: false }, { readRunAllowed: false }, { sourceDirty: true }, { sourceBusy: true }, { taskRevision: 4 }]) {
    assert.equal(marketingGenerationAutoRefreshEligible(state, { ...monitor.context, ...patch }), false);
  }
  for (const patch of [{ pending: "refresh" }, { dirty: true }, { error: "unavailable" }, { conflict: true }, { uncertainRequest: true }, { pendingSelection: "other" }]) {
    assert.equal(marketingGenerationAutoRefreshEligible({ ...state, ...patch }, monitor.context), false);
  }
  monitor.visible(false); assert.equal(monitor.scheduled(), false);
  monitor.visible(true); assert.equal(monitor.scheduled(), true);
  monitor.context.sourceDirty = true; monitor.monitor.check(); assert.equal(monitor.scheduled(), false);
  monitor.context.sourceDirty = false; monitor.monitor.check();
  monitor.monitor.dispose(); assert.equal(monitor.scheduled(), false);
  assert.equal(fixture.calls.some(call => call.name === "submit" || call.name === "refresh"), false);
});

test("automatic refresh pauses after bounded reads or transport denial without manufacturing a terminal failure", async () => {
  const queued = detail({ status: "queued", resultRevision: 0 }, []);
  const fixture = savedFixture({ detail: async () => queued, refresh: async () => queued });
  await fixture.controller.start(); const monitor = statusMonitor(fixture);
  for (let attempt = 0; attempt < 12; attempt++) await monitor.next();
  assert.equal(monitor.scheduled(), false); assert.equal(monitor.pausedId(), "generation-A");
  assert.equal(fixture.controller.getSnapshot().detail.generation.status, "queued");
  assert.equal(fixture.calls.some(call => call.name === "submit"), false);
  assert.match(html(fixture, { automaticPaused: true }), /自动查看已暂停/);
  monitor.monitor.dispose();
  for (const status of [401, 403, 409, 410, 429, 503]) {
    const denied = savedFixture({ detail: async () => queued, refresh: async () => { throw { status }; } });
    await denied.controller.start(); const checks = statusMonitor(denied); await checks.next();
    assert.equal(checks.scheduled(), false); assert.equal(denied.calls.filter(call => call.name === "refresh").length, 1);
    assert.equal(denied.calls.some(call => call.name === "submit"), false); checks.monitor.dispose();
  }
});

test("automatic refresh never recovers an unbound request by submitting and rejects run binding drift", async () => {
  const queued = detail({ status: "queued", resultRevision: 0, runId: null }, []);
  const unbound = savedFixture({ detail: async () => queued }); await unbound.controller.start();
  await unbound.controller.refresh(true); assert.equal(unbound.calls.some(call => call.name === "refresh" || call.name === "submit"), false);
  const changed = savedFixture({ detail: async () => detail({ status: "queued", resultRevision: 0 }, []),
    refresh: async () => detail({ sourceRevision: 4 }) });
  await changed.controller.start(); await changed.controller.refresh(true);
  assert.ok(changed.controller.getSnapshot().error); assert.equal(changed.controller.getSnapshot().detail.generation.sourceRevision, 3);
});

test("original model permissions disable charge/read actions while preserving business review input", async () => {
  const f = savedFixture(); await f.controller.start();
  f.controller.edit("Unsaved review must remain");
  f.controller.setModelPermissions(false, false);
  assert.equal(f.controller.getSnapshot().editor, "Unsaved review must remain");
  assert.equal(find(f, "button", "新生成一份文案", { executeAllowed: false }).props.disabled, true);
  assert.match(html(f, { executeAllowed: false }), /没有 AI 生成权限.*联系企业管理员/);
  await f.controller.generate(); await f.controller.refresh();
  assert.equal(f.calls.filter(x => x.name === "submit" || x.name === "refresh").length, 0);
  await f.controller.save(); assert.equal(f.calls.filter(x => x.name === "save").length, 1);
  f.controller.setModelPermissions(true, true); await f.controller.generate();
  assert.equal(f.calls.filter(x => x.name === "submit").length, 1);
});
test("queued run requires original run-read permission even when business operate remains allowed", async () => {
  const queued = row({ status: "queued", resultRevision: 0 });
  const f = fixture({ list: async () => ({ items: [queued], total: 1, page: 1, pageSize: 20 }),
    detail: async () => ({ generation: queued, versions: [] }) }, { readRunAllowed: false });
  await f.controller.start(); await f.controller.refresh();
  assert.equal(f.calls.some(x => x.name === "refresh"), false);
  assert.equal(find(f, "button", "刷新生成状态", { readRunAllowed: false }).props.disabled, true);
  f.controller.setModelPermissions(true, true); await f.controller.refresh();
  assert.equal(f.calls.filter(x => x.name === "refresh").length, 1);
});

test("SDK adapter uses encoded existing routes, exact payloads and the original fence on all responses", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createMarketingGenerationApi(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal;
  const body = { enterpriseId: "A&B", expectedSourceRevision: 3, requestKey: "request-key-0001", language: "英语" };
  await api.list("A&B", "a/b", 2, signal); await api.detail("A&B", "a/b", "g/h", signal);
  await api.submit("a/b", body, signal); await api.refresh("A&B", "a/b", "g/h", signal);
  await api.save("a/b", "g/h", { enterpriseId: "A&B", expectedResultRevision: 1, text: "edited" }, signal);
  await api.exportVersion("A&B", "a/b", "g/h", 1, signal);
  assert.deepEqual(calls.map(v => v[0]), [
    "/client/plugins/ai-itrade/marketing-generation/a%2Fb?enterpriseId=A%26B&page=2&pageSize=20",
    "/client/plugins/ai-itrade/marketing-generation/a%2Fb/requests/g%2Fh?enterpriseId=A%26B",
    "/client/plugins/ai-itrade/marketing-generation/a%2Fb", "/client/plugins/ai-itrade/marketing-generation/a%2Fb/requests/g%2Fh/refresh",
    "/client/plugins/ai-itrade/marketing-generation/a%2Fb/requests/g%2Fh/result",
    "/client/plugins/ai-itrade/marketing-generation/a%2Fb/requests/g%2Fh/versions/1/export?enterpriseId=A%26B",
  ]);
  assert.deepEqual(JSON.parse(calls[2][1].body), body); assert.deepEqual(JSON.parse(calls[3][1].body), { enterpriseId: "A&B" });
  assert.deepEqual(calls.map(v => v[1].method), [undefined, undefined, "POST", "POST", "PATCH", undefined]);
  assert.ok(calls.every(v => v[1].signal === signal && !Object.hasOwn(v[1], "credentials")));
});

test("empty/loading/error UI has real retry, selected saved language, and no manufactured result", async () => {
  const waiting = deferred(), f = fixture({ list: () => waiting.promise });
  const pending = f.controller.start();
  assert.match(html(f), /正在读取已保存的生成历史/); assert.equal(find(f, "button", "生成营销文案").props.disabled, true);
  waiting.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await pending;
  assert.match(html(f), /暂无生成记录/); assert.equal(f.controller.getSnapshot().detail, null);
  assert.equal(find(f, "select").props.value, "英语");
  const failed = fixture({ list: async () => { throw { status: 503, message: "SECRET" }; } }); await failed.controller.start();
  assert.match(html(failed), /重试读取历史/); assert.ok(!html(failed).includes("SECRET"));
});

test("double click shares one pending operation; uncertain transport retries exact original key and language", async () => {
  const waiting = deferred(); let submits = 0;
  const f = fixture({ submit: () => ++submits === 1 ? waiting.promise : Promise.resolve(detail()) });
  await f.controller.start(); const first = f.controller.generate(); await f.controller.generate();
  assert.equal(f.calls.filter(v => v.name === "submit").length, 1);
  assert.equal(f.controller.getSnapshot().notice, null);
  waiting.reject({ status: 503 }); await first;
  assert.equal(f.controller.getSnapshot().uncertainRequest, true);
  f.controller.language("越南语"); assert.equal(f.controller.getSnapshot().language, "英语");
  await f.controller.generate();
  const writes = f.calls.filter(v => v.name === "submit");
  assert.equal(writes[0].args[1].requestKey, writes[1].args[1].requestKey);
  assert.deepEqual(writes[0].args[1], { enterpriseId: "enterprise-A", expectedSourceRevision: 3, requestKey: "user-generated-key-1", language: "英语" });
  assert.equal(f.controller.getSnapshot().detail.generation.resultRevision, 1);
});

test("recovering an uncertain request from server history releases its key before an explicit new generation", async () => {
  let submissions = 0;
  const f = savedFixture({ submit: async () => { if (++submissions === 1) throw { status: 503 }; return detail(); } });
  await f.controller.start(); await f.controller.generate();
  assert.equal(f.controller.getSnapshot().uncertainRequest, true);
  await f.controller.refreshList(); await f.controller.choose("generation-A"); await f.controller.generate();
  const writes = f.calls.filter(v => v.name === "submit");
  assert.equal(writes[0].args[1].requestKey, "user-generated-key-1");
  assert.equal(writes[1].args[1].requestKey, "user-generated-key-2");
});

test("queued/running states recover bound request, block duplicate new generation, then reveal persisted text", async () => {
  let polls = 0;
  const f = fixture({ submit: async () => detail({ status: "queued", resultRevision: 0 }, []),
    refresh: async () => ++polls === 1 ? detail({ status: "running", resultRevision: 0 }, []) : detail() });
  await f.controller.start(); await f.controller.generate();
  assert.match(html(f), /等待执行/); assert.equal(f.controller.getSnapshot().editor, "");
  await f.controller.generate(); assert.equal(f.calls.filter(v => v.name === "submit").length, 1);
  find(f, "button", "刷新生成状态").props.onClick(); await tick();
  assert.match(html(f), /正在生成/); await f.controller.refresh();
  assert.match(html(f), /生成完成/); assert.equal(f.controller.getSnapshot().editor, "Original saved copy");
  assert.deepEqual(f.calls.filter(v => v.name === "refresh")[0].args.slice(0, 3), ["enterprise-A", "record-A", "generation-A"]);
});

test("relogin/new controller restores server history without browser state or a new model submit", async () => {
  const f = savedFixture(); await f.controller.start(); f.controller.edit("UNSAVED LOCAL INPUT"); f.controller.dispose();
  const relog = savedFixture(); await relog.controller.start();
  assert.equal(relog.controller.getSnapshot().editor, "Original saved copy");
  assert.deepEqual(relog.calls.map(v => v.name), ["list", "detail"]);
  assert.ok(!html(relog).includes("UNSAVED LOCAL INPUT"));
});

test("save completes only after durable API result, appends a new selected version and leaves old text immutable", async () => {
  const waiting = deferred(), f = savedFixture({ save: () => waiting.promise }); await f.controller.start();
  const input = find(f, "textarea"); input.props.onChange({ currentTarget: { value: "Edited copy" } });
  assert.equal(f.controller.getSnapshot().dirty, true); const saving = f.controller.save();
  assert.equal(f.controller.getSnapshot().notice, null); assert.equal(f.controller.getSnapshot().detail.generation.resultRevision, 1);
  waiting.resolve(detail({ resultRevision: 2 }, [version(2, "Edited copy", "edited"), version()])); await saving;
  assert.equal(f.controller.getSnapshot().selectedRevision, 2); assert.match(f.controller.getSnapshot().notice, /已保存结果版本 2/);
  assert.equal(f.controller.getSnapshot().detail.versions.find(v => v.revision === 1).text, "Original saved copy");
  f.controller.selectRevision(1); assert.equal(find(f, "textarea").props.readOnly, true);
  assert.equal(f.controller.getSnapshot().editor, "Original saved copy");
});

test("409 save preserves review, stops conflicting mutations, and reload requires explicit discard choice", async () => {
  const f = savedFixture({ save: async () => { throw { status: 409, message: "SECRET_CONFLICT" }; } }); await f.controller.start();
  f.controller.edit("Important review"); await f.controller.save();
  assert.equal(f.controller.getSnapshot().editor, "Important review"); assert.equal(f.controller.getSnapshot().dirty, true);
  assert.equal(f.controller.getSnapshot().notice, null); assert.match(html(f), /旧结果仍归原源版本/); assert.ok(!html(f).includes("SECRET_CONFLICT"));
  await f.controller.save(); assert.equal(f.calls.filter(v => v.name === "save").length, 1);
  await f.controller.reloadDetail(); assert.equal(f.controller.getSnapshot().pendingSelection, "generation-A");
  f.controller.cancelSelection(); assert.equal(f.controller.getSnapshot().editor, "Important review");
  await f.controller.reloadDetail(); await f.controller.confirmSelection();
  assert.equal(f.controller.getSnapshot().editor, "Original saved copy"); assert.equal(f.controller.getSnapshot().conflict, false);
});

test("history switch preserves dirty editor until explicit confirmation", async () => {
  const f = savedFixture({ list: async () => ({ items: [row(), row({ id: "generation-B" })], total: 2, page: 1, pageSize: 20 }),
    detail: async (_e, _r, id) => detail({ id }) }); await f.controller.start();
  f.controller.edit("Keep me"); await f.controller.choose("generation-B");
  assert.equal(f.controller.getSnapshot().detail.generation.id, "generation-A"); assert.equal(f.controller.getSnapshot().editor, "Keep me");
  await f.controller.confirmSelection(); assert.equal(f.controller.getSnapshot().detail.generation.id, "generation-B");
});

test("model failure creates no UI version, shows fixed error and explicitly uses new request on retry", async () => {
  let count = 0;
  const f = fixture({ submit: async () => ++count === 1 ? detail({ status: "failed", resultRevision: 0, errorCode: "MODEL_FAILED" }, []) : detail() });
  await f.controller.start(); await f.controller.generate();
  assert.match(html(f), /本次生成未完成，历史记录已保留/); assert.equal(find(f, "textarea"), undefined);
  find(f, "button", "重新生成文案").props.onClick(); await tick();
  const writes = f.calls.filter(v => v.name === "submit"); assert.notEqual(writes[0].args[1].requestKey, writes[1].args[1].requestKey);
});

test("unknown upstream outcome keeps its history and prevents a new paid request pending investigation", async () => {
  const f = fixture({ submit: async () => detail({ status: "failed", resultRevision: 0, errorCode: "MODEL_FAILED", outcomeUncertain: true }, []) });
  await f.controller.start(); await f.controller.generate();
  assert.match(html(f), /本次生成结果尚未确认，可能已产生费用/);
  assert.equal(f.calls.filter(value => value.name === "submit").length, 1);
  assert.equal(find(f, "button", "等待核查本次结果").props.disabled, true);
  await f.controller.generate();
  const writes = f.calls.filter(value => value.name === "submit");
  assert.equal(writes.length, 1);
});

test("read-only, foreign requester and old source block mutations with independent export permission", async () => {
  for (const patch of [{ sourceIsCurrent: false }, { requestedByCurrentMember: false }]) {
    const f = savedFixture({ detail: async () => detail(patch) }); await f.controller.start();
    f.controller.edit("blocked"); await f.controller.save(); await f.controller.refresh();
    assert.equal(find(f, "textarea").props.readOnly, true); assert.ok(!f.calls.some(v => v.name === "save" || v.name === "refresh"));
    if (patch.sourceIsCurrent === false) assert.match(html(f), /历史源版本/);
  }
  const readOnly = savedFixture({}, { canOperate: false, canExport: true }); await readOnly.controller.start();
  await readOnly.controller.generate(); readOnly.controller.edit("blocked"); await readOnly.controller.save(); await readOnly.controller.exportSelected();
  assert.equal(readOnly.exports.length, 1); assert.ok(!readOnly.calls.some(v => v.name === "submit" || v.name === "save"));
  const noExport = savedFixture({}, { canExport: false }); await noExport.controller.start(); await noExport.controller.exportSelected();
  assert.equal(noExport.exports.length, 0); assert.equal(find(noExport, "button", "导出文案").props.disabled, true);
});

test("export uses selected immutable server version while dirty editor stays untouched", async () => {
  const f = savedFixture(); await f.controller.start(); f.controller.edit("UNSAVED REVIEW"); await f.controller.exportSelected();
  assert.equal(f.exports[0].version.text, "Original saved copy"); assert.equal(f.exports[0].version.revision, 1);
  assert.equal(f.controller.getSnapshot().editor, "UNSAVED REVIEW"); assert.equal(f.controller.getSnapshot().dirty, true);
  assert.match(f.controller.getSnapshot().notice, /未保存输入不包含/);
});

test("export audit/API failure has no sink or success and does not clear review", async () => {
  const f = savedFixture({ exportVersion: async () => { throw { status: 503 }; } }); await f.controller.start(); f.controller.edit("Keep input");
  await f.controller.exportSelected(); assert.equal(f.exports.length, 0); assert.equal(f.controller.getSnapshot().notice, null);
  assert.equal(f.controller.getSnapshot().editor, "Keep input");
});

test("identity change disposes old async result and prevents late download side effect", async () => {
  const waiting = deferred(), f = savedFixture({ exportVersion: () => waiting.promise }); await f.controller.start();
  const pending = f.controller.exportSelected(); f.controller.dispose(); waiting.resolve(snapshot()); await pending;
  assert.equal(f.exports.length, 0); assert.equal(f.controller.getSnapshot().notice, null);
  assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor, "");
  const props = { api: f.api, enterprise: f.enterprise, sessionKey: "session-A", task: task(), sourceDirty: false };
  const first = captureRender(MarketingGenerationPanel, props), second = captureRender(MarketingGenerationPanel, { ...props, sessionKey: "session-B" });
  assert.notEqual(first.key, second.key);
  assert.notEqual(first.key, captureRender(MarketingGenerationPanel, { ...props, enterprise: { ...f.enterprise, canExport: false } }).key);
  assert.notEqual(first.key, captureRender(MarketingGenerationPanel, { ...props, task: { ...task(), revision: 4 } }).key);
  assert.equal(first.key, captureRender(MarketingGenerationPanel, { ...props, sourceBusy: true }).key);
});

test("fence rejects response after revalidation and rejects a previously issued download at the actual sink without fake 401", async () => {
  const waiting = deferred(), fence = new SideEffectFence(); fence.activate();
  const api = createMarketingGenerationApi(async () => waiting.promise, fence);
  const pending = api.exportVersion("enterprise-A", "record-A", "generation-A", 1); fence.invalidate(); waiting.resolve(snapshot());
  await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE" && error.name === "AbortError" && error.status === undefined);
  fence.activate(); const receipt = fence.issue(snapshot(), fence.begin()); fence.invalidate();
  assert.throws(() => deliverMarketingResultExport(fence, receipt), error => error.code === "UI_RESPONSE_STALE");
  assert.match(marketingGenerationFailure({ code: "UI_RESPONSE_STALE" }), /审阅输入已保留/);
  assert.ok(!marketingGenerationFailure({ code: "UI_RESPONSE_STALE" }).includes("登录已失效"));
});

test("current denial triggers the original host revalidation; late old-identity denial is cancellation only", async () => {
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createMarketingGenerationApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(api.list("enterprise-A", "record-A", 1), error => error.status === 403);
  assert.equal(denied, 1); assert.throws(() => fence.begin(), error => error.code === "UI_RESPONSE_STALE");
  fence.activate(); const waiting = deferred();
  const old = createMarketingGenerationApi(async () => waiting.promise, fence, () => denied++);
  const pending = old.list("enterprise-A", "record-A", 1); fence.invalidate(); fence.activate(); waiting.reject({ status: 401 });
  await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE" && error.status === undefined);
  assert.equal(denied, 1);
});

test("real 401/403 clears only result state while an internal cancelled save retains its exact review", async () => {
  for (const status of [401, 403]) {
    const f = savedFixture({ save: async () => { throw { status }; } }); await f.controller.start(); f.controller.edit("sensitive review"); await f.controller.save();
    assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor, "");
    assert.deepEqual(f.controller.getSnapshot().page.items, []); assert.equal(f.controller.getSnapshot().notice, null);
  }
  const cancelled = savedFixture({ save: async () => { throw { code: "UI_RESPONSE_STALE", name: "AbortError" }; } });
  await cancelled.controller.start(); cancelled.controller.edit("keep this review"); await cancelled.controller.save();
  assert.equal(cancelled.controller.getSnapshot().editor, "keep this review"); assert.equal(cancelled.controller.getSnapshot().dirty, true);
  assert.ok(cancelled.controller.getSnapshot().detail); assert.ok(!cancelled.controller.getSnapshot().error.includes("登录已失效"));
});

test("one-use fence download uses the exact selected version and releases the object URL", async () => {
  const originalDocument = globalThis.document, originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
  const clicks = [], revokes = [];
  try {
    globalThis.document = { createElement() { return { click() { clicks.push({ name: this.download, url: this.href }); } }; } };
    URL.createObjectURL = () => "blob:test"; URL.revokeObjectURL = value => { revokes.push(value); };
    const fence = new SideEffectFence(); fence.activate(); const value = fence.issue(snapshot(), fence.begin());
    deliverMarketingResultExport(fence, value); assert.throws(() => deliverMarketingResultExport(fence, value));
    assert.deepEqual(clicks, [{ name: "marketing-result-generation-A-r1.json", url: "blob:test" }]);
    await new Promise(resolve => setTimeout(resolve, 5)); assert.deepEqual(revokes, ["blob:test"]);
  } finally { globalThis.document = originalDocument; URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; }
});

test("mismatched enterprise, run, version or export response cannot create a false success or download", async () => {
  for (const response of [detail({ enterpriseId: "foreign" }), detail({}, [version(1, "text", "unknown")]),
    detail({ runId: "foreign-run" }), detail({ resultRevision: 2 })]) {
    const f = fixture({ submit: async () => response }); await f.controller.start(); await f.controller.generate();
    assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().notice, null);
  }
  const f = savedFixture({ exportVersion: async () => ({ ...snapshot(), version: version(2) }) }); await f.controller.start(); await f.controller.exportSelected();
  assert.equal(f.exports.length, 0); assert.equal(f.controller.getSnapshot().notice, null);
});

test("rendered controls are keyboard native, escaped plain text and label read-only/history/conflict states", async () => {
  const f = savedFixture({ detail: async () => detail({}, [version(1, '<script>alert("x")</script>\nline two')]) }); await f.controller.start();
  const rendered = html(f); assert.ok(!rendered.includes("<script>")); assert.ok(rendered.includes("&lt;script&gt;"));
  assert.ok(rendered.includes("审阅文案")); assert.ok(rendered.includes("aria-describedby=")); assert.ok(!rendered.includes('role="button"'));
  assert.ok(nodes(captureRender(MarketingGenerationView, props(f)), v => v.type === "button").every(v => v.props.type === "button"));
  assert.equal(find(f, "button", "新生成一份文案", { sourceDirty: true }).props.disabled, true);
  assert.match(html(f, { sourceDirty: true }), /请先保存任务/);
  assert.equal(find(f, "button", "新生成一份文案", { sourceBusy: true }).props.disabled, true);
  assert.equal(find(f, "textarea", null, { sourceBusy: true }).props.disabled, true);
});

test("component CSS declares wide and 390px single-column containment without fixed editor width", () => {
  const css = readFileSync(new URL("./marketing-workbench.module.css", import.meta.url), "utf8");
  assert.match(css, /\.resultLayout\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /\.generationEditor\s*\{[^}]*width: 100%; min-width: 0;[^}]*overflow-wrap: anywhere/);
  assert.match(css, /:focus-visible/); // Real 1440/390 browser QA is reserved for root, not inferred from this contract check.
});
