import { captureRender } from "./locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const { marketingJourney } = require("./journey.ts");
const { MarketingJourneyPanel } = require("./journey-panel.tsx");
const { currentSavedMarketingResult } = require("../marketing-plan-generation/result-progress.ts");
const { MarketingTasksView } = require("../marketing-workbench/marketing-tasks-panel.tsx");
const { MarketingWorkbench } = require("../marketing-workbench/marketing-workbench.tsx");
const plan = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts").MARKETING_PLAN_DETAIL_SAMPLE;
const output = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts").PLAN_GENERATION_DETAIL_SAMPLE;
const ready = { step: 2, tab: "review", taskSaved: true, sourceDirty: false, briefReady: true, planReady: true,
  planDirty: false, copyDirty: false, pending: false, pendingReason: "", readOnly: false, canOpenPlan: true, canOpenContent: true, canNavigate: true };
const text = node => !node || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props.children);

test("B43 source 12/current 14 continues through both primary actions without a save and preserves all navigation fences", () => {
  const task = { id: plan.plan.recordId, enterpriseId: plan.plan.enterpriseId, revision: 14,
    createdAt: plan.plan.createdAt, updatedAt: plan.plan.updatedAt,
    draft: { enterpriseId: plan.plan.enterpriseId, product: "合成产品", markets: ["欧洲"], countries: ["德国"], languages: ["中文"], goal: "产品推广" } };
  const selection = { plan: { ...plan.plan, sourceRevision: 12, sourceIsCurrent: false, taskCompatibility: { currentRevision: 14, contentUnchanged: true } }, version: plan.versions[0] };
  const actions = [], props = { enterprise: { id: task.enterpriseId, canEdit: true }, sessionKey: "synthetic-session",
    state: { task, draft: task.draft, step: 2, page: { items: [task] }, versions: [], pending: null, pendingSelection: null },
    controller: { changeStep: step => actions.push(["view", step]), save() { assert.fail("Navigation cannot save"); } },
    plan: { api: {}, rights: { canView: true } }, planGeneration: { api: {} }, planNavigation: { active: "review", id: "synthetic", onChange() {} },
    planFlow: { selection, planDirty: false, planBusy: false, copyDirty: false, copyBusy: false } };
  const workbench = patch => captureRender(MarketingTasksView, { ...props, ...patch }).props.children.find(child => child?.type === MarketingWorkbench).props;
  const oldFrame = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = () => 0;
  try {
    const view = workbench(); assert.equal(view.journey.props.journey.action, "open-content"); assert.equal(view.journey.props.journey.disabled, false);
    assert.match(view.journey.props.journey.description, /可沿用现有方案/);
    const planPanel = view.planStage.props.children.find(child => child?.type === "fieldset").props.children;
    assert.equal(planPanel.props.onContinueToContent, view.onOpenContent); planPanel.props.onContinueToContent(); view.journey.props.onContinue();
    assert.deepEqual(actions, [["view", 3], ["view", 3]]); assert.equal(selection.plan.sourceRevision, 12);
    for (const taskCompatibility of [undefined, { currentRevision: 13, contentUnchanged: true }, { currentRevision: 14, contentUnchanged: false }]) {
      const stale = workbench({ planFlow: { ...props.planFlow, selection: { ...selection, plan: { ...selection.plan, taskCompatibility } } } });
      assert.equal(stale.onOpenContent, undefined); assert.doesNotMatch(stale.actionReasons.content, /账号或环境.*未开放/);
      if (taskCompatibility?.contentUnchanged === false) {
        assert.equal(stale.journey.props.journey.action, "sources"); assert.match(stale.actionReasons.content, /内容已变化.*2.3/);
      } else { assert.equal(stale.journey.props.journey.action, "review"); assert.match(stale.actionReasons.content, /重新载入方案/); }
    }
    for (const patch of [{ planDirty: true }, { copyDirty: true }, { planBusy: true }, { copyBusy: true }]) {
      assert.equal(workbench({ planFlow: { ...props.planFlow, ...patch } }).onOpenContent, undefined);
    }
    for (const state of [{ ...props.state, pending: "save" }, { ...props.state, pendingSelection: { id: "other" } },
      { ...props.state, draft: { ...task.draft, product: "未保存" } }]) assert.equal(workbench({ state }).onOpenContent, undefined);
    assert.equal(workbench({ plan: { ...props.plan, rights: { canView: false } } }).onOpenContent, undefined);
    assert.equal(workbench({ planGeneration: undefined }).onOpenContent, undefined);
    assert.match(workbench({ planGeneration: undefined }).actionReasons.content, /成果服务尚未接入/);
    assert.match(workbench({ readOnly: true }).actionReasons.content, /只读模式/);
    assert.match(workbench({ generation: { executeAllowed: false } }).actionReasons.content, /没有 AI 生成权限/);
    assert.doesNotMatch(workbench({ state: { ...props.state, step: 4 } }).journey.props.journey.progress, /成果已保存|已发布/);
  } finally { globalThis.requestAnimationFrame = oldFrame; }
});

test("2.4 distinguishes the viewed node, saved plan and next result stage; continuation is a single explicit navigation", () => {
  const journey = marketingJourney(ready), before = structuredClone(ready);
  assert.equal(journey.viewing, "2.4 确认方案"); assert.match(journey.progress, /方案已保存/);
  assert.equal(journey.action, "open-content"); assert.equal(journey.disabled, false);
  assert.match(journey.description, /不会开始生成/); assert.doesNotMatch(journey.progress, /成果已保存/);
  let navigations = 0;
  const view = captureRender(MarketingJourneyPanel, { journey, onContinue: () => navigations++ });
  const button = view.props.children[1].props.children[1];
  assert.match(text(button), /确认方案，进入成果预览/); button.props.onClick();
  assert.equal(navigations, 1); assert.deepEqual(ready, before);
});
test("local order leads from answers to brief to sources to review without calling save or generate", () => {
  for (const [tab, action] of [["answers", "brief"], ["brief", "sources"], ["sources", "review"], ["review", "open-content"]]) {
    assert.equal(marketingJourney({ ...ready, planReady: ["sources", "review"].includes(tab), tab }).action, action);
  }
  assert.equal(marketingJourney({ ...ready, planReady: false, tab: "answers", briefReady: false }).action, "answers");
  assert.equal(marketingJourney({ ...ready, planReady: false, tab: "brief", briefReady: false }).action, "answers");
  assert.equal(marketingJourney({ ...ready, tab: "answers", briefReady: false }).action, "review");
});
test("visiting step 4 never claims results or publication complete; unchecked results remain unchecked", () => {
  const value = marketingJourney({ ...ready, step: 4, planReady: false, resultReady: true });
  assert.equal(value.statuses[2], "成果待核对"); assert.equal(value.statuses[3], "发布建议");
  assert.doesNotMatch(value.progress, /成果已保存|发布成功|已发布/);
  assert.match(marketingJourney({ ...ready, step: 3 }).progress, /核对成果/);
  assert.equal(marketingJourney({ ...ready, step: 3, resultReady: true }).action, "channels");
});
test("unsaved task, plan edits and unavailable current plan direct back to the precise prerequisite", () => {
  for (const [patch, action] of [[{ sourceDirty: true }, "brief"], [{ planDirty: true, canNavigate: false }, "review"], [{ planReady: false }, "review"],
    [{ planReady: false, planContentChanged: true }, "sources"]]) {
    const value = marketingJourney({ ...ready, ...patch }); assert.equal(value.action, action); assert.doesNotMatch(value.progress, /方案已保存/);
  }
  assert.equal(marketingJourney({ ...ready, step: 3, planDirty: true, canNavigate: false }).disabled, true);
});
test("pending and cross-stage unsaved guards disable the prominent button and expose the actual reason", () => {
  for (const patch of [{ pending: true }, { canNavigate: false }, { canOpenContent: false }]) {
    const journey = marketingJourney({ ...ready, ...patch, pendingReason: "正在保存当前修改" });
    assert.equal(journey.disabled, true); assert.ok(journey.reason);
    const view = captureRender(MarketingJourneyPanel, { journey, onContinue: () => assert.fail("Blocked action executed") });
    assert.equal(view.props.children[1].props.children[1].props.onClick, undefined);
  }
  assert.match(marketingJourney({ ...ready, readOnly: true }).reason, /只读/);
});
test("result progress requires a current saved result matching the exact saved plan; stale, uncertain and dirty states never complete", () => {
  const task = { id: output.generation.recordId, enterpriseId: output.generation.enterpriseId, revision: output.generation.sourceRevision };
  const props = { task, selection: { plan: plan.plan, version: plan.versions[0] } };
  const detail = { ...structuredClone(output), generation: { ...output.generation, status: "succeeded", sourceIsCurrent: true },
    versions: [{ revision: 1, text: "合成保存文案" }] };
  const state = { listStatus: "ready", pending: null, error: null, conflict: false, dirty: false, pendingSelection: null, detail, selectedRevision: 1 };
  assert.equal(currentSavedMarketingResult(props, state), true);
  for (const patch of [{ dirty: true }, { pending: "detail" }, { error: "读取失败" }, { conflict: true }, { pendingSelection: "another" }]) {
    assert.equal(currentSavedMarketingResult(props, { ...state, ...patch }), undefined);
  }
  for (const patch of [{ sourceIsCurrent: false }, { sourceRevision: task.revision + 1 }, { enterpriseId: "other" }]) {
    assert.equal(currentSavedMarketingResult(props, { ...state, detail: { ...detail, generation: { ...detail.generation, ...patch } } }), undefined);
  }
  assert.equal(currentSavedMarketingResult(props, { ...state, detail: { ...detail, planBinding: { ...detail.planBinding, planRevision: 99 } } }), undefined);
  assert.equal(currentSavedMarketingResult(props, { ...state, detail: { ...detail, generation: { ...detail.generation, outcomeUncertain: true } } }), false);
  assert.equal(currentSavedMarketingResult(props, { ...state, detail: null, page: { total: 0 } }), false);
});

test("original host wires both 2.4 and guide continuation to navigation only, rejects historical selection and preserves dirty fences", () => {
  const task = { id: plan.plan.recordId, enterpriseId: plan.plan.enterpriseId, revision: plan.plan.sourceRevision,
    createdAt: "2026-12-05T00:00:00Z", updatedAt: "2026-12-05T00:00:00Z",
    draft: { enterpriseId: plan.plan.enterpriseId, product: "合成产品", markets: ["欧洲"], countries: ["德国"], languages: ["中文"], goal: "产品推广" } };
  const actions = [], controller = { changeStep: step => actions.push(["step", step]), save: () => assert.fail("Navigation saved data") };
  const props = { enterprise: { id: task.enterpriseId, canEdit: true }, state: { task, draft: task.draft, step: 2,
    page: { items: [task] }, versions: [], pending: null, pendingSelection: null }, controller,
    plan: { api: {}, rights: { canView: true } }, planGeneration: { api: {} }, planNavigation: { active: "review", id: "test", onChange() {} },
    planFlow: { selection: { plan: plan.plan, version: plan.versions[0] }, planDirty: false, planBusy: false, copyDirty: false, copyBusy: false } };
  const workbench = value => captureRender(MarketingTasksView, value).props.children.find(child => child?.type === MarketingWorkbench).props;
  const oldFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  try {
    const view = workbench(props); assert.equal(typeof view.onOpenContent, "function");
    view.journey.props.onContinue(); assert.deepEqual(actions, [["step", 3]]);
    for (const patch of [{ planDirty: true }, { copyDirty: true }, { planBusy: true }, { selection: { ...props.planFlow.selection, plan: { ...plan.plan, sourceIsCurrent: false } } }]) {
      assert.equal(workbench({ ...props, planFlow: { ...props.planFlow, ...patch } }).onOpenContent, undefined);
    }
    assert.equal(workbench({ ...props, state: { ...props.state, draft: { ...task.draft, product: "未保存产品" } } }).onOpenContent, undefined);
    assert.deepEqual(actions, [["step", 3]]);
  } finally { globalThis.requestAnimationFrame = oldFrame; }
});
