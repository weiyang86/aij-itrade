import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createPlanGenerationComposition } = require("./composition.ts");
const { createMarketingGenerationMonitor } = require("../marketing-workbench/marketing-generation-refresh.ts");
const { createMarketingPlanGenerationApi } = require("./api.ts");
const { MarketingPlanGenerationView, MarketingPlanGenerationPanel } = require("./panel.tsx");
const { matchesSelection, validatePlanGenerationBinding, validateSavedPlanSelection } = require("./model.ts");
const { currentSavedMarketingResult } = require("./result-progress.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const producer = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts");
const { serializePlanGenerationDetail, serializePlanGenerationPage, serializePlanGenerationExport } = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/serializer.ts");
const planSample = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts").MARKETING_PLAN_DETAIL_SAMPLE;
const { createClientApi } = require("../../../../../../packages/sdk/dist/index.cjs");
const wire = v => JSON.parse(JSON.stringify(v));
const sample = producer.PLAN_GENERATION_DETAIL_SAMPLE, row = sample.generation;
const selection = { plan: planSample.plan, version: planSample.versions[0] };
const task = { id: row.recordId, enterpriseId: row.enterpriseId, ownerMemberId: selection.version.actorMemberId, revision: row.sourceRevision,
  draft: { enterpriseId: row.enterpriseId, product: "合成模块化设备", markets: ["欧洲"], countries: ["德国"], languages: ["中文"], goal: "推广产品与品牌" },
  step: 3, synthetic: true, createdAt: row.createdAt, updatedAt: row.updatedAt };
const empty = () => ({ items: [], total: 0, page: 1, pageSize: 20 });
const page = detail => serializePlanGenerationPage({ items: [{ ...detail.generation, planBinding: detail.planBinding }], total: 1, page: 1, pageSize: 20 });
// Synthetic immutable version fixtures exercise ORIGINAL editing/history. These are never a runtime model result.
function saved(revision = 1, text = "仅用于契约测试的已保存文案。") {
  const runId = "original-run-contract-1", first = { revision: 1, text: "仅用于契约测试的已保存文案。", origin: "generated", actorMemberId: task.ownerMemberId,
    runId, promptVersion: "itrade-marketing-copy/v1", createdAt: row.createdAt };
  return serializePlanGenerationDetail({ ...wire(sample), generation: { ...row, runId, status: "succeeded", resultRevision: revision },
    versions: revision === 1 ? [first] : [{ ...first, revision, origin: "edited", text }, first] });
}
function exported(detail, revision = 1) {
  return serializePlanGenerationExport({ format: "ai-itrade-marketing-result/v1", exportedAt: row.updatedAt,
    generation: detail.generation, source: { revision: row.sourceRevision, draft: task.draft },
    version: detail.versions.find(v => v.revision === revision), planBinding: detail.planBinding });
}
function fixture({ detail = wire(sample), list = true, overrides = {}, props = {} } = {}) {
  const calls = [], deliveries = [];
  const api = {
    list: async (...args) => { calls.push(["list", ...args]); return list ? page(detail) : empty(); },
    detail: async (...args) => { calls.push(["detail", ...args]); return detail; },
    submitFromPlan: async (...args) => { calls.push(["submit", ...args]); return detail; },
    refresh: async (...args) => { calls.push(["refresh", ...args]); return detail; },
    save: async (...args) => { calls.push(["save", ...args]); return saved(2, args[2].text.trim()); },
    exportVersion: async (...args) => { calls.push(["export", ...args]); return exported(detail, args[3]); },
    deliverExport: value => deliveries.push(value), ...overrides,
  };
  const panelProps = { api, task, selection, sessionKey: "original-member-session-1", enterprise: { id: row.enterpriseId, name: "合成企业", canEdit: true, canExport: true },
    sourceDirty: false, sourceBusy: false, planDirty: false, planBusy: false, ...props };
  const composition = createPlanGenerationComposition({ api, task: panelProps.task, context: panelProps, canOperate: panelProps.enterprise.canEdit && !panelProps.readOnly,
    canExport: panelProps.enterprise.canExport, executeAllowed: panelProps.executeAllowed, readRunAllowed: panelProps.readRunAllowed, requestKey: () => "contract-stable-key-001" });
  return { ...composition, c: composition.controller, props: panelProps, calls, deliveries };
}
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const html = f => renderToStaticMarkup(React.createElement(MarketingPlanGenerationView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

const compatibleSelection = () => ({ ...wire(selection), plan: { ...wire(selection.plan), sourceRevision: 12, sourceIsCurrent: false,
  taskCompatibility: { currentRevision: 14, contentUnchanged: true } } });
const currentTask = () => ({ ...wire(task), revision: 14 });
function boundAtRevision(detail, revision) {
  return { ...wire(detail), generation: { ...wire(detail.generation), sourceRevision: revision, sourceIsCurrent: revision === 14 },
    planBinding: { ...wire(detail.planBinding), sourceRevision: revision } };
}

test("B43 new generation binds task 14 and original plan 12/digest; old binding 12 remains historical and unchanged", async () => {
  const chosen = compatibleSelection(), current = currentTask(), old = boundAtRevision(saved(), 12), next = boundAtRevision(saved(), 14);
  assert.equal(validateSavedPlanSelection(chosen, current), chosen);
  assert.equal(validatePlanGenerationBinding(old.planBinding, old.generation, current), old.planBinding, "old exact history is readable");
  assert.equal(matchesSelection(old.planBinding, chosen), false); assert.equal(matchesSelection(next.planBinding, chosen), true);
  for (const patch of [{ enterpriseId: "other" }, { recordId: "other" }, { taskDigest: "f".repeat(64) }, { planRevision: 99 }]) {
    assert.equal(matchesSelection({ ...next.planBinding, ...patch }, chosen), false);
  }
  const before = wire(old), f = fixture({ detail: next, list: false, props: { task: current, selection: chosen } });
  await f.c.start(); await f.c.generate(); const call = f.calls.find(c => c[0] === "submit");
  assert.equal(call[2].expectedSourceRevision, 14); assert.equal(call[2].planId, chosen.plan.planId); assert.equal(call[2].planRevision, chosen.version.revision);
  assert.equal(f.c.getSnapshot().detail.planBinding.sourceRevision, 14); assert.equal(f.c.getSnapshot().detail.planBinding.taskDigest, chosen.plan.taskDigest);
  assert.equal(chosen.plan.sourceRevision, 12); assert.equal(chosen.plan.taskDigest, selection.plan.taskDigest); assert.deepEqual(old, before);
  assert.equal(currentSavedMarketingResult(f.props, { ...f.c.getSnapshot(), listStatus: "ready" }), true);
  const history = fixture({ detail: old, props: { task: current, selection: chosen } }); await history.c.start();
  assert.deepEqual(history.c.getSnapshot().detail.planBinding, before.planBinding);
  assert.equal(currentSavedMarketingResult(history.props, history.c.getSnapshot()), undefined);
  history.c.edit("cannot edit historical copy"); await history.c.save(); assert.equal(history.calls.some(c => c[0] === "save"), false);
});

test("B43 stale/changed/absent compatibility blocks new requests and explains recovery without a permission fiction", async () => {
  for (const [compatibility, reason] of [[{ currentRevision: 14, contentUnchanged: false }, /任务内容已变化.*2.3/],
    [{ currentRevision: 13, contentUnchanged: true }, /尚未确认.*2.4.*重新载入/], [undefined, /尚未确认.*重新载入/]]) {
    const chosen = compatibleSelection();
    if (compatibility) chosen.plan.taskCompatibility = compatibility; else delete chosen.plan.taskCompatibility;
    const f = fixture({ list: false, props: { task: currentTask(), selection: chosen } }); await f.c.start();
    assert.match(html(f), reason); assert.doesNotMatch(html(f), /账号或环境.*未开放/);
    await f.c.generate(); assert.equal(f.calls.some(c => c[0] === "submit"), false);
  }
});

test("B43 composition rechecks compatible selection before save or refresh while keeping authorized history reads", async () => {
  const detail = boundAtRevision(saved(), 14), chosen = compatibleSelection();
  const f = fixture({ detail, props: { task: currentTask(), selection: chosen } }); await f.c.start();
  f.c.edit("保留当前人工输入");
  f.bindContext({ ...f.props, selection: { ...chosen, plan: { ...chosen.plan, taskCompatibility: { currentRevision: 15, contentUnchanged: true } } } });
  await f.c.save(); assert.equal(f.calls.some(c => c[0] === "save"), false); assert.equal(f.c.getSnapshot().dirty, true);
  const queued = boundAtRevision(sample, 14), g = fixture({ detail: queued, props: { task: currentTask(), selection: chosen } }); await g.c.start();
  g.bindContext({ ...g.props, selection: null }); await g.c.refresh(); assert.equal(g.calls.some(c => c[0] === "refresh"), false);
  assert.equal(g.c.getSnapshot().detail.planBinding.sourceRevision, 14);
});

test("generation entry distinguishes missing plan, dirty, busy, permission and readonly without loosening execution", async () => {
  for (const [patch, expected, canReturn] of [
    [{ selection: null }, /尚未选择.*已保存方案/, true],
    [{ selection: { ...selection, plan: { ...selection.plan, sourceIsCurrent: false } } }, /尚未确认.*重新载入方案/, true],
    [{ sourceDirty: true }, /简报有未保存输入.*保存/, true],
    [{ planDirty: true }, /方案有未保存.*保存方案/, true],
    [{ sourceBusy: true }, /正在处理.*等待/, false], [{ planBusy: true }, /正在处理.*等待/, false],
    [{ executeAllowed: false }, /没有 AI 生成权限.*联系企业管理员/, false],
    [{ readOnly: true }, /只读模式/, false],
  ]) {
    let returns = 0;
    const f = fixture({ list: false, props: { ...patch, onReturnToPlan() { returns++; } } }); await f.c.start();
    const tree = captureRender(MarketingPlanGenerationView, { props: f.props, state: f.c.getSnapshot(), controller: f.c });
    const entry = tree.props.children.find(node => node?.props?.generationBlockReason);
    assert.match(entry.props.generationBlockReason, expected); assert.ok(entry.props.executeAllowed === false || entry.props.readOnly);
    assert.equal(!!entry.props.generationAction, canReturn);
    entry.props.generationAction?.onClick(); assert.equal(returns, canReturn ? 1 : 0);
    if (patch.selection === null) assert.doesNotMatch(html(f), /没有 AI 生成权限|暂时无法生成/);
    await f.c.generate(); assert.equal(f.calls.some(call => call[0] === "submit"), false);
    assert.equal(f.calls.some(call => ["save", "refresh", "export"].includes(call[0])), false);
  }
});

test("existing saved output precedes a precise explanation inside collapsed generation settings", async () => {
  const f = fixture({ detail: saved(), props: { selection: null } }); await f.c.start();
  const page = html(f);
  const preview = page.indexOf("营销成果预览"), settings = page.indexOf("生成设置与历史刷新"), reason = page.indexOf("尚未选择当前任务可用");
  assert.ok(preview >= 0); assert.ok(preview < settings && settings < reason);
  assert.doesNotMatch(page, /暂时无法生成|没有 AI 生成权限/);
  assert.match(page, /<details class="disclosure"><summary>生成设置与历史刷新/);
  assert.equal(f.calls.some(call => ["submit", "save", "refresh"].includes(call[0])), false);
});

test("actual API producer queued/list fixtures feed binding decoder and ORIGINAL controller", async () => {
  assert.equal(validatePlanGenerationBinding(sample.planBinding, row, task), sample.planBinding);
  assert.equal(sample.planBinding.sources[0].documentId, "csource000000000000000001");
  assert.equal(sample.planBinding.sources[0].publicationId, null);
  assert.equal(validateSavedPlanSelection(selection, task), selection);
  const f = fixture(); await f.c.start();
  assert.deepEqual(f.c.getSnapshot().detail, sample);
  assert.equal(f.c.getSnapshot().detail.generation.status, "queued");
  assert.equal(f.c.getSnapshot().editor, ""); assert.equal(f.c.getSnapshot().page.total, 1);
});

test("plan-driven content resumes its bound queued run without a new submit when new execution is disabled", async () => {
  const queued = wire(sample); queued.generation.runId = "original-run-contract-1";
  const current = fixture({ detail: queued, props: { executeAllowed: false }, overrides: {
    refresh: async (...args) => { current.calls.push(["refresh", ...args]); return saved(); },
  } });
  await current.c.start(); let callback = null;
  const monitor = createMarketingGenerationMonitor(current.c, {
    context: () => ({ canOperate: true, readRunAllowed: true, sourceDirty: false, sourceBusy: false, taskRevision: task.revision }),
    visible: () => true, schedule: next => { callback = next; return next; }, cancel: () => { callback = null; }, paused: () => {},
  });
  assert.ok(callback); const refresh = callback; callback = null; refresh(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(current.c.getSnapshot().detail.generation.status, "succeeded");
  assert.equal(current.c.getSnapshot().detail.planBinding.planId, selection.plan.planId);
  assert.equal(current.calls.filter(call => call[0] === "submit").length, 0);
  assert.deepEqual(current.calls.find(call => call[0] === "refresh").slice(1, 4), [task.enterpriseId, task.id, row.id]);
  assert.equal(callback, null); monitor.dispose();
});

test("binding decoder rejects scope/version/source/hash/input-mode drift and extra fields", () => {
  for (const patch of [{ generationId: "foreign" }, { recordId: "foreign" }, { enterpriseId: "foreign" }, { sourceRevision: 99 },
    { planId: "coriginal-cuid-is-not-plan-id" }, { planId: `${selection.plan.planId}\n` }, { planRevision: 0 }, { planRevision: 1001 }, { sources: [] },
    { sources: [{ ...sample.planBinding.sources[0], publicationId: undefined }] }, { taskDigest: "raw" }, { planVersionDigest: "raw" },
    { requestDigest: undefined }, { boundAt: "yesterday" }, { inputMode: "new-runtime" }, { prompt: "internal" }]) {
    assert.throws(() => validatePlanGenerationBinding({ ...sample.planBinding, ...patch }, row, task));
  }
  for (const plan of [{ ...selection.plan, status: "running", resultRevision: 0 }, { ...selection.plan, sourceIsCurrent: false },
    { ...selection.plan, sourceRevision: task.revision + 1 }, { ...selection.plan, enterpriseId: "foreign" }]) assert.throws(() => validateSavedPlanSelection({ ...selection, plan }, task));
});

test("submit adds ONLY exact saved plan references to original request and keeps canonical generation", async () => {
  const f = fixture({ list: false }); await f.c.start(); await f.c.generate();
  const call = f.calls.find(c => c[0] === "submit");
  assert.deepEqual(call[2], { enterpriseId: task.enterpriseId, expectedSourceRevision: task.revision, requestKey: "contract-stable-key-001",
    language: "中文", planId: selection.plan.planId, planRevision: selection.version.revision });
  assert.equal(f.c.getSnapshot().detail.generation.id, row.id);
  assert.equal(f.c.getSnapshot().detail.planBinding.planId, selection.plan.planId);
  assert.doesNotMatch(JSON.stringify(call[2]), /content|sources|actor|runId|cost/);
});

test("source/plan dirty or busy and model permission block generation without an API call", async () => {
  for (const props of [{ sourceDirty: true }, { sourceBusy: true }, { planDirty: true }, { planBusy: true }, { executeAllowed: false }, { readOnly: true }]) {
    const f = fixture({ list: false, props }); await f.c.start(); await f.c.generate();
    assert.equal(f.calls.filter(c => c[0] === "submit").length, 0);
  }
  const f = fixture({ list: false, props: { selection: null } }); await f.c.start(); await f.c.generate(); assert.equal(f.calls.some(c => c[0] === "submit"), false);
});

test("uncertain transport uses original request key and exact saved binding on retry", async () => {
  let attempts = 0; const bodies = [];
  const f = fixture({ list: false, overrides: { submitFromPlan: async (_id, body) => { bodies.push(wire(body)); if (++attempts === 1) throw { status: 503 }; return wire(sample); } } });
  await f.c.start(); await f.c.generate(); assert.equal(f.c.getSnapshot().uncertainRequest, true);
  await f.c.generate(); assert.deepEqual(bodies[0], bodies[1]); assert.equal(f.c.getSnapshot().detail.generation.id, row.id);
});

test("manual immutable review uses original expectedResultRevision and preserves old version", async () => {
  const original = saved(), before = wire(original.versions[0]), f = fixture({ detail: original }); await f.c.start();
  f.c.edit("人工审阅的新文案"); await f.c.save();
  assert.equal(f.calls.find(c => c[0] === "save")[3].expectedResultRevision, 1);
  assert.deepEqual(f.c.getSnapshot().detail.versions.find(v => v.revision === 1), before);
  assert.equal(f.c.getSnapshot().detail.versions[0].origin, "edited"); assert.equal(f.c.getSnapshot().detail.generation.resultRevision, 2);
  assert.equal(f.c.getSnapshot().dirty, false);
});

test("409 and transient save failures retain original editor and immutable history", async () => {
  for (const status of [409, 503]) {
    const original = saved(), f = fixture({ detail: original, overrides: { save: async () => { throw { status }; } } }); await f.c.start();
    f.c.edit("尚未保存的人工输入"); await f.c.save();
    assert.equal(f.c.getSnapshot().editor, "尚未保存的人工输入"); assert.equal(f.c.getSnapshot().dirty, true);
    assert.deepEqual(f.c.getSnapshot().detail, original); assert.equal(f.c.getSnapshot().conflict, status === 409);
  }
});

test("history reload asks before replacing dirty input; failed confirmed load preserves it", async () => {
  let failing = false;
  const f = fixture({ detail: saved(), overrides: { detail: async () => { if (failing) throw { status: 503 }; return saved(); } } }); await f.c.start();
  f.c.edit("保留审阅输入"); await f.c.reloadDetail(); assert.equal(f.c.getSnapshot().pendingSelection, row.id);
  f.c.cancelSelection(); assert.equal(f.c.getSnapshot().editor, "保留审阅输入");
  await f.c.reloadDetail(); failing = true; await f.c.confirmSelection(); assert.equal(f.c.getSnapshot().editor, "保留审阅输入");
  assert.equal(f.c.getSnapshot().dirty, true);
});

test("source withdrawal denial clears derived text/history and does not deliver export", async () => {
  const f = fixture({ detail: saved(), overrides: { exportVersion: async () => { throw { status: 403 }; } } }); await f.c.start();
  f.c.edit("私有来源的未保存输入"); await f.c.exportSelected();
  assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().editor, ""); assert.equal(f.c.getSnapshot().page.total, 0);
  assert.equal(f.deliveries.length, 0);
});

test("same original generation cannot be rebound by a later response", async () => {
  const original = saved(), f = fixture({ detail: original, overrides: { save: async () => ({ ...saved(2, "edited"), planBinding: { ...sample.planBinding, requestDigest: "e".repeat(64) } }) } });
  await f.c.start(); f.c.edit("edited"); await f.c.save();
  assert.equal(f.c.getSnapshot().conflict, true); assert.equal(f.c.getSnapshot().editor, "edited"); assert.deepEqual(f.c.getSnapshot().detail, original);
});

test("export uses original selected saved version and unchanged one-use fence receipt", async () => {
  const detail = saved(), payload = exported(detail), deliveries = [], fence = new SideEffectFence(); fence.activate();
  const calls = [];
  const api = createMarketingPlanGenerationApi(async (path, options) => {
    calls.push([path, options]);
    if (path.includes("/export?")) return payload;
    return path.includes(`/${row.id}?`) ? detail : page(detail);
  }, fence, value => deliveries.push(value));
  const f = fixture({ detail, overrides: api }); await f.c.start(); f.c.edit("不导出的未保存输入"); await f.c.exportSelected();
  assert.equal(deliveries[0], payload); assert.equal(deliveries[0].version.text, detail.versions[0].text);
  assert.equal(f.c.getSnapshot().editor, "不导出的未保存输入");
  assert.throws(() => api.deliverExport(payload), /cancelled/i); assert.throws(() => api.deliverExport(wire(payload)), /cancelled/i);
  assert.match(calls.find(c => c[0].includes("/export?"))[0], /\/versions\/1\/export\?enterpriseId=/);
});

test("identity fence and AbortSignal reject late responses and stale 401 cannot revoke a new session", async () => {
  for (const lateFailure of [false, true]) {
    const response = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createMarketingPlanGenerationApi(() => response.promise, fence, undefined, () => denied++);
    const pending = api.detail(task.enterpriseId, task.id, row.id); fence.invalidate(); fence.activate();
    if (lateFailure) response.reject({ status: 401 }); else response.resolve(sample);
    await assert.rejects(pending, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const response = deferred(), fence = new SideEffectFence(); fence.activate(); const abort = new AbortController();
  const api = createMarketingPlanGenerationApi(() => response.promise, fence), pending = api.detail(task.enterpriseId, task.id, row.id, abort.signal);
  abort.abort(); response.resolve(sample); await assert.rejects(pending, e => e.name === "AbortError");
});

test("disposed original controller discards a late detail response after task/identity change", async () => {
  const response = deferred(), f = fixture({ overrides: { detail: () => response.promise } });
  const pending = f.c.start(); await new Promise(resolve => setImmediate(resolve)); f.c.dispose(); response.resolve(sample); await pending;
  assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().page.total, 0);
});

test("native SDK envelope path preserves credentials/no-store and narrow route DTO", async t => {
  const calls = [], sdk = createClientApi(() => "http://localhost:3656/api");
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]); return new Response(JSON.stringify({ success: true, data: sample, message: "ok" }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const fence = new SideEffectFence(); fence.activate(); const api = createMarketingPlanGenerationApi(sdk, fence);
  assert.deepEqual(await api.submitFromPlan(task.id, producer.PLAN_GENERATION_SUBMIT_SAMPLE), sample);
  assert.match(calls[0][0], /\/api\/client\/plugins\/ai-itrade\/marketing-tasks\/[^/]+\/plan-generations$/);
  assert.equal(calls[0][1].credentials, "include"); assert.equal(calls[0][1].cache, "no-store"); assert.equal(calls[0][1].method, "POST");
});

test("controlled view uses production queued binding and ORIGINAL review/history/export UI", async () => {
  const queued = fixture(); await queued.c.start(); const queuedHtml = html(queued);
  for (const text of ["本次文案依据", "当前文案来源", "来源版本 2", "等待执行", "刷新生成状态"]) assert.ok(queuedHtml.includes(text), text);
  for (const hidden of [row.id, selection.plan.planId, "csource000000000000000001", "不可变来源绑定", "请求摘要", "Prompt"]) assert.ok(!queuedHtml.includes(hidden), hidden);
  assert.doesNotMatch(queuedHtml, /<textarea|自动发布|确认批准/);
  const reviewed = fixture({ detail: saved() }); await reviewed.c.start(); const reviewedHtml = html(reviewed);
  for (const text of ["保存审阅为新版本", "查看结果版本", "导出文案", "生成历史"]) assert.ok(reviewedHtml.includes(text), text);
  assert.match(renderToStaticMarkup(React.createElement(MarketingPlanGenerationPanel, { ...queued.props, sessionKey: "" })), /请先保存/);
  const noSelection = fixture({ props: { selection: null } }); await noSelection.c.start();
  assert.match(html(noSelection), /当前文案来源|生成历史/, "authorized original history remains available without a current plan selection");
  const css = readFileSync(new URL("./panel.module.css", import.meta.url), "utf8");
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css, /max-width: 640px/); assert.match(css, /overflow-wrap: anywhere/);
});
