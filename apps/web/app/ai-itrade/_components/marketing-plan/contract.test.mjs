import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { MarketingPlanPanel, MarketingPlanView } = require("./panel.tsx");
const { createMarketingPlanController, planAutoRefreshEligible, planGenerationBlockReason } = require("./state.ts");
const { createMarketingPlanApi } = require("./api.ts");
const { validatePlanSource, validatePlanSummary, validatePlanDetail, validatePlanContent, validatePlanPage, validatePlanExport, planFailure, sourceKey } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { createClientApi } = require("../../../../../../packages/sdk/dist/index.cjs");
// After root precision integration the local production files are required. Child-only validation explicitly points at C, read-only.
const producerRoot = process.env.MARKETING_PLAN_PRODUCER_ROOT ?? fileURLToPath(new URL("../../../../../../", import.meta.url));
const producer = resolve(producerRoot, "apps/api/src/plugins/ai-itrade/marketing-plan");
const samples = require(resolve(producer, "contract-sample.ts"));
const { serializeMarketingPlan, serializeMarketingPlanVersion } = require(resolve(producer, "serializer.ts"));
const wire = value => JSON.parse(JSON.stringify(value));
const sample = samples.MARKETING_PLAN_DETAIL_SAMPLE, row = sample.plan;
const scope = { enterpriseId: row.enterpriseId, recordId: row.recordId, taskRevision: row.sourceRevision };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function stored(patch = {}) {
  return { id: row.planId, projectId: "project-1", workspaceId: "workspace-1", enterpriseId: row.enterpriseId, recordId: row.recordId,
    requesterMemberId: sample.versions[0].actorMemberId, sourceRevision: row.sourceRevision, taskDigest: row.taskDigest, sources: wire(row.sources),
    runId: row.runId, traceId: row.traceId, status: row.status, resultRevision: row.resultRevision, failure: row.failure,
    outcomeUncertain: row.outcomeUncertain, createdAt: row.createdAt, updatedAt: row.updatedAt, ...patch };
}
const summary = patch => serializeMarketingPlan(stored(patch), sample.versions[0].actorMemberId, row.sourceRevision,
  { canOperate: true, canExport: true, canExecute: true });
function savedDetail(content = sample.versions[0].content, revision = 2) {
  const plan = summary({ resultRevision: revision });
  const versions = [serializeMarketingPlanVersion({ ...wire(sample.versions[0]), revision, content: wire(content), origin: "edited" }), ...wire(sample.versions)];
  return { plan, versions };
}
const exported = (detail = sample, revision = 1) => ({ format: "ai-itrade-marketing-plan/v1", exportedAt: row.updatedAt, plan: wire(detail.plan),
  version: wire(detail.versions.find(v => v.revision === revision)) });
function fixture(overrides = {}, patch = {}) {
  const calls = [], deliveries = [];
  const api = {
    list: async (...args) => { calls.push(["list", ...args]); return wire(samples.MARKETING_PLAN_PAGE_SAMPLE); },
    sourceCandidates: async (...args) => { calls.push(["sources", ...args]); return wire(samples.MARKETING_PLAN_SOURCES_SAMPLE); },
    detail: async (...args) => { calls.push(["detail", ...args]); return wire(sample); },
    submit: async (...args) => { calls.push(["submit", ...args]); return wire(sample); },
    refresh: async (...args) => { calls.push(["refresh", ...args]); return wire(sample); },
    save: async (...args) => { calls.push(["save", ...args]); return savedDetail(args[2].content); },
    exportVersion: async (...args) => { calls.push(["export", ...args]); return exported(); },
    deliverExport: value => deliveries.push(value), ...overrides,
  };
  const props = { api, sessionKey: "member-session-1", enterprise: { id: row.enterpriseId, name: "合成企业", canEdit: true, canExport: true },
    task: { id: row.recordId, enterpriseId: row.enterpriseId, ownerMemberId: sample.versions[0].actorMemberId, revision: row.sourceRevision,
      draft: { enterpriseId: row.enterpriseId, product: "模块化设备", markets: ["欧洲"], countries: ["德国"], languages: ["英语"], goal: "品牌传播" },
      step: 2, synthetic: true, createdAt: row.createdAt, updatedAt: row.updatedAt },
    rights: { canView: true, canOperate: true, canExport: true, canExecute: true, canReadRun: true }, sourceDirty: false, sourceBusy: false,
    requestKey: () => "stable-contract-request-0001", ...patch };
  const c = createMarketingPlanController(props);
  return { props, api, c, calls, deliveries };
}
const html = f => renderToStaticMarkup(React.createElement(MarketingPlanView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
const { planMatchesSavedTask } = require("./eligibility.ts");

test("B43 compatibility is optional, exact-scope and conservative; immutable source and digest remain original", () => {
  const task = { ...fixture().props.task, revision: 14 };
  const original = { ...wire(row), sourceRevision: 12, sourceIsCurrent: false };
  const compatible = { ...original, taskCompatibility: { currentRevision: 14, contentUnchanged: true } };
  const before = wire(compatible);
  assert.equal(validatePlanSummary(compatible, { ...scope, taskRevision: 14 }), compatible);
  assert.equal(planMatchesSavedTask(compatible, task), true);
  assert.equal(planMatchesSavedTask(original, task), false, "missing compatibility cannot enable historical plans");
  assert.equal(planMatchesSavedTask(row, fixture().props.task), true, "old exact responses still work");
  for (const patch of [{ currentRevision: 13, contentUnchanged: true }, { currentRevision: 15, contentUnchanged: true },
    { currentRevision: 14, contentUnchanged: false }]) assert.equal(planMatchesSavedTask({ ...compatible, taskCompatibility: patch }, task), false);
  for (const patch of [{ id: "other-task" }, { enterpriseId: "other-enterprise" }]) assert.equal(planMatchesSavedTask(compatible, { ...task, ...patch }), false);
  for (const taskCompatibility of [null, {}, { currentRevision: 0, contentUnchanged: true }, { currentRevision: 14, contentUnchanged: "true" },
    { currentRevision: 14, contentUnchanged: true, extra: true }]) assert.throws(() => validatePlanSummary({ ...compatible, taskCompatibility }, scope));
  assert.deepEqual(compatible, before); assert.equal(compatible.sourceRevision, 12); assert.equal(compatible.taskDigest, row.taskDigest);
});

test("B43 source 12/current 14 plan continues and edits with the original plan CAS, never a replacement model request", async () => {
  const detail = { ...wire(sample), plan: { ...wire(row), sourceRevision: 12, sourceIsCurrent: false,
    taskCompatibility: { currentRevision: 14, contentUnchanged: true } } };
  const f = fixture({ detail: async () => wire(detail), save: async (...args) => {
    f.calls.push(["save", ...args]);
    return { ...savedDetail(args[2].content), plan: { ...detail.plan, resultRevision: 2 } };
  } }, { task: { ...fixture().props.task, revision: 14 }, onContinueToContent() {} });
  await f.c.start(); const page = html(f);
  assert.match(page, /任务内容未变，可沿用现有方案/); assert.match(page, /确认方案，进入成果预览/);
  assert.doesNotMatch(page, /任务内容已变化|仅可查看与授权导出|账号或环境/);
  assert.match(page, /原方案来源任务版本 12.*当前已保存任务版本 14/);
  assert.equal(f.c.canEdit(), true); f.c.editItem("nextSteps", 0, "核对后安排访谈"); await f.c.save();
  assert.equal(f.calls.find(call => call[0] === "save")[3].expectedRevision, 1);
  assert.equal(f.c.getSnapshot().detail.plan.sourceRevision, 12); assert.equal(f.c.getSnapshot().detail.plan.taskDigest, row.taskDigest);
  assert.equal(f.c.getSnapshot().selectedRevision, 2); assert.equal(f.calls.some(call => call[0] === "submit"), false);
});

test("B43 changed or stale compatibility rejects edits and continuation with a precise remedy", async () => {
  for (const [compatibility, reason] of [[{ currentRevision: 14, contentUnchanged: false }, /任务内容已变化.*2.3/],
    [{ currentRevision: 13, contentUnchanged: true }, /尚未确认.*重新载入方案/], [undefined, /尚未确认.*重新载入方案/]]) {
    const plan = { ...wire(row), sourceRevision: 12, sourceIsCurrent: false,
      ...(compatibility ? { taskCompatibility: compatibility } : {}) };
    const f = fixture({ detail: async () => ({ ...wire(sample), plan }) }, { task: { ...fixture().props.task, revision: 14 } });
    await f.c.start(); f.c.editItem("nextSteps", 0, "must not apply"); await f.c.save();
    assert.equal(f.c.getSnapshot().dirty, false); assert.match(html(f), reason);
    assert.doesNotMatch(html(f), /确认方案，进入成果预览|账号或环境/);
    assert.equal(f.calls.some(call => ["save", "submit", "refresh"].includes(call[0])), false);
  }
});

test("B43 compatible pending plan reconciles only its original Run and keeps dirty, requester and permission fences", async () => {
  const plan = { ...summary({ status: "running", resultRevision: 0 }), sourceRevision: 12, sourceIsCurrent: false,
    taskCompatibility: { currentRevision: 14, contentUnchanged: true } };
  const f = fixture({ detail: async () => ({ plan, versions: [] }), refresh: async (...args) => {
    f.calls.push(["refresh", ...args]); return { ...wire(sample), plan: { ...wire(row), sourceRevision: 12, sourceIsCurrent: false, taskCompatibility: plan.taskCompatibility } };
  } }, { task: { ...fixture().props.task, revision: 14 } });
  await f.c.start(); const state = f.c.getSnapshot(); assert.equal(planAutoRefreshEligible(f.props, state), true);
  assert.match(planGenerationBlockReason(f.props, state), /正在生成/);
  for (const patch of [{ sourceDirty: true }, { sourceBusy: true }, { readOnly: true }, { rights: { ...f.props.rights, canReadRun: false } }]) {
    assert.equal(planAutoRefreshEligible({ ...f.props, ...patch }, state), false);
  }
  await f.c.refresh(); assert.equal(f.calls.filter(call => call[0] === "refresh").length, 1);
  assert.equal(f.calls.some(call => call[0] === "submit"), false);
});

test("B43 compatible plans cannot cross identity, enterprise, task or permission bindings on a late save", async () => {
  const detail = { ...wire(sample), plan: { ...wire(row), sourceRevision: 12, sourceIsCurrent: false,
    taskCompatibility: { currentRevision: 14, contentUnchanged: true } } };
  for (const patch of [{ sessionKey: "new-identity" }, { enterprise: { id: "foreign", canEdit: true, canExport: true } },
    { task: { ...fixture().props.task, revision: 15 } }, { rights: { canView: false } }]) {
    const wait = deferred(), f = fixture({ detail: async () => wire(detail), save: async () => wait.promise }, { task: { ...fixture().props.task, revision: 14 } });
    await f.c.start(); f.c.editItem("nextSteps", 0, "private late input"); const pending = f.c.save();
    const next = { ...f.props, ...patch }, markup = renderToStaticMarkup(React.createElement(MarketingPlanView, { props: next, state: f.c.getSnapshot(), controller: f.c }));
    assert.doesNotMatch(markup, /private late input|模块化设备/); f.c.bind(next);
    wait.resolve({ ...savedDetail(), plan: { ...detail.plan, resultRevision: 2 } }); await pending;
    assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().editor, null); assert.equal(f.c.getSnapshot().denied, false);
  }
});

test("unbound requests show explicit recovery with no fake queue animation; recovery uses the same saved plan", async () => {
  const unbound = { plan: summary({ status: "queued", resultRevision: 0, runId: null, traceId: null }), versions: [] };
  const f = fixture({ detail: async () => wire(unbound) }); await f.c.start();
  const rendered = html(f);
  assert.match(rendered, /本次生成需要恢复/); assert.match(rendered, /恢复此方案请求（可能产生费用）/);
  assert.match(rendered, /待恢复生成/); assert.doesNotMatch(rendered, /已排队，等待处理|role="progressbar"/);
  assert.equal(planAutoRefreshEligible(f.props, f.c.getSnapshot()), false);
  const originalCalls = f.calls.filter(c => c[0] === "submit").length;
  await f.c.refresh();
  const refresh = f.calls.find(c => c[0] === "refresh"); assert.equal(refresh[2], row.recordId); assert.equal(refresh[3], row.planId);
  assert.equal(f.calls.filter(c => c[0] === "submit").length, originalCalls);
  assert.equal(f.c.getSnapshot().detail.plan.status, "succeeded");
});

test("only correctly typed admission codes explain the actual remedy without exposing upstream details", () => {
  for (const [status, code, text] of [[429, "MODEL_REQUEST_LIMIT_REACHED", /次数.*累计上限/], [429, "MODEL_BUDGET_EXHAUSTED", /预算不足/],
    [503, "MODEL_CONTEXT_LIMIT", /模型.*长度/], [503, "MARKETING_PLAN_MODEL_UNAVAILABLE", /连接或模型配置/]]) {
    const reason = planFailure({ status, code, message: "PRIVATE provider" }); assert.match(reason, text); assert.doesNotMatch(reason, /PRIVATE/);
  }
  assert.doesNotMatch(planFailure({ status: 503, code: "MODEL_REQUEST_LIMIT_REACHED" }), /次数.*累计上限/);
  assert.match(planFailure({ status: 429, code: "UNKNOWN" }), /暂时限流/);
});

test("automatic reconciliation is bounded to a bound current own Run, never an uncertain or unbound submit", async () => {
  const queued = { plan: summary({ status: "queued", resultRevision: 0 }), versions: [] };
  const f = fixture({ detail: async () => wire(queued) }); await f.c.start();
  const s = f.c.getSnapshot(); assert.equal(planAutoRefreshEligible(f.props, s), true);
  for (const patch of [{ runId: null }, { outcomeUncertain: true }, { sourceIsCurrent: false }, { requestedByCurrentMember: false }, { sourceRevision: row.sourceRevision + 1 }]) {
    assert.equal(planAutoRefreshEligible(f.props, { ...s, detail: { ...queued, plan: { ...queued.plan, ...patch } } }), false);
  }
  for (const patch of [{ dirty: true }, { pending: "refresh" }, { denied: true }, { conflict: true }, { statusChecksPaused: true }, { error: "unavailable" }]) assert.equal(planAutoRefreshEligible(f.props, { ...s, ...patch }), false);
  await f.c.refresh(); assert.equal(f.c.getSnapshot().detail.plan.status, "succeeded");
  assert.equal(f.calls.filter(x => x[0] === "refresh").length, 1); assert.equal(f.calls.filter(x => x[0] === "submit").length, 0);
});

test("generation checklist explains every disabled gate and never treats source authorization as a new approval", async () => {
  const f = fixture(); await f.c.start();
  const state = f.c.getSnapshot();
  assert.match(planGenerationBlockReason(f.props, state), /勾选 1–3 份/);
  for (const [props, patch, expected] of [
    [{ sourceDirty: true }, {}, /保存任务/], [{ sourceBusy: true }, {}, /保存或切换/],
    [{ readOnly: true }, {}, /只读/], [{ rights: { ...f.props.rights, canExecute: false } }, {}, /AI 生成权限/],
    [{}, { pending: "submit" }, /正在生成/], [{}, { pendingSelection: "original-plan" }, /保留当前输入/],
    [{}, { denied: true }, /访问资格/], [{}, { dirty: true }, /未保存/], [{}, { conflict: true }, /冲突/],
    [{}, { candidates: { ...state.candidates, total: 0, items: [] } }, /RAG 知识检索/],
    [{}, { sourceStatus: "error" }, /刷新资料列表/],
  ]) assert.match(planGenerationBlockReason({ ...f.props, ...props }, { ...state, ...patch }), expected);
  const page = html(f); assert.match(page, /当前任务可用 · 已保存方案版本 1/);
  assert.match(page, /任务内容未变，可沿用现有方案/); assert.match(page, /确认方案，进入成果预览/);
  assert.match(page, /aria-describedby="plan-generation-reason"/);
  assert.match(page, /enterprise-knowledge\?enterpriseId=/);
  assert.equal(f.calls.filter(x => x[0] === "submit").length, 0);
});

test("vertical plan flow reports only a current saved usable result; dirty, busy and historical views never claim readiness", async () => {
  const f = fixture(); await f.c.start(); const state = f.c.getSnapshot();
  const render = (props = {}, patch = {}) => renderToStaticMarkup(React.createElement(MarketingPlanView, { props: { ...f.props, ...props }, state: { ...state, ...patch }, controller: f.c }));
  const page = render();
  assert.ok(page.indexOf("2.3") < page.indexOf("2.4"));
  assert.ok(page.indexOf('aria-label="方案内容与版本"') < page.indexOf('aria-label="方案请求历史"'), "DOM and keyboard order agree with the visual sequence");
  for (const [props, patch] of [[{ sourceDirty: true }, {}], [{ sourceBusy: true }, {}], [{}, { dirty: true }], [{}, { pending: "save" }],
    [{}, { conflict: true }], [{}, { denied: true }], [{}, { pendingSelection: "another-plan" }],
    [{}, { detail: { ...state.detail, plan: { ...state.detail.plan, sourceIsCurrent: false, sourceRevision: 1 } } }]]) {
    assert.doesNotMatch(render(props, patch), /当前任务可用|当前任务已有可用方案/);
  }
  assert.match(render({}, { dirty: true }), /方案有未保存修改/);
  assert.match(render({}, { pending: "save" }), /正在保存方案…/);
  assert.deepEqual(f.calls.map(call => call[0]), ["list", "sources", "detail"], "viewing workflow status never writes or invokes AI");
});

test("old queued task revision does not deadlock a current explicit request, unknown remains guarded", async () => {
  const stale = { plan: summary({ status: "queued", resultRevision: 0 }), versions: [] };
  const f = fixture({ detail: async () => wire(stale), submit: async (...args) => {
    f.calls.push(["submit", ...args]); return wire({ ...sample, plan: { ...row, sourceRevision: f.props.task.revision } });
  } }, { task: { ...fixture().props.task, revision: row.sourceRevision + 1 } });
  await f.c.start(); f.c.selectSource(f.c.getSnapshot().candidates.items[0], true);
  const state = f.c.getSnapshot();
  assert.equal(planGenerationBlockReason(f.props, state), null);
  assert.match(planGenerationBlockReason(f.props, { ...state, detail: { ...stale, plan: { ...stale.plan, outcomeUncertain: true } } }), /结果尚未确认/);
  assert.match(planGenerationBlockReason(f.props, { ...state, detail: { ...stale, plan: { ...stale.plan, sourceRevision: f.props.task.revision } } }), /等待执行/);
  await f.c.generate();
  assert.equal(f.calls.filter(x => x[0] === "submit").length, 1);
  assert.equal(f.calls.find(x => x[0] === "submit")[2].expectedSourceRevision, f.props.task.revision);
  assert.equal(stale.plan.status, "queued", "Old request stays unchanged");
});

test("real C production serializers feed frontend decoders for detail, list, source page, exact nulls and export", () => {
  assert.equal(validatePlanDetail(sample, scope), sample);
  assert.equal(validatePlanPage(samples.MARKETING_PLAN_PAGE_SAMPLE, 1, v => validatePlanSummary(v, scope)), samples.MARKETING_PLAN_PAGE_SAMPLE);
  assert.equal(validatePlanPage(samples.MARKETING_PLAN_SOURCES_SAMPLE, 1, validatePlanSource), samples.MARKETING_PLAN_SOURCES_SAMPLE);
  const value = exported(); assert.equal(validatePlanExport(value, scope, row.planId, 1), value, "original fence receipt identity");
  assert.equal(value.plan.sources[0].publicationId, null); assert.equal(value.plan.sources[0].fileId, null);
  assert.equal(value.plan.sources[0].fileChecksum, null); assert.equal(value.plan.sources[0].parserVersion, null);
  assert.equal(validatePlanContent(samples.MARKETING_PLAN_SAVE_SAMPLE.content, row.sources), samples.MARKETING_PLAN_SAVE_SAMPLE.content);
  assert.equal(samples.MARKETING_PLAN_SUBMIT_SAMPLE.expectedSourceRevision, row.sourceRevision);
  assert.doesNotMatch(JSON.stringify(sample), /internal-not-serialized|bindingDigest|idempotencyKey/);
});

test("empty/page/detail and exact producer status, failure and capability variants", () => {
  for (const page of [1, 2, 10000]) assert.equal(validatePlanPage({ items: [], total: 0, page, pageSize: 20 }, page, validatePlanSource).items.length, 0);
  for (const status of ["queued", "running", "failed"]) {
    const plan = summary({ status, resultRevision: 0, runId: status === "queued" ? null : row.runId, traceId: null, failure: status === "failed" ? "MODEL_FAILED" : null });
    assert.equal(validatePlanDetail({ plan, versions: [] }, scope).plan.status, status);
  }
  for (const failure of ["MODEL_FAILED", "MODEL_REFUSED", "MODEL_OUTPUT_INVALID"]) assert.equal(validatePlanSummary(summary({ status: "failed", resultRevision: 0, failure }), scope).failure, failure);
  const unknown = summary({ status: "running", resultRevision: 0, traceId: null, outcomeUncertain: true });
  assert.equal(validatePlanDetail({ plan: unknown, versions: [] }, scope).plan.outcomeUncertain, true);
  const currentDenied = serializeMarketingPlan(stored(), "different-member", row.sourceRevision + 1, { canOperate: false, canExport: false, canExecute: false });
  assert.deepEqual(validatePlanSummary(currentDenied, { ...scope, taskRevision: row.sourceRevision + 1 }).capabilities, { canRefresh: false, canEdit: false, canExport: false });
  const many = Array.from({ length: 20 }, (_, i) => summary({ id: `original-plan-${i}` }));
  assert.equal(validatePlanPage({ items: many, total: 21, page: 1, pageSize: 20 }, 1, v => validatePlanSummary(v, scope)).items.length, 20);
  assert.equal(validatePlanPage({ items: [row], total: 21, page: 2, pageSize: 20 }, 2, v => validatePlanSummary(v, scope)).items.length, 1);
  // A host task may be stale: the producer's current-source flag and capabilities remain authoritative.
  assert.equal(validatePlanSummary({ ...row, sourceIsCurrent: false }, scope).sourceIsCurrent, false);
});

test("malformed pages, IDs, enums, nullable values, scope and UTF-16 evidence never enter state", () => {
  for (const patch of [{ planId: "../foreign" }, { planId: "id\n" }, { enterpriseId: "foreign" }, { recordId: "foreign" }, { sourceRevision: 0 },
    { status: "unknown" }, { failure: "raw-provider-error" }, { runId: undefined }, { traceId: undefined }, { sourceIsCurrent: "false" },
    { outcomeUncertain: "true" }, { resultRevision: 0 }, { promptVersion: "itrade-marketing-copy/v1" }, { createdAt: "yesterday" },
    { capabilities: { canEdit: true } }, { unsafeInternal: "secret" }]) assert.throws(() => validatePlanSummary({ ...row, ...patch }, scope));
  for (const bad of [[], { ...samples.MARKETING_PLAN_PAGE_SAMPLE, page: 2 }, { ...samples.MARKETING_PLAN_PAGE_SAMPLE, total: 21 },
    { ...samples.MARKETING_PLAN_PAGE_SAMPLE, pageSize: 100 }, { ...samples.MARKETING_PLAN_PAGE_SAMPLE, items: [row, row], total: 2 }]) {
    assert.throws(() => validatePlanPage(bad, 1, v => validatePlanSummary(v, scope)));
  }
  for (const patch of [{ kind: "all" }, { documentId: "foreign" }, { publicationId: undefined }, { fileId: undefined }, { contentSha256: "bad" },
    { kind: "shared", publicationId: null }, { pages: [{ page: 1, start: 5, end: 2 }] }, { content: "accidental source body" }]) assert.throws(() => validatePlanSource({ ...row.sources[0], ...patch }));
  assert.throws(() => validatePlanDetail({ ...sample, versions: [] }, scope));
  assert.throws(() => validatePlanDetail({ ...savedDetail(), versions: [...savedDetail().versions].reverse() }, scope));
  for (const observation of [{ ...sample.versions[0].content.observations[0], sourceRevision: 99 },
    { ...sample.versions[0].content.observations[0], end: 99 }, { ...sample.versions[0].content.observations[0], quote: "\ud800" }]) {
    assert.throws(() => validatePlanContent({ ...sample.versions[0].content, observations: [observation] }, row.sources));
  }
  assert.throws(() => validatePlanContent({ ...sample.versions[0].content, toVerify: ["😀".repeat(151)] }, row.sources));
  assert.equal(validatePlanContent({ ...sample.versions[0].content, toVerify: ["😀".repeat(150)] }, row.sources).toVerify[0].length, 300);
  assert.throws(() => validatePlanExport(exported(), scope, row.planId, 2));
});

test("original SDK unwraps producer envelope, preserves cookies/signal and exact route/body methods", async () => {
  const old = globalThis.fetch, calls = [], fence = new SideEffectFence(); fence.activate();
  globalThis.fetch = async (url, init) => { calls.push([url, init]); return new Response(JSON.stringify({ success: true, data: wire(sample), message: "ok" }), { status: 200 }); };
  try {
    const transport = createClientApi(() => "https://contract.invalid/api");
    const api = createMarketingPlanApi(transport, fence), abort = new AbortController();
    const value = await api.detail(row.enterpriseId, row.recordId, row.planId, abort.signal);
    validatePlanDetail(value, scope); assert.equal(calls[0][1].credentials, "include"); assert.equal(calls[0][1].cache, "no-store"); assert.equal(calls[0][1].signal, abort.signal);
    assert.equal(new URL(calls[0][0]).pathname, `/api/client/plugins/ai-itrade/marketing-tasks/${row.recordId}/plans/${row.planId}`);
    await api.sourceCandidates(row.enterpriseId, row.recordId, 2); await api.list(row.enterpriseId, row.recordId, 1);
    await api.submit(row.recordId, samples.MARKETING_PLAN_SUBMIT_SAMPLE); await api.refresh(row.enterpriseId, row.recordId, row.planId);
    await api.save(row.recordId, row.planId, samples.MARKETING_PLAN_SAVE_SAMPLE); await api.exportVersion(row.enterpriseId, row.recordId, row.planId, 1);
    assert.match(calls[1][0], /\/plans\/sources\?enterpriseId=.*&page=2&pageSize=20$/);
    assert.match(calls[2][0], /\/plans\?enterpriseId=.*&page=1&pageSize=20$/);
    assert.equal(calls[3][1].method, "POST"); assert.deepEqual(JSON.parse(calls[3][1].body), samples.MARKETING_PLAN_SUBMIT_SAMPLE);
    assert.match(calls[4][0], /\/refresh$/); assert.deepEqual(JSON.parse(calls[4][1].body), { enterpriseId: row.enterpriseId });
    assert.match(calls[5][0], /\/versions$/); assert.equal(calls[5][1].method, "POST"); assert.deepEqual(JSON.parse(calls[5][1].body), samples.MARKETING_PLAN_SAVE_SAMPLE);
    assert.match(calls[6][0], /\/versions\/1\/export\?enterpriseId=/);
  } finally { globalThis.fetch = old; }
});

test("original errors retain bounded status/code and never expose raw envelopes; current denial calls host once", async () => {
  const old = globalThis.fetch;
  try {
    for (const status of [400, 401, 403, 404, 409, 503]) {
      const fence = new SideEffectFence(); fence.activate(); let denied = 0;
      globalThis.fetch = async () => new Response(JSON.stringify({ success: false, message: "private raw provider failure", correlationId: "cid-original" }),
        { status, headers: { "x-aij-error-code": "VERSION_CONFLICT" } });
      const api = createMarketingPlanApi(createClientApi(() => "https://contract.invalid/api"), fence, undefined, () => denied++);
      await assert.rejects(api.list(row.enterpriseId, row.recordId, 1), e => e.status === status && e.code === "VERSION_CONFLICT" && !planFailure(e).includes("private"));
      assert.equal(denied, [401, 403].includes(status) ? 1 : 0);
    }
  } finally { globalThis.fetch = old; }
});

test("load only reads original history/candidates/detail and never auto-generates, refreshes Run or exports", async () => {
  const f = fixture(); await f.c.start();
  assert.deepEqual(f.calls.map(c => c[0]), ["list", "sources", "detail"]);
  assert.equal(f.c.getSnapshot().selectedRevision, 1); assert.equal(f.c.getSnapshot().dirty, false);
  assert.equal(f.c.getSnapshot().selectedSources.length, 0);
  assert.match(html(f), /资料版本/); assert.doesNotMatch(html(f), /UTF-16|SHA256|<dt>Run|<dt>Trace|<dt>Prompt/); assert.match(html(f), /待核实缺口/); assert.match(html(f), /受众假设/);
  assert.match(html(f), /人工审阅不代表发布批准/); assert.match(html(f), /载入旧版本不会保存新版本/);
});

test("missing API, identity, enterprise, task and rights disables all calls; readonly preserves authorized reads", async () => {
  for (const patch of [{ api: null }, { sessionKey: "" }, { enterprise: null }, { task: null }, { rights: {} }]) {
    const f = fixture({}, patch); await f.c.start(); await f.c.generate(); await f.c.save(); await f.c.exportSelected();
    assert.equal(f.calls.length, 0); assert.match(renderToStaticMarkup(React.createElement(MarketingPlanPanel, f.props)), /disabled/);
  }
  const f = fixture({}, { readOnly: true }); await f.c.start();
  f.c.selectSource(f.c.getSnapshot().candidates.items[0], true); await f.c.generate(); f.c.editObservation(0, "forbidden");
  assert.equal(f.c.getSnapshot().dirty, false); assert.equal(f.calls.length, 3); assert.match(html(f), /只读模式/);
});

test("selects 1..3 authorized exact source versions, prevents duplicate original docs and never manufactures IDs", async () => {
  const sources = [1, 2, 3, 4].map(i => ({ ...wire(row.sources[0]), sourceId: `original-cuid-${i}`, documentId: `original-cuid-${i}`, sourceRevision: i,
    ...(i === 4 ? { kind: "shared", publicationId: "original-publication-cuid-4" } : {}) }));
  const f = fixture({ sourceCandidates: async () => ({ items: sources, total: 4, page: 1, pageSize: 20 }) }); await f.c.start();
  f.c.selectSource({ ...sources[0] }, true); assert.equal(f.c.getSnapshot().selectedSources.length, 0, "only current candidate object is selectable");
  sources.forEach(s => f.c.selectSource(s, true)); assert.equal(f.c.getSnapshot().selectedSources.length, 3);
  f.c.selectSource(sources[0], false); f.c.selectSource(sources[3], true);
  assert.equal(f.c.getSnapshot().selectedSources.length, 3); assert.equal(f.c.getSnapshot().selectedSources[2].publicationId, "original-publication-cuid-4");
  assert.equal(sourceKey(sources[0]), sourceKey({ ...sources[0] }));
});

test("ambiguous submit and cancellation retain exact source selection/body and stable requestKey for retry", async () => {
  let count = 0; const bodies = [];
  const f = fixture({ submit: async (_id, body) => { bodies.push(wire(body)); if (++count === 1) throw new Error("transport lost"); return wire(sample); } });
  await f.c.start(); f.c.selectSource(f.c.getSnapshot().candidates.items[0], true); await f.c.generate();
  assert.equal(f.c.getSnapshot().uncertainRequest, true);
  f.c.selectSource(f.c.getSnapshot().selectedSources[0], false); assert.equal(f.c.getSnapshot().selectedSources.length, 1);
  await f.c.generate(); assert.deepEqual(bodies[0], bodies[1]); assert.equal(bodies[0].requestKey, "stable-contract-request-0001");
  assert.equal(f.c.getSnapshot().uncertainRequest, false); assert.equal(f.c.getSnapshot().detail.plan.planId, row.planId);
  const wait = deferred(), g = fixture({ submit: async () => wait.promise }); await g.c.start(); g.c.selectSource(g.c.getSnapshot().candidates.items[0], true);
  const pending = g.c.generate(); g.c.cancel(); assert.equal(g.c.getSnapshot().uncertainRequest, true);
  wait.reject({ status: 401 }); await pending; assert.equal(g.c.getSnapshot().denied, false); assert.equal(g.c.getSnapshot().selectedSources.length, 1);
});

test("queued/running/unknown refresh uses only existing request and current server capability/Run rights", async () => {
  for (const unknown of [false, true]) {
    const plan = summary({ status: "running", resultRevision: 0, traceId: null, outcomeUncertain: unknown });
    const f = fixture({ detail: async () => ({ plan, versions: [] }) }); await f.c.start(); await f.c.generate();
    assert.equal(f.calls.filter(c => c[0] === "submit").length, 0);
    await f.c.refresh(); assert.equal(f.calls.filter(c => c[0] === "refresh").length, 1);
  }
  const plan = summary({ status: "queued", resultRevision: 0, runId: null, traceId: null });
  const f = fixture({ detail: async () => ({ plan, versions: [] }) }, { rights: { canView: true, canOperate: true, canExecute: true, canExport: true, canReadRun: false } });
  await f.c.start(); await f.c.refresh(); assert.equal(f.calls.filter(c => c[0] === "refresh").length, 0);
});

test("human edit only changes bounded text, immutable source evidence stays fixed and save appends expectedRevision", async () => {
  const f = fixture(); await f.c.start(); const before = wire(f.c.getSnapshot().detail);
  f.c.editObservation(0, "人工确认：资料提及模块化设备。"); f.c.editItem("toVerify", 0, "请核实经销网络。");
  f.c.addItem("nextSteps"); f.c.editItem("nextSteps", 1, "审核后安排访谈。");
  f.c.editItem("nextSteps", 1, "a".repeat(301)); assert.equal(f.c.getSnapshot().editor.nextSteps[1], "审核后安排访谈。");
  const editor = wire(f.c.getSnapshot().editor); await f.c.save();
  const save = f.calls.find(c => c[0] === "save"); assert.equal(save[3].expectedRevision, 1); assert.deepEqual(save[3].content, editor);
  assert.equal(f.c.getSnapshot().selectedRevision, 2); assert.equal(f.c.getSnapshot().dirty, false);
  assert.deepEqual(f.c.getSnapshot().detail.versions[1], before.versions[0]);
  assert.deepEqual({ ...editor.observations[0], text: before.versions[0].content.observations[0].text }, before.versions[0].content.observations[0]);
  f.c.selectRevision(1); assert.equal(f.c.getSnapshot().dirty, false); f.c.editObservation(0, "cannot edit old");
  assert.equal(f.c.getSnapshot().editor.observations[0].text, before.versions[0].content.observations[0].text);
});

test("save failure, invalid editor, cancel and 409 keep typed input and old saved version", async () => {
  for (const error of [new Error("network"), { status: 409 }]) {
    const f = fixture({ save: async () => { throw error; } }); await f.c.start(); f.c.editObservation(0, "保留此审阅输入"); await f.c.save();
    assert.equal(f.c.getSnapshot().editor.observations[0].text, "保留此审阅输入"); assert.equal(f.c.getSnapshot().detail.plan.resultRevision, 1);
    assert.equal(f.c.getSnapshot().dirty, true); assert.equal(f.c.getSnapshot().conflict, error.status === 409);
  }
  const wait = deferred(), f = fixture({ save: async () => wait.promise }); await f.c.start(); f.c.editObservation(0, "保存取消也保留");
  const pending = f.c.save(); f.c.cancel(); wait.resolve(savedDetail()); await pending;
  assert.equal(f.c.getSnapshot().editor.observations[0].text, "保存取消也保留"); assert.equal(f.c.getSnapshot().detail.plan.resultRevision, 1);
  f.c.editItem("toVerify", 0, ""); await f.c.save(); assert.match(f.c.getSnapshot().error, /非空内容/);
});

test("history/reload confirmation cancel and failed load retain editor; old version load never writes", async () => {
  const f = fixture({ detail: async () => { if (f.calls.length > 3) throw new Error("network"); return wire(sample); } });
  await f.c.start(); f.c.editObservation(0, "保留输入"); await f.c.reload(); assert.equal(f.c.getSnapshot().pendingSelection, row.planId);
  f.c.cancelSelection(); assert.equal(f.c.getSnapshot().editor.observations[0].text, "保留输入");
  await f.c.reload(); f.api.detail = async () => { throw new Error("network"); }; await f.c.confirmSelection();
  assert.equal(f.c.getSnapshot().editor.observations[0].text, "保留输入"); assert.equal(f.c.getSnapshot().dirty, true);
});

test("identity/enterprise/task revision/right/API binding changes immediately hide and clear old data and late save/export", async () => {
  for (const change of [{ sessionKey: "next-identity" }, { enterprise: { id: "enterprise-other", canEdit: true, canExport: true } },
    { task: { ...fixture().props.task, revision: row.sourceRevision + 1 } }, { rights: { canView: false } }]) {
    const wait = deferred(), f = fixture({ save: async () => wait.promise }); await f.c.start(); f.c.editObservation(0, "secret typed input");
    const pending = f.c.save(), next = { ...f.props, ...change };
    const markup = renderToStaticMarkup(React.createElement(MarketingPlanView, { props: next, state: f.c.getSnapshot(), controller: f.c }));
    assert.doesNotMatch(markup, /secret typed input|csource000000000000000001|模块化设备/);
    f.c.bind(next); wait.resolve(savedDetail()); await pending; assert.equal(f.c.getSnapshot().editor, null); assert.equal(f.c.getSnapshot().detail, null);
  }
  const wait = deferred(), f = fixture({ exportVersion: async () => wait.promise }); await f.c.start(); const pending = f.c.exportSelected();
  f.c.bind({ ...f.props, sessionKey: "other-session" }); wait.resolve(exported()); await pending; assert.equal(f.deliveries.length, 0);
});

test("original fence suppresses late success and denial; abort never fakes 401 or invalidates current identity", async () => {
  for (const failed of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createMarketingPlanApi(async () => wait.promise, fence, undefined, () => denied++);
    const pending = api.detail(row.enterpriseId, row.recordId, row.planId);
    fence.invalidate(); fence.activate(); if (failed) wait.reject({ status: 403 }); else wait.resolve(wire(sample));
    await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const abort = new AbortController(), api = createMarketingPlanApi(async () => wait.promise, fence, undefined, () => denied++);
  const pending = api.detail(row.enterpriseId, row.recordId, row.planId, abort.signal); abort.abort(); wait.reject({ status: 401 });
  await assert.rejects(pending, { name: "AbortError" }); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
});

test("selected saved version export excludes editor, consumes original one-use receipt and prevents stale download", async () => {
  const fence = new SideEffectFence(); fence.activate(); const delivered = [];
  const api = createMarketingPlanApi(async () => exported(), fence, value => delivered.push(value));
  const value = await api.exportVersion(row.enterpriseId, row.recordId, row.planId, 1);
  assert.equal(validatePlanExport(value, scope, row.planId, 1), value); api.deliverExport(value); assert.equal(delivered.length, 1);
  assert.throws(() => api.deliverExport(value), { name: "AbortError" });
  const next = await api.exportVersion(row.enterpriseId, row.recordId, row.planId, 1); fence.invalidate(); fence.activate();
  assert.throws(() => api.deliverExport(next), { name: "AbortError" });
  const f = fixture(); await f.c.start(); f.c.editObservation(0, "UNSAVED"); await f.c.exportSelected();
  assert.equal(f.deliveries.length, 1); assert.doesNotMatch(JSON.stringify(f.deliveries[0]), /UNSAVED/); assert.equal(f.calls.find(c => c[0] === "export")[4], 1);
});

test("current backend capabilities suppress edit/export/refresh and changed task state never masquerades as current", async () => {
  const denied = wire(sample); denied.plan.capabilities = { canRefresh: false, canEdit: false, canExport: false };
  const f = fixture({ detail: async () => denied }); await f.c.start(); f.c.editObservation(0, "must not apply"); await f.c.save(); await f.c.exportSelected(); await f.c.refresh();
  assert.equal(f.c.getSnapshot().dirty, false); assert.equal(f.deliveries.length, 0); assert.equal(f.calls.length, 2);
  const historical = wire(sample); historical.plan.sourceIsCurrent = false; historical.plan.capabilities.canEdit = false;
  const g = fixture({ detail: async () => historical }); await g.c.start(); g.c.editObservation(0, "must not apply");
  assert.equal(g.c.getSnapshot().detail.plan.sourceIsCurrent, false); assert.equal(g.c.getSnapshot().dirty, false); assert.match(html(g), /尚未确认.*重新载入方案/);
});

test("source-list replacement retains the selected original version; JSONB key order and export immutable bindings are checked", async () => {
  const f = fixture(); await f.c.start(); const source = f.c.getSnapshot().candidates.items[0]; f.c.selectSource(source, true);
  f.api.sourceCandidates = async () => ({ items: [{ ...source, sourceRevision: source.sourceRevision + 1 }], total: 1, page: 1, pageSize: 20 });
  await f.c.sources(); assert.equal(f.c.getSnapshot().selectedSources[0].sourceRevision, source.sourceRevision);
  await f.c.generate(); assert.equal(f.calls.find(c => c[0] === "submit")[2].sources[0].sourceRevision, source.sourceRevision);
  f.c.editObservation(0, "JSONB order remains valid");
  f.api.save = async (_id, _planId, body) => {
    const value = savedDetail(body.content), content = value.versions[0].content;
    value.versions[0].content = Object.fromEntries(Object.entries(content).reverse());
    value.versions[0].content.observations = content.observations.map(o => Object.fromEntries(Object.entries(o).reverse()));
    return value;
  };
  await f.c.save(); assert.equal(f.c.getSnapshot().selectedRevision, 2); assert.equal(f.c.getSnapshot().error, null);
  f.c.selectRevision(1); f.api.exportVersion = async () => {
    const value = exported(); value.plan.sources[0].sourceRevision++; value.version.content.observations[0].sourceRevision++;
    return value;
  };
  await f.c.exportSelected(); assert.equal(f.deliveries.length, 0); assert.ok(f.c.getSnapshot().error);
});

test("late initial read/403 and disposed export cannot restore data or revoke a replacement binding", async () => {
  for (const rejected of [false, true]) {
    const wait = deferred(), f = fixture({ list: async () => wait.promise }); const pending = f.c.start();
    f.c.bind({ ...f.props, sessionKey: "replacement" });
    if (rejected) wait.reject({ status: 403 }); else wait.resolve(wire(samples.MARKETING_PLAN_PAGE_SAMPLE));
    await pending; assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().candidates.items.length, 0);
  }
  const wait = deferred(), f = fixture({ exportVersion: async () => wait.promise }); await f.c.start(); const pending = f.c.exportSelected();
  f.c.dispose(); wait.resolve(exported()); await pending; assert.equal(f.deliveries.length, 0); assert.equal(f.c.getSnapshot().detail, null);
});

test("HTML uses escaped plain text, native keyboard controls, separate states and long quote wrapping", async () => {
  const dangerous = wire(sample); dangerous.versions[0].content.observations[0].text = "<script>alert(1)</script>";
  dangerous.versions[0].content.observations[0].quote = "<img onerror=alert(1)>"; dangerous.versions[0].content.observations[0].end = dangerous.versions[0].content.observations[0].quote.length;
  const f = fixture({ detail: async () => dangerous }); await f.c.start(); const markup = html(f);
  assert.match(markup, /&lt;script&gt;/); assert.match(markup, /&lt;img/); assert.doesNotMatch(markup, /<script|<img|contenteditable|<p[^>]*>\s*<div/i);
  assert.match(markup, /type="checkbox"/); assert.match(markup, /<select/); assert.match(markup, /<textarea/); assert.match(markup, /aria-busy="false"/);
  const css = readFileSync(new URL("plan.module.css", import.meta.url), "utf8"), originalCss = readFileSync(new URL("../marketing-workbench/marketing-workbench.module.css", import.meta.url), "utf8");
  assert.match(css, /overflow-wrap: anywhere/); assert.match(css, /max-width: 640px/); assert.match(css, /min-height: 44px/); assert.match(originalCss, /:focus-visible/);
  assert.match(originalCss, /resultLayout.*grid-template-columns: minmax\(0, 1fr\)/);
});
