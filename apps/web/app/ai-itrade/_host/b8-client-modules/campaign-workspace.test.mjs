import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { renderWithHooks } from "../../_components/business-overview/test-render.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createCampaignSourcesController } = require("./campaign-sources-state.ts");
const { CampaignWorkspaceContents, CampaignWorkspaceView, CampaignSourcesView } = require("./campaign-workspace-contents.tsx");
const { createCampaignController, campaignSourceKey } = require("../../_components/campaign-workbench/campaign-state.ts");
const { CampaignWorkbench, CampaignWorkbenchView } = require("../../_components/campaign-workbench/campaign-workbench.tsx");
const { createMarketingTasksApi } = require("../../_components/marketing-workbench/marketing-tasks-api.ts");
const { createMarketingGenerationApi } = require("../../_components/marketing-workbench/marketing-generation-api.ts");
const { SideEffectFence } = require("../side-effect-fence.ts");

const time = "2026-11-28T00:00:00Z";
const draft = () => ({ enterpriseId: "enterprise-A", product: "合成工业设备", markets: ["东南亚"], countries: ["印度尼西亚"], languages: ["中文"], goal: "获取潜在客户询盘" });
const task = (id = "task-A", patch = {}) => ({ id, enterpriseId: "enterprise-A", ownerMemberId: "member-A", revision: 3,
  draft: draft(), step: 3, createdAt: time, updatedAt: time, synthetic: true, ...patch });
const generation = (id = "generation-A", patch = {}) => ({ id, recordId: "task-A", enterpriseId: "enterprise-A", sourceRevision: 1, sourceIsCurrent: false,
  language: "中文", status: "succeeded", resultRevision: 2, requestedByCurrentMember: false, runId: "run-A", promptVersion: "itrade-marketing-copy/v1",
  errorCode: null, createdAt: time, updatedAt: time, ...patch });
const version = (revision = 1, patch = {}) => ({ revision, text: `已保存文案 v${revision}`, origin: revision === 1 ? "generated" : "edited",
  actorMemberId: "member-B", runId: "run-A", promptVersion: "itrade-marketing-copy/v1", createdAt: time, ...patch });
const detail = (row = generation(), versions = [version(2), version(1)]) => ({ generation: row, versions });
const page = (items, number = 1, total = items.length) => ({ items, page: number, pageSize: 20, total });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
const deniedWrite = () => { throw new Error("selection must never write, generate, refresh a run or export"); };
function fixture(overrides = {}, options = {}) {
  const calls = [];
  const wrap = (port, methods) => Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => {
    calls.push({ port, name, args }); return fn(...args);
  }]));
  const tasksApi = wrap("tasks", { list: async (_e, number) => page([task()], number), detail: async (_e, id) => task(id),
    create: deniedWrite, update: deniedWrite, versions: deniedWrite, exportSnapshot: deniedWrite, ...overrides.tasks });
  const generationApi = wrap("generation", { list: async (_e, recordId, number) => page([generation("generation-A", { recordId })], number),
    detail: async (_e, recordId, id) => detail(generation(id, { recordId })),
    submit: deniedWrite, refresh: deniedWrite, save: deniedWrite, exportVersion: deniedWrite, ...overrides.generations });
  const enterprise = { id: "enterprise-A", name: "授权企业 A", synthetic: true, ...options.enterprise };
  const api = { list: async (_e, number) => page([], number), detail: deniedWrite, create: deniedWrite, update: deniedWrite, versions: deniedWrite };
  const props = { enterprise, identityKey: "session-A", permissions: { view: true, operate: true }, api, tasksApi, generationApi, ...options.props };
  const controller = createCampaignSourcesController({ enterprise, canView: props.permissions.view, tasksApi, generationApi, taskScope: props.taskScope });
  return { controller, calls, props, tasksApi, generationApi };
}
const view = f => renderWithHooks(CampaignSourcesView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller });
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
function text(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return text(node.props?.children);
}
const button = (f, label) => nodes(view(f), node => node.type === "button" && text(node) === label)[0];
const html = f => renderToStaticMarkup(React.createElement(CampaignSourcesView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));
async function select(f, revision = 1) {
  await f.controller.start(); await f.controller.chooseTask("task-A"); await f.controller.chooseGeneration("generation-A");
  f.controller.selectRevision(revision); f.controller.useSelectedVersion();
}
const workbenchProps = f => nodes(CampaignWorkspaceView({ props: f.props, state: f.controller.getSnapshot(), controller: f.controller }), node => node.type === CampaignWorkbench)[0].props;

test("real API contract substitutes use only current enterprise list/detail ports and explicitly select saved historical text", async () => {
  const calls = [];
  const clientApi = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("marketing-tasks?")) return page([task()]);
    if (url.includes("marketing-tasks/task-A?")) return task();
    if (url.includes("/requests/generation-A?")) return detail();
    if (url.includes("marketing-generation/task-A?")) return page([generation()]);
    throw new Error("unexpected contract request");
  };
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const tasksApi = createMarketingTasksApi(clientApi);
  const generationApi = createMarketingGenerationApi(clientApi, fence, () => { denied++; });
  const c = createCampaignSourcesController({ enterprise: { id: "enterprise-A", synthetic: false }, canView: true, tasksApi, generationApi });
  await c.start(); assert.deepEqual(c.getSnapshot().sources, []); assert.equal(calls.length, 1);
  await c.chooseTask("task-A"); assert.deepEqual(c.getSnapshot().sources, []);
  await c.chooseGeneration("generation-A"); c.useSelectedVersion(); assert.deepEqual(c.getSnapshot().sources, []);
  c.selectRevision(1); c.useSelectedVersion();
  assert.deepEqual(c.getSnapshot().sources, [{ taskId: "task-A", generationId: "generation-A", resultRevision: 1,
    label: "合成工业设备 · 中文 · 输入 v1", text: "已保存文案 v1", synthetic: true }]);
  assert.deepEqual(calls.map(call => call.url), [
    "/client/plugins/ai-itrade/marketing-tasks?enterpriseId=enterprise-A&page=1&pageSize=20",
    "/client/plugins/ai-itrade/marketing-tasks/task-A?enterpriseId=enterprise-A",
    "/client/plugins/ai-itrade/marketing-generation/task-A?enterpriseId=enterprise-A&page=1&pageSize=20",
    "/client/plugins/ai-itrade/marketing-generation/task-A/requests/generation-A?enterpriseId=enterprise-A",
  ]);
  assert.ok(calls.every(call => call.init.signal instanceof AbortSignal && !call.init.method && !call.init.body));
  assert.equal(denied, 0);
});

test("both lists expose real pages, next/previous controls and a task beyond page one", async () => {
  const f = fixture({ tasks: {
    list: async (_e, number) => page([task(number === 1 ? "task-A" : "task-B")], number, 21),
  }, generations: {
    list: async (_e, recordId, number) => page([generation(number === 1 ? "generation-A" : "generation-B", { recordId })], number, 21),
  } });
  await f.controller.start();
  assert.equal(button(f, "上一页任务").props.disabled, true); assert.equal(button(f, "下一页任务").props.disabled, false);
  button(f, "下一页任务").props.onClick(); await tick();
  assert.equal(f.controller.getSnapshot().tasks.page, 2); assert.equal(button(f, "下一页任务").props.disabled, true);
  await f.controller.chooseTask("task-A"); assert.equal(f.calls.filter(call => call.name === "detail").length, 0, "off-page ids cannot bypass the authorized list");
  await f.controller.chooseTask("task-B");
  assert.equal(button(f, "下一页生成").props.disabled, false);
  button(f, "下一页生成").props.onClick(); await tick();
  assert.equal(f.controller.getSnapshot().generations.page, 2);
  await f.controller.chooseGeneration("generation-B"); f.controller.selectRevision(2); f.controller.useSelectedVersion();
  assert.equal(f.controller.getSnapshot().sources[0].taskId, "task-B");
  assert.equal(f.controller.getSnapshot().sources[0].generationId, "generation-B");
  assert.match(html(f), /第 2 页 · 共 21 条/);
  const listCalls = f.calls.filter(call => call.name === "list");
  assert.deepEqual(listCalls.map(call => call.args.slice(0, -1)), [["enterprise-A", 1, 20], ["enterprise-A", 2, 20], ["enterprise-A", "task-B", 1], ["enterprise-A", "task-B", 2]]);
  button(f, "上一页生成").props.onClick(); await tick(); assert.equal(f.controller.getSnapshot().generations.page, 1);
});

test("saved versions are explicit, deduplicated and keep original input revision and synthetic provenance", async () => {
  const f = fixture(); await select(f, 1);
  assert.equal(f.controller.getSnapshot().detail.generation.sourceIsCurrent, false);
  assert.match(html(f), /仍归原输入版本/);
  const selectNode = nodes(view(f), node => node.type === "select")[0];
  selectNode.props.onChange({ currentTarget: { value: "2" } });
  button(f, "将此保存版本加入草稿来源").props.onClick();
  button(f, "将此保存版本加入草稿来源").props.onClick();
  assert.deepEqual(f.controller.getSnapshot().sources.map(value => [value.resultRevision, value.text]), [[1, version(1).text], [2, version(2).text]]);
  f.controller.selectRevision(999); assert.equal(f.controller.getSnapshot().selectedRevision, 2);
  assert.equal(f.calls.filter(call => !["list", "detail"].includes(call.name)).length, 0);
  const enterpriseSynthetic = fixture({ tasks: { detail: async () => task("task-A", { synthetic: false }) } });
  await select(enterpriseSynthetic); assert.equal(enterpriseSynthetic.controller.getSnapshot().sources[0].synthetic, true);
});

test("changing selection and source failures preserve the workbench instance, dirty copy and original binding until explicit choice", async () => {
  let fail = false;
  const f = fixture({ generations: { detail: async () => { if (fail) throw new Error("SECRET server error"); return detail(); } } });
  await select(f, 1);
  const firstProps = workbenchProps(f);
  const campaign = createCampaignController({ api: f.props.api, enterpriseId: f.props.enterprise.id, sources: firstProps.sources, canView: true, canOperate: true });
  campaign.edit("body", "必须保留的人工文案");
  f.controller.selectRevision(2); f.controller.useSelectedVersion(); campaign.setSources(workbenchProps(f).sources);
  assert.equal(campaign.getSnapshot().sourceKey, campaignSourceKey(firstProps.sources[0]));
  assert.equal(campaign.getSnapshot().editor.body, "必须保留的人工文案");
  const before = structuredClone(f.controller.getSnapshot()); fail = true; await f.controller.chooseGeneration("generation-A");
  assert.deepEqual(f.controller.getSnapshot().sources, before.sources); assert.deepEqual(f.controller.getSnapshot().detail, before.detail);
  assert.match(html(f), /重试来源读取/); assert.ok(!html(f).includes("SECRET"));
  assert.equal(renderWithHooks(CampaignWorkbench, firstProps).key, renderWithHooks(CampaignWorkbench, workbenchProps(f)).key);
  assert.equal(workbenchProps(f).sourceStatus, "error");
  fail = false; button(f, "重试来源读取").props.onClick(); await tick(); assert.equal(f.controller.getSnapshot().error, null);
  campaign.selectSource(campaignSourceKey(f.controller.getSnapshot().sources[1]));
  assert.equal(campaign.getSnapshot().editor.body, "必须保留的人工文案");
  assert.match(campaign.getSnapshot().notice, /当前人工文案已保留/);
});

test("assembled historical source creates through the original campaign owner and explicit copy retains manual text", async () => {
  const f = fixture(); await select(f, 1); const writes = [];
  const api = { ...f.props.api, create: async body => {
    writes.push(body);
    return { campaign: { id: "campaign-A", enterpriseId: body.enterpriseId, taskId: body.taskId, generationId: body.generationId,
      resultRevision: body.resultRevision, sourceTaskRevision: 1, revision: 1, status: "draft", heading: body.template.heading,
      synthetic: true, createdByMemberId: "member-A", createdAt: time, updatedAt: time }, template: body.template, sourceText: version(body.resultRevision).text };
  } };
  f.props.api = api;
  const props = workbenchProps(f);
  assert.equal(props.api, api); assert.equal(props.identityKey, f.props.identityKey); assert.equal(props.enterprise, f.props.enterprise);
  const c = createCampaignController({ api: props.api, enterpriseId: props.enterprise.id, sources: props.sources,
    canView: props.permissions.view, canOperate: props.permissions.operate, requestKey: () => "original-idempotency-key" });
  await c.create();
  assert.equal(writes[0].resultRevision, 1); assert.equal(writes[0].template.body, version(1).text);
  assert.equal(writes[0].idempotencyKey, "original-idempotency-key"); assert.equal(c.getSnapshot().detail.campaign.sourceTaskRevision, 1);
  c.edit("body", "另建时保留人工文案");
  f.controller.selectRevision(2); f.controller.useSelectedVersion(); c.setSources(workbenchProps(f).sources);
  c.selectSource(campaignSourceKey(f.controller.getSnapshot().sources[1]));
  assert.equal(c.getSnapshot().detail.campaign.resultRevision, 1, "saved activity keeps its original source tuple");
  c.copyToNewDraft(); c.selectSource(campaignSourceKey(f.controller.getSnapshot().sources[1])); await c.create();
  assert.equal(writes[1].resultRevision, 2); assert.equal(writes[1].template.body, "另建时保留人工文案");
});

test("task/detail/generation/page failures are atomic, retryable and retain already chosen sources", async () => {
  for (const phase of ["tasks", "task", "generations", "detail"]) {
    let fail = false;
    const error = Object.assign(new Error("SECRET"), { status: 503 });
    const f = fixture({ tasks: {
      list: async (_e, n) => { if (fail && phase === "tasks") throw error; return page([task()], n); },
      detail: async () => { if (fail && phase === "task") throw error; return task(); },
    }, generations: {
      list: async (_e, _t, n) => { if (fail && phase === "generations") throw error; return page([generation()], n); },
      detail: async () => { if (fail && phase === "detail") throw error; return detail(); },
    } });
    await select(f); const before = structuredClone(f.controller.getSnapshot()); fail = true;
    const operation = { tasks: () => f.controller.loadTasks(), task: () => f.controller.chooseTask("task-A"),
      generations: () => f.controller.loadGenerations(), detail: () => f.controller.chooseGeneration("generation-A") };
    await operation[phase]();
    const after = f.controller.getSnapshot();
    assert.deepEqual(after.sources, before.sources); assert.deepEqual(after.task, before.task); assert.deepEqual(after.detail, before.detail);
    assert.deepEqual(after.tasks, before.tasks); assert.deepEqual(after.generations, before.generations); assert.ok(after.error);
    fail = false; await f.controller.retry(); assert.equal(f.controller.getSnapshot().error, null);
  }
});

test("empty, queued, running, failed and unsaved results never fabricate a source", async () => {
  const empty = fixture({ tasks: { list: async () => page([]) } }); await empty.controller.start();
  assert.match(html(empty), /本页没有已保存任务/); assert.deepEqual(empty.controller.getSnapshot().sources, []);
  const noGenerations = fixture({ generations: { list: async () => page([]) } });
  await noGenerations.controller.start(); await noGenerations.controller.chooseTask("task-A");
  assert.match(html(noGenerations), /本页没有生成记录/);
  for (const status of ["queued", "running", "failed"]) {
    const row = generation("generation-A", { status, resultRevision: 0, runId: status === "queued" ? null : "run-A", errorCode: status === "failed" ? "MODEL_FAILED" : null });
    const f = fixture({ generations: { list: async () => page([row]), detail: async () => detail(row, []) } });
    await select(f); assert.deepEqual(f.controller.getSnapshot().sources, []); assert.equal(f.controller.getSnapshot().error, null);
    assert.match(html(f), /没有可用的成功保存结果/); assert.equal(button(f, "将此保存版本加入草稿来源"), undefined);
  }
  const unsaved = fixture({ generations: { detail: async () => detail(generation(), []) } });
  await select(unsaved); assert.deepEqual(unsaved.controller.getSnapshot().sources, []); assert.ok(unsaved.controller.getSnapshot().error);
});

test("malformed, foreign and unbound API results cannot become sources", async () => {
  const cases = [
    { tasks: { list: async () => page([task("task-A", { enterpriseId: "enterprise-B" })]) } },
    { tasks: { detail: async () => task("other-id") } },
    { generations: { list: async () => page([generation("generation-A", { recordId: "other-task" })]) } },
    { generations: { detail: async () => detail(generation("foreign-id")) } },
    { generations: { detail: async () => detail(generation("generation-A", { enterpriseId: "enterprise-B" })) } },
    { generations: { detail: async () => detail(generation(), [version(1), version(1)]) } },
    { generations: { detail: async () => detail(generation(), [version(2), version(1, { runId: "foreign-run" })]) } },
    { generations: { detail: async () => detail(generation(), [version(2), version(1, { text: "" })]) } },
    { generations: { detail: async () => detail(generation(), [version(2), version(1, { origin: "edited" })]) } },
  ];
  for (const overrides of cases) {
    const f = fixture(overrides); await select(f);
    assert.deepEqual(f.controller.getSnapshot().sources, []); assert.ok(f.controller.getSnapshot().error);
  }
});

test("root ports own 401/403 handling; cancellation is retryable without being relabeled as a denial", async () => {
  for (const status of [401, 403]) {
    let denied = 0;
    const f = fixture();
    const fence = new SideEffectFence(); fence.activate();
    const generationApi = createMarketingGenerationApi(async () => { throw { status }; }, fence, () => { denied++; });
    f.controller.setPorts(f.tasksApi, generationApi); await tick();
    await f.controller.chooseTask("task-A");
    assert.equal(denied, 1); assert.deepEqual(f.controller.getSnapshot().sources, []); assert.match(html(f), /重新核验/);
  }
  const f = fixture({ generations: { detail: async () => { throw new DOMException("do not expose", "AbortError"); } } });
  await select(f); assert.match(f.controller.getSnapshot().error, /读取已取消/);
  assert.doesNotMatch(f.controller.getSnapshot().error, /权限|登录|401|403/); assert.deepEqual(f.controller.getSnapshot().sources, []);
});

test("a late denied generation read cannot invalidate the newly activated root identity fence", async () => {
  const pending = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const f = fixture();
  const generationApi = createMarketingGenerationApi(() => pending.promise, fence, () => { denied++; });
  f.controller.setPorts(f.tasksApi, generationApi); await tick();
  const operation = f.controller.chooseTask("task-A"); await tick();
  f.controller.dispose(); fence.invalidate(); fence.activate(); pending.reject({ status: 403 }); await operation;
  assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  assert.equal(f.controller.getSnapshot().error, null); assert.deepEqual(f.controller.getSnapshot().sources, []);
});

test("view denial performs no reads; read-only inspection never enables campaign writes or disabled lifecycle actions", async () => {
  const denied = fixture({}, { props: { permissions: { view: false, operate: false } } });
  await denied.controller.start(); await denied.controller.loadTasks(); await denied.controller.chooseTask("task-A");
  denied.controller.selectRevision(1); denied.controller.useSelectedVersion();
  assert.deepEqual(denied.calls, []); assert.doesNotMatch(html(denied), /合成工业设备/);
  const f = fixture({}, { props: { permissions: { view: true, operate: false } } }); await select(f);
  const props = workbenchProps(f), c = createCampaignController({ api: props.api, enterpriseId: props.enterprise.id, sources: props.sources, canView: true, canOperate: false });
  c.edit("body", "not allowed"); await c.create(); assert.equal(c.getSnapshot().editor.body, version(1).text);
  const campaignView = renderWithHooks(CampaignWorkbenchView, { props, state: c.getSnapshot(), controller: c });
  assert.equal(nodes(campaignView, node => node.type === "button" && text(node) === "创建活动草稿")[0].props.disabled, true);
  for (const label of ["提交审核", "发布", "撤回", "导出"]) assert.equal(nodes(campaignView, node => node.type === "button" && text(node) === label).length, 0);
  assert.match(html(f), /当前为只读/); assert.equal(f.calls.some(call => !["list", "detail"].includes(call.name)), false);
});

test("marketing step four narrows source selection through original detail API and rejects changed task versions", async () => {
  const f = fixture({}, { props: { taskScope: { id: "task-A", revision: 3 } } });
  await f.controller.start();
  assert.equal(f.controller.getSnapshot().task.id, "task-A");
  assert.equal(f.calls.some(call => call.port === "tasks" && call.name === "list"), false);
  assert.deepEqual(f.controller.getSnapshot().tasks.items.map(row => row.id), ["task-A"]);
  const before = f.calls.length; await f.controller.chooseTask("task-B"); assert.equal(f.calls.length, before);
  const stale = fixture({}, { props: { taskScope: { id: "task-A", revision: 2 } } });
  await stale.controller.start(); assert.ok(stale.controller.getSnapshot().error);
  assert.deepEqual(stale.controller.getSnapshot().sources, []);
  assert.equal(stale.calls.some(call => call.port === "generation"), false);
});

test("identity/enterprise/session reset keys change while operate permissions and source selection keep the editor mounted", async () => {
  const f = fixture(); const first = CampaignWorkspaceContents(f.props);
  for (const patch of [{ identityKey: "session-B" }, { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }]) {
    assert.notEqual(first.key, CampaignWorkspaceContents({ ...f.props, ...patch }).key);
  }
  assert.equal(first.key, CampaignWorkspaceContents({ ...f.props, permissions: { view: true, operate: false } }).key);
  await select(f); assert.equal(first.key, CampaignWorkspaceContents(f.props).key);
  f.controller.setView(false); assert.deepEqual(f.controller.getSnapshot().sources, []); assert.equal(f.controller.getSnapshot().task, null);
  f.controller.setView(true); await tick(); assert.equal(f.controller.getSnapshot().tasksLoaded, true);
});

test("every request phase is aborted and stale successes/denials are dropped across dispose and StrictMode restart", async () => {
  for (const phase of ["tasks", "task", "generations", "detail"]) {
    for (const reject of [false, true]) {
      let hold = false; const pending = deferred();
      const f = fixture({ tasks: {
        list: async (_e, n) => hold && phase === "tasks" ? pending.promise : page([task()], n),
        detail: async () => hold && phase === "task" ? pending.promise : task(),
      }, generations: {
        list: async (_e, _t, n) => hold && phase === "generations" ? pending.promise : page([generation()], n),
        detail: async () => hold && phase === "detail" ? pending.promise : detail(),
      } });
      await select(f); hold = true;
      const operation = { tasks: () => f.controller.loadTasks(), task: () => f.controller.chooseTask("task-A"),
        generations: () => f.controller.loadGenerations(), detail: () => f.controller.chooseGeneration("generation-A") }[phase]();
      const signal = f.calls.at(-1).args.at(-1); f.controller.dispose(); assert.equal(signal.aborted, true);
      hold = false; await f.controller.start();
      if (reject) pending.reject({ status: 401 });
      else pending.resolve({ tasks: page([task()]), task: task(), generations: page([generation()]), detail: detail() }[phase]);
      await operation;
      const state = f.controller.getSnapshot();
      assert.equal(state.error, null); assert.equal(state.pending, null); assert.equal(state.task, null);
      assert.deepEqual(state.sources, []); assert.equal(state.tasksLoaded, true);
    }
  }
});

test("view loss and port replacement clear source receipts and cancel old responses without altering campaign props identity", async () => {
  const pending = deferred(); let hold = false;
  const f = fixture({ generations: { detail: async () => hold ? pending.promise : detail() } }); await select(f);
  const oldKey = CampaignWorkspaceContents(f.props).key;
  hold = true; const old = f.controller.chooseGeneration("generation-A"); const signal = f.calls.at(-1).args.at(-1);
  f.controller.setView(false); assert.equal(signal.aborted, true); assert.deepEqual(f.controller.getSnapshot().sources, []);
  pending.resolve(detail()); await old; assert.equal(f.controller.getSnapshot().detail, null);
  const replacement = fixture(); f.controller.setPorts(replacement.tasksApi, replacement.generationApi);
  assert.equal(CampaignWorkspaceContents(f.props).key, oldKey); assert.equal(replacement.calls.length, 0);
});

test("React selection controls have native keyboard semantics, names, busy/retry states and escaped saved copy", async () => {
  const f = fixture({ generations: { detail: async () => detail(generation(), [version(2), version(1, { text: "<img src=x onerror=alert(1)>" })]) } });
  await select(f);
  for (const node of nodes(view(f), node => node.type === "button")) assert.equal(node.props.type, "button");
  const tree = view(f), selectNode = nodes(tree, node => node.type === "select")[0];
  assert.ok(nodes(tree, node => node.type === "label").some(label => nodes(label, node => node === selectNode).length));
  assert.ok(nodes(view(f), node => node.props?.["aria-label"] === "所选文案预览").length);
  assert.ok(nodes(view(f), node => node.type === "nav" && node.props["aria-label"] === "来源任务分页").length);
  assert.ok(nodes(view(f), node => node.type === "nav" && node.props["aria-label"] === "来源生成记录分页").length);
  assert.ok(nodes(view(f), node => node.type === "button" && node.props["aria-pressed"] === true).length);
  assert.match(html(f), /&lt;img/); assert.ok(!html(f).includes("<img")); assert.match(html(f), /role="status"/);
  assert.doesNotMatch(html(f).replace(/<[^>]*>/g, ""), /task-A|generation-A|run-A|Prompt/);
  const pending = deferred(), loading = fixture({ tasks: { list: () => pending.promise } }); const operation = loading.controller.start();
  assert.equal(view(loading).props["aria-busy"], true); assert.equal(button(loading, "刷新任务").props.disabled, true);
  pending.resolve(page([])); await operation; assert.equal(view(loading).props["aria-busy"], false);
});
