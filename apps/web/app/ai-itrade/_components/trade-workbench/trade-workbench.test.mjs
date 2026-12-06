import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { TradeWorkbench, createEmptyTradeWorkbenchValue, validateTradeFiles } = require("./index.ts");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { messages } = require("./messages.ts");
const { tradeSteps } = require("./model.ts");
const { activeSource, addManualTradeField, correctTradeField, matchingTradeResults, moveTradeStep, MAX_FILE_BYTES, MAX_FIELDS } = require("./model.ts");
const render = props => renderToStaticMarkup(React.createElement(TradeWorkbench, props));
function nodes(node, type, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(item => nodes(item, type, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), type, result);
  if (node.type === type) result.push(node);
  nodes(node.props?.children, type, result);
  return result;
}
const text = node => Array.isArray(node) ? node.map(text).join("") : typeof node === "object" && node !== null ? text(node.props?.children) : String(node ?? "");
const elements = (props, type) => nodes(captureRender(TradeWorkbench, props), type);
const button = (props, label) => elements(props, "button").find(node => text(node) === label);
function fixture() {
  const value = createEmptyTradeWorkbenchValue();
  value.documents = ["A", "B"].map(id => ({ id, name: `合成贸易文档 ${id}`, sizeLabel: "1 KB", draft: {
    documentType: "contract", text: `合成原文 ${id}`, fields: [{ id: "amount", label: "金额", value: `${id}-合成人工值`, provenance: "manual" }],
  } }));
  value.selectedDocumentId = "A";
  value.textDraft.text = "合成粘贴原文";
  const props = { value, onChange: next => { props.value = next; } };
  return props;
}
function resultsFor(value) {
  const source = activeSource(value);
  return { inputMode: value.inputMode, sourceId: source.id, sourceText: source.draft.text, documentType: source.draft.documentType,
    fieldsSnapshot: structuredClone(source.draft.fields), sourceLabel: "宿主合成测试结果 · 非模型调用", summary: "HOST-SUMMARY",
    businessAnalysis: "HOST-ANALYSIS", risks: [{ id: "R1", title: "HOST-RISK", detail: "HOST-DETAIL", level: "待复核", sourceLabel: "合成测试依据" }] };
}

for (const [locale, riskLabel] of Object.entries({ zh: "下一步：风险核对", en: "Next: risk review", id: "Berikut: tinjauan risiko", th: "ต่อไป: ตรวจความเสี่ยง", vi: "Tiếp: kiểm tra rủi ro" })) {
  test(`workflow footer labels, reasons and static step tooltips render in ${locale} without changing source or events`, () => {
    const t = (source, values) => {
      const result = businessText(locale, messages, source, values);
      if (locale !== "zh") assert.doesNotMatch(result, /[\u3400-\u9fff]/, source);
      return result;
    };
    const reviewReason = "进入下一步核对，AI处理需明确发起", saveReason = "先保存输入，成功后进入下一步；不会自动调用AI";
    const cases = [
      [1, "下一步：AI 识别", reviewReason], [2, "下一步：经营分析", reviewReason],
      [3, "下一步：风险核对", reviewReason], [4, "下一步：保存与导出", reviewReason],
      [1, "保存并进入 AI 识别", saveReason], [2, "保存本步修改", saveReason], [5, "保存本步修改", saveReason],
      [1, "提取并保存 PDF 原文，继续识别", "使用已上传文件提取原文，不会重复上传或自动调用模型"],
      [3, undefined, undefined], [3, "", ""],
    ];
    for (const [step, nextLabel, nextReason] of cases) {
      const props = fixture(), calls = [];
      props.value.step = step;
      props.value.documents[0].name = "下一步：风险核对";
      props.persistence = { state: "dirty" };
      props.onChange = value => calls.push(value);
      props.workflow = { nextLabel, nextReason, nextDisabled: step === 2, onNext: () => calls.push("next") };
      const before = JSON.stringify(props);
      let tree;
      function Capture() { tree = TradeWorkbench(props); return tree; }
      const html = renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(Capture)));
      const footer = tree.props.children.find(node => node?.type === "footer");
      const next = footer.props.children.findLast(node => node?.type === "button");
      assert.equal(text(next), nextLabel === "下一步：风险核对" ? riskLabel : t(nextLabel ?? "下一步"));
      assert.equal(next.props.title, t(nextReason ?? "切换查看，不会执行识别或分析"));
      assert.equal(next.props.disabled, step === 2);
      const nav = tree.props.children.find(node => node?.type === "nav");
      nodes(nav, "button").forEach((node, index) => {
        assert.equal(node.props.title, t("查看{value1}，不会执行处理", { value1: t(tradeSteps[index].title) }));
      });
      assert.ok(html.includes("下一步：风险核对"), "a file name matching a UI label remains original");
      assert.ok(html.includes("合成原文 A"));
      assert.equal(JSON.stringify(props), before);
      assert.deepEqual(calls, []);
      if (!next.props.disabled) { next.props.onClick(); assert.deepEqual(calls, ["next"]); }
    }
  });
}

test("empty state has no OCR, summary, extracted fields or invented risks and blocks forward steps", () => {
  const props = { value: createEmptyTradeWorkbenchValue(), onChange: () => assert.fail("empty forward step") };
  const html = render(props);
  assert.ok(html.includes("尚未选择文档"));
  assert.ok(!html.includes("HOST-"));
  assert.equal(props.value.textDraft.fields.length, 0);
  assert.equal(button(props, "下一步").props.disabled, true);
  button(props, "下一步").props.onClick();
  for (const step of [2, 3, 4, 5]) assert.equal(moveTradeStep(props.value, step), props.value);
  const whitespace = { ...props.value, inputMode: "text", textDraft: { ...props.value.textDraft, text: " \n\t" } };
  assert.equal(moveTradeStep(whitespace, 2), whitespace);
});

test("controlled next/back retains data without mutating incoming props or claiming processing completion", () => {
  const props = fixture();
  const original = structuredClone(props.value);
  const updates = [];
  props.onChange = next => updates.push(next);
  button(props, "下一步").props.onClick();
  assert.equal(updates[0].step, 2);
  assert.deepEqual(props.value, original);
  props.value = updates[0];
  button(props, "上一步").props.onClick();
  assert.equal(updates[1].step, 1);
  assert.deepEqual(updates[1].documents, original.documents);
  assert.ok(render(props).includes("未在本组件执行"));
  assert.ok(!render(props).includes("识别已完成"));
});

test("manual correction records manual provenance and survives source switches, types and all step returns", () => {
  const props = fixture();
  props.value.documents[0].draft.fields[0].provenance = "provided";
  props.value.documents[0].draft.fields[0].sourceLabel = "合成测试提取引用";
  props.value.step = 2;
  elements(props, "textarea")[0].props.onChange({ currentTarget: { value: "人工更正金额" } });
  assert.equal(activeSource(props.value).draft.fields[0].value, "人工更正金额");
  assert.equal(activeSource(props.value).draft.fields[0].provenance, "manual");
  assert.ok(render(props).includes("人工录入 / 更正 · 未保存"));
  button(props, "上一步").props.onClick();
  elements(props, "select")[0].props.onChange({ currentTarget: { value: "invoice" } });
  button(props, "粘贴文本").props.onClick();
  elements(props, "textarea")[0].props.onChange({ currentTarget: { value: "修改后的粘贴文本" } });
  button(props, "选择文档").props.onClick();
  elements(props, "button").find(node => text(node).startsWith("合成贸易文档 B")).props.onClick();
  assert.equal(activeSource(props.value).draft.fields[0].value, "B-合成人工值");
  elements(props, "button").find(node => text(node).startsWith("合成贸易文档 A")).props.onClick();
  for (let step = 2; step <= 5; step++) button(props, "下一步").props.onClick();
  for (let step = 4; step >= 1; step--) button(props, "上一步").props.onClick();
  assert.equal(activeSource(props.value).draft.fields[0].value, "人工更正金额");
  assert.equal(activeSource(props.value).draft.documentType, "invoice");
  assert.equal(props.value.textDraft.text, "修改后的粘贴文本");
});

test("manual fields add with collision-free IDs, do not parse pasted text, enforce the field limit, and can be removed", () => {
  const props = fixture();
  props.value.step = 2;
  button(props, "添加人工字段").props.onClick();
  const fields = activeSource(props.value).draft.fields;
  assert.deepEqual(fields[1], { id: "manual-1", label: "", value: "", provenance: "manual" });
  assert.equal(fields.length, 2);
  const next = addManualTradeField(props.value);
  assert.equal(activeSource(next).draft.fields[2].id, "manual-2");
  const labelInput = elements(props, "input")[1];
  labelInput.props.onChange({ currentTarget: { value: "人工自定义字段" } });
  assert.equal(activeSource(props.value).draft.fields[1].label, "人工自定义字段");
  elements(props, "button").find(node => node.props["aria-label"] === "移除字段 2").props.onClick();
  assert.equal(activeSource(props.value).draft.fields.length, 1);
  for (let i = 1; i < MAX_FIELDS + 5; i++) props.value = addManualTradeField(props.value);
  assert.equal(activeSource(props.value).draft.fields.length, MAX_FIELDS);
  assert.equal(button(props, "添加人工字段").props.disabled, true);
});

test("original text is rendered as escaped plain text and returns to the existing draft", () => {
  const props = fixture();
  props.value.documents[0].draft.text = '<script>secret()</script>\n原文<&';
  button(props, "查看原文").props.onClick();
  assert.equal(props.value.step, 2);
  assert.equal(props.value.resultTab, "original");
  const html = render(props);
  assert.ok(html.includes("&lt;script&gt;secret()&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.equal(elements(props, "pre")[0].props.tabIndex, 0);
  button(props, "字段复核").props.onClick();
  assert.equal(activeSource(props.value).draft.fields[0].value, "A-合成人工值");
});

test("all remote actions are disabled with visible concrete reasons and have no action callback", () => {
  const props = fixture();
  const actions = [[2, "运行识别", "识别服务尚未接入"], [3, "生成经营分析", "经营分析与合规风险服务尚未接入"],
    [4, "分析合规与物流风险", "经营分析与合规风险服务尚未接入"], [5, "保存分析结果", "保存接口尚未接入"], [5, "导出报告", "报告导出接口尚未接入"]];
  for (const [step, label, reason] of actions) {
    props.value.step = step;
    const action = button(props, label);
    assert.equal(action.props.disabled, true);
    assert.equal(action.props.onClick, undefined);
    assert.ok(action.props.title.includes(reason));
    assert.ok(render(props).includes(reason));
  }
});

test("host results must match mode, source, text, type and corrected fields; absent results never imply no risk", () => {
  const props = fixture();
  props.results = resultsFor(props.value);
  assert.equal(matchingTradeResults(props.value, props.results), props.results);
  props.value.step = 4;
  assert.ok(render(props).includes("HOST-RISK"));
  for (const patch of [{ inputMode: "text" }, { sourceId: "B" }, { sourceText: "old" }, { documentType: "invoice" }, { fieldsSnapshot: [] }, { sourceLabel: " " }]) {
    assert.equal(matchingTradeResults(props.value, { ...props.results, ...patch }), null);
  }
  props.value = correctTradeField(props.value, "amount", { value: "new" });
  const html = render(props);
  assert.ok(!html.includes("HOST-RISK"));
  assert.ok(html.includes("未生成结论不代表没有风险"));
});

test("read-only still permits viewing steps and originals but blocks every edit and file callback", () => {
  const props = fixture();
  props.readOnly = true;
  props.onFilesSelected = () => assert.fail("read-only file callback");
  assert.equal(elements(props, "input").find(node => node.props.type === "file").props.disabled, true);
  elements(props, "input").find(node => node.props.type === "file").props.onChange({ currentTarget: {} });
  button(props, "下一步").props.onClick();
  const field = elements(props, "textarea")[0];
  assert.equal(field.props.readOnly, true);
  const snapshot = structuredClone(props.value);
  field.props.onChange({ currentTarget: { value: "forbidden" } });
  button(props, "添加人工字段").props.onClick();
  assert.deepEqual(props.value, snapshot);
  assert.ok(render(props).includes("只读查看"));
});

test("missing onChange fails closed, loading/error hide stale data and retry is host-owned", () => {
  const props = fixture();
  delete props.onChange;
  props.value.step = 2;
  assert.equal(elements(props, "textarea")[0].props.readOnly, true);
  assert.equal(button(props, "下一步").props.disabled, true);
  for (const kind of ["loading", "error"]) {
    props.status = { kind };
    const html = render(props);
    assert.ok(!html.includes("A-合成人工值"));
    assert.ok(!html.includes("合成原文 A"));
    assert.equal(elements(props, "textarea").length, 0);
    if (kind === "error") assert.equal(button(props, "重新加载").props.disabled, true);
  }
  let retries = 0;
  props.onRetry = () => retries++;
  button(props, "重新加载").props.onClick();
  assert.equal(retries, 1);
});

test("file validation covers type, empty, size limits, mixed batches and native validation without file reads", () => {
  const cases = [{ name: "ok.PDF", size: 1 }, { name: "ok.txt", size: MAX_FILE_BYTES }, { name: "script.exe", size: 10 },
    { name: "empty.txt", size: 0 }, { name: "large.pdf", size: MAX_FILE_BYTES + 1 }, { name: "bad.txt", size: NaN }];
  const result = validateTradeFiles(cases);
  assert.equal(result.accepted.length, 2);
  assert.equal(result.rejected.length, 4);
  const props = fixture();
  let accepted = [], rejected = [], validity = "", reports = 0;
  props.onFilesSelected = files => { accepted = files; };
  props.onFilesRejected = errors => { rejected = errors; };
  const input = { files: cases, value: "native", setCustomValidity: message => { validity = message; }, reportValidity: () => reports++ };
  elements(props, "input").find(node => node.props.type === "file").props.onChange({ currentTarget: input });
  assert.equal(reports, 1);
  assert.ok(validity.includes("不支持此文件类型"));
  assert.equal(rejected.length, 4);
  assert.equal(accepted.length, 0, "a mixed invalid batch is rejected atomically");
  input.files = cases.slice(0, 2);
  elements(props, "input").find(node => node.props.type === "file").props.onChange({ currentTarget: input });
  assert.equal(validity, "");
  assert.equal(accepted.length, 2);
  assert.equal(rejected.length, 0);
  assert.equal(input.value, "");
});

test("native keyboard controls remain labeled and responsive layout is locally scoped", () => {
  const props = fixture();
  const html = render(props);
  assert.ok(html.includes('aria-label="贸易文档处理步骤"'));
  assert.ok(html.includes('aria-current="step"'));
  assert.ok(elements(props, "button").every(node => node.props.type === "button"));
  assert.ok(html.includes("<label"));
  assert.ok(!html.includes('role="tab"'), "native toggle buttons keep standard keyboard behavior");
  const css = readFileSync(new URL("./trade-workbench.module.css", import.meta.url), "utf8");
  assert.ok(css.includes(":focus-visible"));
  assert.ok(css.includes("max-width: 480px"));
  assert.ok(css.includes("overflow-x: auto"));
  assert.ok(!css.includes(":root"));
});

test("invalid steps/types fail closed, bounded text stays bounded and a removed selection returns to import", () => {
  const props = fixture();
  for (const step of [0, 6, 2.5, NaN]) assert.equal(moveTradeStep(props.value, step), props.value);
  const snapshot = structuredClone(props.value);
  elements(props, "select")[0].props.onChange({ currentTarget: { value: "injected-type" } });
  assert.deepEqual(props.value, snapshot);
  props.value = correctTradeField(props.value, "amount", { label: "L".repeat(100), value: "V".repeat(5000) });
  assert.equal(activeSource(props.value).draft.fields[0].label.length, 80);
  assert.equal(activeSource(props.value).draft.fields[0].value.length, 4000);
  button(props, "粘贴文本").props.onClick();
  elements(props, "textarea")[0].props.onChange({ currentTarget: { value: "T".repeat(100_100) } });
  assert.equal(props.value.textDraft.text.length, 100_000);
  props.value = { ...props.value, inputMode: "document", step: 5, selectedDocumentId: "removed" };
  button(props, "上一步").props.onClick();
  assert.equal(props.value.step, 1);
});

test("component source has no transport, storage, parsing, fake result factories or injection HTML", () => {
  const source = ["trade-workbench.tsx", "model.ts"].map(file => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|sessionStorage|FileReader|\.arrayBuffer\s*\(|\.text\s*\(|createObjectURL|dangerouslySetInnerHTML|XMLHttpRequest/);
});
