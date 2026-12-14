import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { apiDouble, detail, exported } from "../business-questions/test-fixtures.mjs";

const require = createRequire(import.meta.url);
let available = true;
try { for (const name of ["ts-node", "react", "react-dom/server"]) require.resolve(name); } catch { available = false; }

test("real React SSR: actual producer null/history, exact original presets, saved answer, readonly, escaped text and identity boundaries", {
  skip: available ? false : "NOT_RUN: no independent ts-node/React in this worktree; no modules borrowed or installed",
}, async () => {
  require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
    compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
  require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
  const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
  const { AnalysisQuestionWorkspace, AnalysisQuestionWorkspaceView, HistoryContents } = require("./workspace.tsx");
  const { createBusinessQuestionsController } = require("../business-questions/state.ts");
  const { questions } = require("../business-questions/types.ts");
  const sample = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8"));
  let creates = 0, refreshes = 0, exports = 0;
  const api = { list: async () => sample.history, detail: async () => sample.question,
    create: async () => { creates++; throw new Error("explicit only"); }, refresh: async () => { refreshes++; throw new Error("explicit only"); },
    exportVersion: async () => { exports++; throw new Error("explicit only"); } };
  const props = { api, enterprise: { id: sample.question.question.enterpriseId, name: "合成测试企业", synthetic: true }, sessionKey: "ssr-session-A",
    permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true };
  const c = createBusinessQuestionsController({ ...props, enterpriseId: props.enterprise.id, synthetic: true });
  const html = () => renderToStaticMarkup(React.createElement(AnalysisQuestionWorkspaceView, { props, state: c.getSnapshot(), controller: c }));
  await c.start();
  assert.match(html(), /尚未展示问数答案/); assert.doesNotMatch(html(), /当前记录预览|待人工核实的模型叙述|<h1/);
  for (const q of Object.values(questions)) assert.ok(html().includes(q.title));
  await c.open(sample.question.question.id);
  const rendered = html();
  assert.match(rendered, /QUESTION_OUTPUT_INVALID/); assert.match(rendered, /该快照不属于当前选题/);
  assert.doesNotMatch(rendered, /合成测试数据/); assert.match(rendered, /保存时的事实数量/);
  assert.ok(rendered.includes(sample.question.question.runId)); assert.ok(rendered.includes(sample.question.snapshot.sourceRecordIds[0]));
  assert.doesNotMatch(rendered, /待人工核实的模型叙述|<a /); assert.match(rendered, /宿主导出尚未接入/);
  const history = renderToStaticMarkup(React.createElement(HistoryContents, { state: c.getSnapshot(), controller: c }));
  assert.match(history, /共 6 条/); assert.match(history, /上一页/); assert.match(history, /下一页/);
  assert.deepEqual([creates, refreshes, exports], [0, 0, 0]);
  const key = renderWithHooks(AnalysisQuestionWorkspace, props).key;
  for (const patch of [{ sessionKey: "session-B" }, { enterprise: { ...props.enterprise, id: "other" } }, { enterprise: { ...props.enterprise, synthetic: false } },
    { permissions: { ...props.permissions, operate: false } }, { permissions: { ...props.permissions, export: false } }, { executeAllowed: false }, { readRunAllowed: false }, { onExport: () => {} }]) {
    assert.notEqual(renderWithHooks(AnalysisQuestionWorkspace, { ...props, ...patch }).key, key);
  }
  assert.match(renderToStaticMarkup(React.createElement(AnalysisQuestionWorkspace, { ...props, enterprise: null })), /核验登录/);

  // Explicit labelled unit doubles cover a successful answer; this is not real HTTP/model evidence.
  const answer = detail(); answer.answer.summary = "<script>纯文本</script>";
  const receipt = exported(answer), delivered = [], opened = [], actions = [];
  const unitProps = { ...props, enterprise: { id: "enterprise-A", name: "Unit double", synthetic: true },
    api: apiDouble({ create: async input => { actions.push(["create", input]); return answer; },
      refresh: async (_enterprise, id) => { actions.push(["refresh", id]); return answer; }, exportVersion: async () => receipt }),
    onExport: data => delivered.push(data), onOpenSource: row => opened.push(row) };
  const unit = createBusinessQuestionsController({ ...unitProps, enterpriseId: "enterprise-A", synthetic: true });
  await unit.submit();
  const unitHtml = renderToStaticMarkup(React.createElement(AnalysisQuestionWorkspaceView, { props: unitProps, state: unit.getSnapshot(), controller: unit }));
  assert.match(unitHtml, /主要依据/); assert.match(unitHtml, /建议后续人工核实/); assert.match(unitHtml, /&lt;script&gt;/);
  assert.doesNotMatch(unitHtml, /<script>/);
  function nodes(node, predicate, found = []) {
    if (!node || typeof node !== "object") return found;
    if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, found)); return found; }
    if (predicate(node)) found.push(node); nodes(node.props?.children, predicate, found); return found;
  }
  const text = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
  let tree = renderWithHooks(AnalysisQuestionWorkspaceView, { props: unitProps, state: unit.getSnapshot(), controller: unit });
  const button = label => nodes(tree, n => n.type === "button").find(b => text(b) === label);
  button("重试原请求（沿用请求键）").props.onClick(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(actions[0][1].requestKey, actions[1][1].requestKey);
  tree = renderWithHooks(AnalysisQuestionWorkspaceView, { props: unitProps, state: unit.getSnapshot(), controller: unit });
  button("同步原 Run").props.onClick(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions.at(-1), ["refresh", answer.question.id]);
  tree = renderWithHooks(AnalysisQuestionWorkspaceView, { props: unitProps, state: unit.getSnapshot(), controller: unit });
  button("导出 JSON").props.onClick(); await new Promise(resolve => setImmediate(resolve)); assert.equal(delivered[0], receipt);
  const saved = nodes(tree, n => typeof n.type === "function" && n.type.name === "SavedAnswer")[0];
  const sourceTree = renderWithHooks(saved.type, saved.props);
  nodes(sourceTree, n => n.type === "button")[0].props.onClick(); assert.equal(opened[0], answer.snapshot.sources[0]);
  const readonly = renderWithHooks(AnalysisQuestionWorkspaceView, { props: { ...unitProps, readRunAllowed: false, onExport: undefined }, state: unit.getSnapshot(), controller: unit });
  assert.match(renderToStaticMarkup(readonly), /当前为只读模式/);
  assert.equal(nodes(readonly, n => n.type === "button").find(b => text(b) === "重试原请求（沿用请求键）").props.disabled, true);
  assert.equal(nodes(readonly, n => n.type === "button").find(b => text(b) === "导出 JSON").props.disabled, true);
  for (const status of ["queued", "running", "failed", "empty"]) {
    const pending = detail(); pending.question.status = status; pending.answer = null;
    if (status === "empty") { pending.question.runId = null; pending.snapshot.metrics.forEach(m => { m.value = 0; }); pending.snapshot.sources = []; pending.snapshot.sourceRecordIds = []; }
    if (status === "failed") pending.question.errorCode = "UNIT_ONLY_FAILURE";
    const owner = createBusinessQuestionsController({ ...unitProps, enterpriseId: "enterprise-A", synthetic: true,
      api: apiDouble({ create: async () => pending }) });
    await owner.submit();
    const statusHtml = renderToStaticMarkup(React.createElement(AnalysisQuestionWorkspaceView, { props: unitProps, state: owner.getSnapshot(), controller: owner }));
    assert.doesNotMatch(statusHtml, /待人工核实的模型叙述/);
    if (status === "queued" || status === "running") assert.match(statusHtml, /尚无已完成答案/);
    if (status === "failed") assert.match(statusHtml, /UNIT_ONLY_FAILURE/);
    if (status === "empty") assert.match(statusHtml, /未调用模型/);
  }
});
