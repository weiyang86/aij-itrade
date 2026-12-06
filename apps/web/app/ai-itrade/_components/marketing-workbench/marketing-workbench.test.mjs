import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({
  project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
});
require.extensions[".css"] = module => {
  module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) });
};
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { MarketingWorkbench } = require("./index.ts");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { marketingJourney } = require("../marketing-experience/journey.ts");
const { marketingModel, validateMarketingDraft, requestMarketingStep, changeMarketingDraft,
  selectMarketingEnterprise, selectMarketingVersion } = require("./model.ts");

const validDraft = () => ({ enterpriseId: "A", product: "合成工业设备", markets: ["东南亚"],
  countries: ["印度尼西亚", "越南"], languages: ["英语", "越南语"], goal: "获取潜在客户询盘" });
function fixture() {
  const draft = validDraft();
  return { enterprises: [{ id: "A", name: "授权合成企业 A", canEdit: true }, { id: "B", name: "授权合成企业 B", canEdit: false }],
    status: "ready", draft, step: 1, selectedVersionId: "v1",
    task: { id: "SYNTHETIC-TASK-A", enterpriseId: "A", versions: [
      { id: "v1", number: 1, kind: "plan", createdAt: "2026-11-28T05:00:00+08:00", title: "合成市场方案", body: "合成方案正文", input: structuredClone(draft) },
      { id: "v2", number: 2, kind: "content", createdAt: "2026-11-28T05:01:00+08:00", title: "合成内容", body: "合成内容正文", input: structuredClone(draft) },
    ] }, onDraftChange() {}, onStepChange() {}, onVersionChange() {} };
}
const render = props => renderToStaticMarkup(React.createElement(MarketingWorkbench, props));
const badgeLabels = {
  zh: ["信息已保存", "信息待保存", "方案已保存", "方案待确认", "成果已保存", "成果待核对", "成果待生成", "发布建议"],
  en: ["Information saved", "Information not saved", "Plan saved", "Plan awaiting confirmation", "Output saved", "Output awaiting review", "Output not generated", "Publishing guidance"],
  id: ["Informasi tersimpan", "Informasi belum tersimpan", "Rencana tersimpan", "Rencana menunggu konfirmasi", "Hasil tersimpan", "Hasil menunggu pemeriksaan", "Hasil belum dibuat", "Panduan publikasi"],
  th: ["บันทึกข้อมูลแล้ว", "ข้อมูลยังไม่บันทึก", "บันทึกแผนแล้ว", "แผนรอยืนยัน", "บันทึกผลงานแล้ว", "ผลงานรอตรวจ", "ยังไม่สร้างผลงาน", "คำแนะนำเผยแพร่"],
  vi: ["Đã lưu thông tin", "Thông tin chưa lưu", "Đã lưu phương án", "Phương án chờ xác nhận", "Đã lưu thành phẩm", "Thành phẩm chờ kiểm tra", "Chưa tạo thành phẩm", "Hướng dẫn đăng"],
};
for (const locale of Object.keys(badgeLabels)) {
  test(`four-step badges render original journey statuses in ${locale} without mutating input or invoking callbacks`, () => {
    const facts = { step: 3, taskSaved: true, sourceDirty: false, briefReady: true, planReady: true, resultReady: true,
      planDirty: false, copyDirty: false, pending: false, pendingReason: "", readOnly: false, canOpenPlan: true, canOpenContent: true, canNavigate: true };
    const cases = [
      [{}, [0, 2, 4, 7]],
      [{ taskSaved: false }, [1, 3, 5, 7]],
      [{ resultReady: undefined }, [0, 2, 5, 7]],
      [{ resultReady: false }, [0, 2, 6, 7]],
    ];
    const callbacks = [];
    for (const [patch, expected] of cases) {
      const journey = marketingJourney({ ...facts, ...patch });
      assert.deepEqual(journey.statuses, expected.map(index => badgeLabels.zh[index]), "original projection stays Chinese");
      const props = { ...fixture(), stepStatuses: Object.freeze(journey.statuses),
        onDraftChange: value => callbacks.push(value), onStepChange: value => callbacks.push(value), onVersionChange: value => callbacks.push(value) };
      const before = JSON.stringify(props);
      const html = renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(MarketingWorkbench, props)));
      const badges = [...html.matchAll(/<span class="stepStatus">([^<]+)<\/span>/g)].map(match => match[1]);
      assert.deepEqual(badges, expected.map(index => badgeLabels[locale][index]));
      assert.equal(JSON.stringify(props), before);
    }
    assert.deepEqual(callbacks, []);
  });
}
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result);
  return result;
}
const ofType = (props, type) => nodes(captureRender(MarketingWorkbench, props), node => node.type === type);
function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf(node.props?.children);
}

test("validates enterprise, product, markets, countries, languages and goal without normalizing input", () => {
  const draft = validDraft();
  assert.deepEqual(validateMarketingDraft(draft, ["A"]), {});
  const fields = Object.keys(draft);
  for (const field of fields) {
    const empty = { ...draft, [field]: Array.isArray(draft[field]) ? [] : "" };
    assert.ok(validateMarketingDraft(empty, ["A"])[field], field);
  }
  assert.ok(validateMarketingDraft({ ...draft, product: "   " }, ["A"]).product);
  assert.ok(validateMarketingDraft({ ...draft, product: "x".repeat(71) }, ["A"]).product);
  for (const field of ["markets", "countries", "languages"]) {
    assert.ok(validateMarketingDraft({ ...draft, [field]: ["unknown"] }, ["A"])[field]);
    assert.ok(validateMarketingDraft({ ...draft, [field]: [draft[field][0], draft[field][0]] }, ["A"])[field]);
  }
  assert.ok(validateMarketingDraft({ ...draft, goal: "unknown" }, ["A"]).goal);
  assert.deepEqual(draft, validDraft());
});

test("real input handlers emit controlled values; no local draft changes before host rerender", () => {
  const props = fixture();
  const emitted = [];
  props.onDraftChange = draft => emitted.push(draft);
  const product = ofType(props, "input").find(node => node.props.placeholder === "请输入主打产品");
  product.props.onChange({ currentTarget: { value: "新产品" } });
  assert.equal(emitted[0].product, "新产品");
  assert.equal(props.draft.product, "合成工业设备");
  assert.ok(render(props).includes('value="合成工业设备"'));
  props.draft = emitted[0];
  assert.ok(render(props).includes('value="新产品"'));
  const countryLabel = ofType(props, "label").find(node => textOf(node) === "泰国");
  const country = nodes(countryLabel, node => node.type === "input")[0];
  assert.ok(country);
  country.props.onChange({ currentTarget: { checked: true } });
  assert.deepEqual(emitted[1].countries, ["印度尼西亚", "越南", "泰国"]);
});

test("next and back handlers preserve draft and only emit controlled steps", () => {
  const props = fixture();
  const original = structuredClone(props.draft);
  const steps = [];
  props.onStepChange = step => steps.push(step);
  ofType(props, "button").find(node => textOf(node) === "下一步").props.onClick();
  assert.deepEqual(steps, [2]);
  assert.equal(props.step, 1);
  props.step = 2;
  ofType(props, "button").find(node => textOf(node) === "上一步").props.onClick();
  assert.deepEqual(steps, [2, 1]);
  assert.deepEqual(props.draft, original);
  props.step = 3;
  props.draft = { ...props.draft, countries: [] };
  requestMarketingStep(props, 4);
  requestMarketingStep(props, 2);
  assert.deepEqual(steps, [2, 1, 2]);
  assert.ok(ofType(props, "button").find(node => textOf(node) === "下一步").props.disabled);
});

test("authorized enterprise switching resets draft, returns to step one and hides old task", () => {
  const props = fixture();
  let next;
  let nextStep;
  props.onDraftChange = value => { next = value; };
  props.onStepChange = value => { nextStep = value; };
  selectMarketingEnterprise(props, "UNAUTHORIZED");
  assert.equal(next, undefined);
  const select = ofType(props, "select")[0];
  select.props.onChange({ currentTarget: { value: "B" } });
  assert.deepEqual(next, { enterpriseId: "B", product: "", markets: [], countries: [], languages: [], goal: "" });
  assert.equal(nextStep, 1);
  props.draft = next;
  assert.equal(marketingModel(props).task, null);
  const html = render(props);
  assert.ok(!html.includes("SYNTHETIC-TASK-A"));
  assert.ok(!html.includes("合成市场方案"));
  assert.ok(!html.includes("合成工业设备"));
  assert.equal(marketingModel(props).canEdit, false);
});

test("loading, failure, no authorization and invalid enterprise never render task or draft data", () => {
  for (const variant of [{ status: "loading" }, { status: "error", errorMessage: "授权读取失败" },
    { enterprises: [] }, { draft: { ...validDraft(), enterpriseId: "foreign" } }]) {
    const props = { ...fixture(), ...variant };
    const html = render(props);
    for (const protectedText of ["合成工业设备", "SYNTHETIC-TASK-A", "合成市场方案", "合成方案正文"]) assert.ok(!html.includes(protectedText), protectedText);
    assert.equal(marketingModel(props).canEdit, false);
    let called = false;
    props.onDraftChange = () => { called = true; };
    changeMarketingDraft(props, { product: "unexpected" });
    assert.equal(called, false);
  }
  let retries = 0;
  const props = { ...fixture(), status: "error", onRetry: () => { retries += 1; } };
  ofType(props, "button").find(node => textOf(node) === "重试").props.onClick();
  assert.equal(retries, 1);
});

test("read only and absent change callback reject draft mutation but allow version inspection", () => {
  for (const patch of [{ readOnly: true }, { onDraftChange: undefined }, { enterprises: [{ id: "A", name: "A", canEdit: false }] }]) {
    const props = { ...fixture(), ...patch };
    const original = structuredClone(props.draft);
    let changes = 0;
    if (props.onDraftChange) props.onDraftChange = () => { changes += 1; };
    changeMarketingDraft(props, { product: "unexpected" });
    assert.equal(changes, 0);
    assert.deepEqual(props.draft, original);
    assert.ok(render(props).includes("当前工作台为只读"));
    assert.ok(ofType(props, "input").filter(node => !node.props.readOnly).every(node => node.props.disabled ||
      node.props.type === "checkbox")); // Checkboxes inherit their disabled fieldset.
    assert.ok(ofType(props, "fieldset").every(node => node.props.disabled));
    let selected;
    props.onVersionChange = id => { selected = id; };
    selectMarketingVersion(props, "v2");
    assert.equal(selected, "v2");
  }
});

test("version selection is controlled, enterprise bound, escaped and labels stale snapshots", () => {
  const props = fixture();
  props.step = 2;
  props.task.versions.push({ ...props.task.versions[0], id: "foreign-v", title: "FOREIGN-TITLE", input: { ...validDraft(), enterpriseId: "B" } });
  props.task.versions[0].body = '<script>alert("unsafe")</script>\nsecond line';
  let selected;
  props.onVersionChange = id => { selected = id; };
  selectMarketingVersion(props, "foreign-v");
  assert.equal(selected, undefined);
  const versionButton = ofType(props, "button").find(node => textOf(node).includes("版本 2"));
  versionButton.props.onClick();
  assert.equal(selected, "v2");
  assert.equal(props.selectedVersionId, "v1");
  props.draft = { ...props.draft, product: "改变后的产品" };
  const html = render(props);
  assert.ok(!html.includes("FOREIGN-TITLE"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("历史快照"));
  assert.ok(html.includes("合成工业设备"));
  props.selectedVersionId = "unknown";
  assert.ok(render(props).includes("暂无市场方案"));
});

test("every stage disables all service actions and provides visible explanation with native keyboard controls", () => {
  for (const step of [1, 2, 3, 4]) {
    const props = { ...fixture(), step };
    const serviceButtons = ofType(props, "button").filter(node => /^(保存任务|生成方案|生成内容|重新生成内容|发布活动)$/.test(textOf(node)));
    if (step < 4) assert.ok(serviceButtons.length);
    else assert.equal(serviceButtons.length, 0, "publication actions belong to the authenticated campaign owner");
    for (const button of serviceButtons) {
      assert.equal(button.props.disabled, true);
      assert.equal(button.props.onClick, undefined);
      assert.match(button.props.title, /尚未接入/);
    }
    const html = render(props);
    assert.ok(html.includes("营销服务尚未接入"));
    assert.ok(html.includes('aria-current="step"'));
    assert.ok(!html.includes('role="button"'));
    assert.ok(!html.includes("已发布"));
    if (step === 1) {
      assert.equal(ofType(props, "summary").filter(node => /^选择(目标市场|目标国家|内容语言)$/.test(textOf(node))).length, 3);
      assert.ok(ofType(props, "input").some(node => node.props.type === "checkbox"));
    }
  }
});

test("publication uses the injected original owner only at step four, with accurate separate-entry fallback", () => {
  const props = { ...fixture(), persistence: { saving: false, revision: 3, onSave() {} },
    publicationStage: React.createElement("section", { "aria-label": "原活动工作区" }, "原活动内容与审批记录") };
  for (const step of [1, 2, 3]) assert.doesNotMatch(render({ ...props, step }), /原活动内容与审批记录/);
  const connected = render({ ...props, step: 4 });
  assert.match(connected, /原活动内容与审批记录/);
  assert.doesNotMatch(connected, /发布服务与审核流程尚未接入|当前页面未装配/);
  for (const publicationStage of [undefined, null, false]) {
    const fallback = { ...props, step: 4, publicationStage };
    assert.match(render(fallback), /从活动入口发布当前任务的成果/);
    assert.doesNotMatch(render(fallback), /活动尚未发布|审核流程尚未接入/);
    assert.equal(ofType(fallback, "button").filter(node => textOf(node) === "发布活动").length, 0);
  }
  assert.doesNotMatch(render({ ...props, step: 4, status: "loading" }), /原活动内容与审批记录/);
  assert.doesNotMatch(render({ ...props, step: 4, draft: { ...validDraft(), enterpriseId: "foreign" } }), /原活动内容与审批记录/);
});

test("plan and copy owners retain a stable rendered slot while only the current step is visible", () => {
  const planStage = React.createElement("section", { "data-owner": "plan" }, "saved-plan-selection");
  const contentStage = React.createElement("section", { "data-owner": "copy" }, "unsaved-copy-editor");
  const props = { ...fixture(), planStage, contentStage };
  const original = structuredClone(props.draft);
  let saves = 0;
  props.persistence = { saving: false, onSave: () => saves++ };
  const steps = [];
  props.onStepChange = step => steps.push(step);
  for (const step of [1, 2, 3, 4, 2]) {
    props.step = step;
    const slots = ofType(props, "div");
    const plan = slots.find(node => node.props.children === planStage);
    const copy = slots.find(node => node.props.children === contentStage);
    assert.ok(plan); assert.ok(copy);
    assert.equal(plan.props.hidden, step !== 2); assert.equal(copy.props.hidden, step !== 3);
    requestMarketingStep(props, step === 4 ? 3 : step + 1);
  }
  assert.deepEqual(steps, [2, 3, 4, 3, 3]); assert.equal(saves, 0);
  assert.deepEqual(props.draft, original);
});

test("guided flow has one continuation; an unavailable saved plan cannot be bypassed by a second footer next button", () => {
  const events = [];
  const props = { ...fixture(), planStage: React.createElement("section", null, "原方案工作台"), contentStage: React.createElement("section", null, "原成果工作台"),
    persistence: { saving: false, onSave: () => events.push("save") }, onStepChange: step => events.push(step) };
  for (const step of [1, 2]) {
    const buttons = ofType({ ...props, step }, "button");
    assert.equal(buttons.filter(node => textOf(node) === "下一步").length, 0);
    const next = buttons.find(node => textOf(node) === (step === 1 ? "进入对话定方案" : "下一步：成果预览"));
    assert.ok(next.props.disabled);
  }
  const ready = { ...props, step: 2, onOpenContent: () => events.push("content") };
  ofType(ready, "button").find(node => textOf(node) === "下一步：成果预览").props.onClick();
  assert.deepEqual(events, ["content"], "continuing is navigation only, with no implicit save or execution");
});

test("language ordering is version significant; input changes never manufacture a task", () => {
  const props = fixture();
  assert.equal(marketingModel(props).versionMatchesDraft, true);
  props.draft = { ...props.draft, languages: [...props.draft.languages].reverse() };
  assert.equal(marketingModel(props).versionMatchesDraft, false);
  props.task = null;
  changeMarketingDraft(props, { product: "产品 B" });
  assert.equal(marketingModel(props).task, null);
  assert.ok(render(props).includes("未保存草稿"));
});

test("local plan tabs defer global continuation until review while retaining the horizontal four-step navigation", () => {
  let navigations = 0, saves = 0;
  const props = { ...fixture(), step: 2, planStage: React.createElement("section", null, "原方案 owner"),
    onOpenContent: () => navigations++, persistence: { saving: false, onSave: () => saves++ } };
  for (const planReviewActive of [false, true]) {
    const tree = captureRender(MarketingWorkbench, { ...props, planReviewActive });
    const footer = nodes(tree, node => node.props?.["aria-label"] === "营销操作")[0];
    assert.equal(footer.props.hidden, !planReviewActive);
    assert.equal(nodes(tree, node => node.type === "button" && node.props["aria-current"] === "step").length, 1);
    assert.equal(nodes(tree, node => node.props?.["aria-label"] === "营销步骤")[0].props.children.props.children.length, 4);
  }
  assert.equal(navigations, 0); assert.equal(saves, 0);
});
