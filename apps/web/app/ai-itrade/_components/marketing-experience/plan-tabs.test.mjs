import { captureRender } from "./locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { PLAN_TABS, MarketingPlanTabs, planTabPanel, MarketingPlanTabActions } = require("./plan-tabs.tsx");
const { MarketingConversationView } = require("./conversation.tsx");
const { MarketingPlanView } = require("../marketing-plan/panel.tsx");
const { createMarketingPlanController } = require("../marketing-plan/state.ts");
const { MARKETING_PLAN_DETAIL_SAMPLE: detail, MARKETING_PLAN_PAGE_SAMPLE: history, MARKETING_PLAN_SOURCES_SAMPLE: sources } = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts");
const draft = { enterpriseId: detail.plan.enterpriseId, product: "合成产品", markets: ["欧洲"], countries: ["德国"], languages: ["中文"], goal: "产品推广", outputMode: "content",
  brief: { version: "marketing-brief/v1", audience: "客户对象", sellingPoints: "待核对卖点", channels: ["wechat"], conversation: [] } };
const task = { id: detail.plan.recordId, enterpriseId: draft.enterpriseId, revision: detail.plan.sourceRevision, draft, step: 2 };
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}

test("four local tabs expose stable controls/panels and hide every inactive block without removing it", () => {
  const navigation = { id: "local-plan", active: "answers", onChange() {} };
  const markup = renderToStaticMarkup(React.createElement(MarketingPlanTabs, { navigation }));
  assert.equal((markup.match(/role="tab"/g) ?? []).length, 4);
  assert.equal((markup.match(/aria-selected="true"/g) ?? []).length, 1);
  for (const tab of PLAN_TABS) {
    const panel = planTabPanel(navigation, tab.id);
    assert.equal(panel.role, "tabpanel"); assert.equal(panel.hidden, tab.id !== "answers");
    assert.match(markup, new RegExp(`aria-controls="${panel.id}"`));
    assert.equal(panel["aria-labelledby"], `local-plan-tab-${tab.id}`);
  }
});

test("completion and previous/next controls only select a local tab; the explicit save stays separate", () => {
  let current = draft, active = "answers", writes = 0;
  const navigation = { id: "local-plan", active, onChange(tab) { active = tab; } };
  const props = { draft: current, disabled: false, saved: false, saving: false, onChange(value) { current = value; },
    onSave() { writes++; }, onEditBasics() {}, activeQuestion: 3, onActiveQuestionChange() {}, navigation };
  nodes(captureRender(MarketingConversationView, props), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  assert.equal(active, "brief"); assert.equal(writes, 0); assert.equal(current.brief.conversation[0].field, "outputMode");
  const before = structuredClone(current);
  for (const tab of PLAN_TABS) {
    const actions = captureRender(MarketingPlanTabActions, { navigation, tab: tab.id });
    for (const button of nodes(actions, node => node.type === "button")) button.props.onClick();
  }
  assert.equal(writes, 0); assert.deepEqual(current, before);
});

test("tab-only rebind keeps the original controller, source selection, dirty editor and exact saved version", async () => {
  const calls = [];
  const api = { list: async () => { calls.push("list"); return history; }, sourceCandidates: async () => { calls.push("sources"); return sources; },
    detail: async () => { calls.push("detail"); return detail; } };
  const props = { api, task, sessionKey: "synthetic-session", enterprise: { id: task.enterpriseId, canEdit: true, canExport: true },
    rights: { canView: true, canOperate: true, canExecute: true, canExport: true, canReadRun: true }, sourceDirty: false };
  const controller = createMarketingPlanController(props); await controller.start();
  controller.selectSource(controller.getSnapshot().candidates.items[0], true);
  controller.editItem("contentThemes", 0, "尚未保存的主题输入");
  const before = controller.getSnapshot(), requests = [...calls];
  assert.equal(before.dirty, true);
  for (const tab of PLAN_TABS) {
    const next = { ...props, navigation: { id: "local-plan", active: tab.id, onChange() {} } };
    assert.equal(controller.bind(next), false);
    const view = captureRender(MarketingPlanView, { props: next, state: controller.getSnapshot(), controller });
    const panels = nodes(view, node => node.props?.role === "tabpanel");
    assert.equal(panels.length, 2); assert.equal(panels.filter(node => !node.props.hidden).length, ["sources", "review"].includes(tab.id) ? 1 : 0);
    assert.equal(controller.getSnapshot(), before);
  }
  assert.deepEqual(calls, requests); assert.equal(before.selectedSources.length, 1);
  assert.equal(before.editor.contentThemes[0], "尚未保存的主题输入"); assert.equal(before.selectedRevision, detail.versions[0].revision);
  controller.dispose();
});
