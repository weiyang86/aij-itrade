import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

// Same offline TSX -> CommonJS route as the existing sections/restore render tests.
// React hooks, JSX and AntD are real. Only panel effect registration is observed;
// SSR cannot prove native focus, subscription commit/unmount or mobile layout.
const require = createRequire(resolve("apps/web/package.json"));
const React = require("react"), AntD = require("antd"), runtime = require("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server");
function compile(path, requireModule) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), { fileName: path, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true
  } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)(requireModule, exports);
  return exports;
}
const adminPath = resolve("apps/web/app/components/admin-api.ts");
const { adminTheme } = compile(adminPath, createRequire(adminPath));
const allActions = ["agents", "nextAgents", "agent", "instruction", "preview", "confirm", "submit", "recover", "acknowledge", "read"];
const hash = "a".repeat(64), sourceText = "# 私有章节\n<script>private()</script>\n😀\n";
const origin = Object.freeze({
  format: "aij-document-generation-v1", document: Object.freeze({ format: "aij-document-section-source-v1", indexFormat: "aij-plain-sections-v1",
    documentId: "10000000-0000-4000-8000-000000000001", revision: 7, bodySha256: hash, sectionId: "section-2", start: 20,
    end: 20 + sourceText.length, sectionSha256: "b".repeat(64) }), agentId: "20000000-0000-4000-8000-000000000002",
  agentVersionId: "version-original", agentRevision: 11, agentPublicationEpoch: 19, catalogVersion: 23, modelCode: "text-model",
  modelRevision: 29, instructionSha256: "c".repeat(64), inputSha256: "d".repeat(64), maximumEstimatedCostNanos: "9223372036854775807"
});
const request = Object.freeze({ id: "original-run", agentCode: "personal:" + origin.agentId, status: "succeeded", budgetStatus: "settled",
  createdAt: "2026-01-01T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", contentAvailable: true });
const run = Object.freeze({ id: request.id, agentCode: request.agentCode, status: request.status, budgetStatus: request.budgetStatus,
  createdAt: request.createdAt, expiresAt: request.expiresAt, output: "<script>private-output()</script>\n当前结果", failureCode: null,
  estimatedCostNanos: "31", imageAssetId: null });
function initial(patch = {}) {
  return Object.freeze({ contextKey: "full-auth-and-source-pin", busy: false, allowed: allActions,
    source: { documentId: origin.document.documentId, revision: 7, bodySha256: hash, sectionId: "section-2", sectionTitle: "私有章节标题",
      start: 20, end: origin.document.end, text: sourceText }, agents: [{ id: origin.agentId, name: "自有 Agent", revision: 11 }], hasNextAgents: true,
    agentId: origin.agentId, instruction: " \n保留原指令与换行😀\n ", availability: "ready", preview: { origin, inputFields: ["source", "instruction"], modelExecutionConfigured: true },
    confirmation: false, acknowledged: false, run: null, recovery: null, recoveryPending: false, issue: "私有错误", notice: "私有通知", ...patch });
}
function fixture(patch) {
  let state = initial(patch);
  const calls = [], listeners = new Set();
  // Exact GenerationPanelView only: no stage/controller/journal/HTTP helpers.
  const view = Object.freeze({
    getSnapshot: () => state,
    subscribe: notify => { listeners.add(notify); return () => listeners.delete(notify); },
    loadAgents: async next => { calls.push(["loadAgents", next]); }, selectAgent: async id => { calls.push(["selectAgent", id]); },
    setInstruction: value => { calls.push(["setInstruction", value]); }, preview: async () => { calls.push(["preview"]); },
    requestConfirmation: async () => { calls.push(["requestConfirmation"]); }, setAcknowledged: value => { calls.push(["setAcknowledged", value]); },
    cancelConfirmation: () => { calls.push(["cancelConfirmation"]); }, confirmSubmit: async () => { calls.push(["confirmSubmit"]); },
    recover: async () => { calls.push(["recover"]); }, acknowledgeRecovery: async () => { calls.push(["acknowledgeRecovery"]); },
    readResult: async () => { calls.push(["readResult"]); }, suspend: () => { calls.push(["suspend"]); }
  });
  return { view, calls, patch: value => { state = Object.freeze({ ...state, ...value }); for (const notify of listeners) notify(); } };
}
function harness(f) {
  const path = resolve("apps/web/app/components/client-document-generation-panel.tsx"), actualRequire = createRequire(path);
  let nodes = [], effects = [];
  const trackedRuntime = { ...runtime };
  for (const name of ["jsx", "jsxs"]) trackedRuntime[name] = (...args) => { const element = runtime[name](...args); nodes.push(element); return element; };
  const observedReact = { ...React, useLayoutEffect: (effect, deps) => { effects.push(effect); React.useLayoutEffect(effect, deps); } };
  const { ClientDocumentGenerationPanel } = compile(path, name => name === "react" ? observedReact : name === "react/jsx-runtime" ? trackedRuntime :
    name === "./admin-api" ? { adminTheme } : actualRequire(name));
  return {
    render(contextKey = "full-auth-and-source-pin") {
      nodes = []; effects = [];
      // Real useSyncExternalStore uses its server snapshot; no mocked React hooks.
      return renderToStaticMarkup(React.createElement(ClientDocumentGenerationPanel, { contextKey, view: f.view }));
    },
    button(label) { const node = nodes.find(n => n.type === AntD.Button && n.props.children === label); assert.ok(node, label); return node.props; },
    node(type) { const node = nodes.find(n => n.type === type); assert.ok(node, "Expected actual AntD element"); return node.props; },
    nodes: () => nodes,
    mountEffect() { assert.equal(effects.length, 1); return effects[0](); },
    renderModalChildren() {
      const modal = nodes.find(n => n.type === AntD.Modal); assert.ok(modal);
      // Portals intentionally do not render under SSR. Render the actual children
      // with React/AntD separately, and inspect actual Modal props for its controls.
      return renderToStaticMarkup(React.createElement(AntD.ConfigProvider, { theme: adminTheme }, modal.props.children));
    }
  };
}
function resultPatch(patch = {}) {
  return { run: { origin, run }, recovery: { origin, request, documentCurrent: true }, recoveryPending: true, ...patch };
}

test("real React/AntD renders complete saved source, raw instruction, all origin fields and exact nanos string", () => {
  const f = fixture(), h = harness(f), html = h.render();
  assert.match(html, /文档章节生成/); assert.match(html, /私有章节标题/);
  assert.match(html, /&lt;script&gt;private\(\)&lt;\/script&gt;/); assert.doesNotMatch(html, /<script>private/);
  assert.match(html, new RegExp(`${sourceText.length} 个 UTF-16 代码单元`)); assert.match(html, /tabindex="0"/);
  for (const value of [origin.document.documentId, origin.document.bodySha256, origin.document.sectionId, origin.document.sectionSha256,
    origin.format, origin.document.format, origin.document.indexFormat, origin.agentId, origin.agentVersionId, origin.modelCode,
    origin.instructionSha256, origin.inputSha256]) assert.ok(html.includes(value), value);
  assert.match(html, /v11/); assert.match(html, /19 \/ 23/); assert.match(html, /text-model \/ v29/);
  assert.ok(html.includes(`原模型执行内部估算上限：${origin.maximumEstimatedCostNanos} nanos；非销售报价，非实际扣费；预览不预留、不执行，提交时重新核验`));
  assert.equal(h.node(AntD.Input.TextArea).value, f.view.getSnapshot().instruction);
  assert.equal(h.node(AntD.Select).options[0].label, "自有 Agent · v11");
  assert.equal(h.nodes().find(n => n.type === AntD.ConfigProvider).props.theme, adminTheme);
  assert.deepEqual(f.calls, []);
});

test("null or changed context masks all private JSX, issue, notice and actual Modal before effects", () => {
  const f = fixture({ confirmation: true, acknowledged: true, ...resultPatch() }), h = harness(f);
  assert.match(h.render(), /私有错误/); assert.ok(h.node(AntD.Modal).open);
  assert.equal(h.render(null), ""); assert.equal(h.nodes().length, 0);
  assert.equal(h.render("changed-role-session-permissions-validation-key"), ""); assert.equal(h.nodes().length, 0);
  assert.deepEqual(f.calls, []);
});

test("render, mount effect, repeated render and hidden context make no automatic view requests; cleanup suspends idempotently", () => {
  const f = fixture(), h = harness(f);
  h.render(); const unmount = h.mountEffect(); h.render(); h.render(null);
  assert.deepEqual(f.calls, []); unmount(); unmount(); assert.deepEqual(f.calls, [["suspend"]]);
});

test("explicit form actions dispatch their exact view methods and preserve raw input", () => {
  const f = fixture(), h = harness(f); h.render();
  h.button("读取自有 Agent").onClick(); h.button("读取下一页 Agent").onClick();
  h.node(AntD.Select).onChange("other-agent"); h.node(AntD.Input.TextArea).onChange({ target: { value: " \n原始😀\n " } });
  h.button("验证来源并预览").onClick(); h.button("核对来源与内部估算").onClick(); h.button("按原标识查回元数据").onClick();
  assert.deepEqual(f.calls, [["loadAgents", false], ["loadAgents", true], ["selectAgent", "other-agent"], ["setInstruction", " \n原始😀\n "],
    ["preview"], ["requestConfirmation"], ["recover"]]);
});

test("each action follows allowed; busy and removed permissions disable real AntD controls and fence held callbacks", () => {
  const f = fixture({ ...resultPatch(), confirmation: true, acknowledged: true }), h = harness(f); h.render();
  const held = [h.button("读取自有 Agent").onClick, h.button("读取下一页 Agent").onClick, h.button("验证来源并预览").onClick,
    h.button("核对来源与内部估算").onClick, h.button("按原标识查回元数据").onClick, h.button("读取当前授权结果").onClick,
    h.button("重新核验终态并结束原请求").onClick, h.node(AntD.Modal).onOk,
    () => h.node(AntD.Select).onChange("new"), () => h.node(AntD.Input.TextArea).onChange({ target: { value: "new" } }),
    () => h.node(AntD.Checkbox).onChange({ target: { checked: false } })];
  for (const patch of [{ allowed: [] }, { allowed: allActions, busy: true }, { allowed: allActions, busy: false, contextKey: "new-context" }]) {
    f.patch(patch); for (const call of held) call(); assert.deepEqual(f.calls, []);
  }
  f.patch({ contextKey: "full-auth-and-source-pin", busy: false, allowed: [] });
  const html = h.render();
  for (const node of h.nodes().filter(n => [AntD.Button, AntD.Select, AntD.Input.TextArea, AntD.Checkbox].includes(n.type))) assert.equal(node.props.disabled, true);
  assert.equal(h.node(AntD.Modal).okButtonProps.disabled, true); assert.match(html, /disabled=""/);
  for (const action of allActions) {
    f.patch({ allowed: [action] }); h.render();
    const mapping = { agents: "读取自有 Agent", nextAgents: "读取下一页 Agent", preview: "验证来源并预览", confirm: "核对来源与内部估算",
      recover: "按原标识查回元数据", acknowledge: "重新核验终态并结束原请求", read: "读取当前授权结果" };
    for (const [code, label] of Object.entries(mapping)) assert.equal(h.button(label).disabled, action !== code, `${action}: ${code}`);
    assert.equal(h.node(AntD.Select).disabled, action !== "agent"); assert.equal(h.node(AntD.Input.TextArea).disabled, action !== "instruction");
    assert.equal(h.node(AntD.Modal).okButtonProps.disabled, action !== "submit");
  }
});

test("confirmation uses actual AntD Modal, repeats original source and estimate, requires consent, and cancel submits zero times", () => {
  const f = fixture({ confirmation: true }), h = harness(f); h.render();
  let modal = h.node(AntD.Modal);
  assert.equal(modal.okText, "确认并提交一次"); assert.equal(modal.mask.closable, false); assert.equal(modal.okButtonProps.disabled, true);
  const body = h.renderModalChildren();
  assert.match(body, /本次提交原来源正文/); assert.match(body, /&lt;script&gt;private/); assert.ok(body.includes(origin.maximumEstimatedCostNanos));
  assert.ok(body.includes("非销售报价，非实际扣费"));
  modal.onOk(); assert.deepEqual(f.calls, []);
  h.node(AntD.Checkbox).onChange({ target: { checked: true } }); assert.deepEqual(f.calls, [["setAcknowledged", true]]);
  f.patch({ acknowledged: true }); h.render(); modal = h.node(AntD.Modal); assert.equal(modal.okButtonProps.disabled, false);
  // AntD's real cancel callback delegates revocation to the injected controller.
  modal.onCancel(); assert.deepEqual(f.calls, [["setAcknowledged", true], ["cancelConfirmation"]]);
  assert.equal(f.calls.filter(([name]) => name === "confirmSubmit").length, 0);
  // Publish the controller's cancellation snapshot; even a held old OK handler is fenced.
  f.patch({ confirmation: false, acknowledged: false }); modal.onOk(); assert.equal(f.calls.filter(([name]) => name === "confirmSubmit").length, 0);
  f.patch({ confirmation: true, acknowledged: true }); h.render(); modal = h.node(AntD.Modal);
  modal.onOk(); assert.equal(f.calls.filter(([name]) => name === "confirmSubmit").length, 1);
  f.patch({ acknowledged: false }); modal.onOk(); assert.equal(f.calls.filter(([name]) => name === "confirmSubmit").length, 1);
  f.patch({ acknowledged: true, preview: { ...f.view.getSnapshot().preview, modelExecutionConfigured: false } });
  h.render(); assert.equal(h.node(AntD.Modal).okButtonProps.disabled, true); h.node(AntD.Modal).onOk();
  assert.equal(f.calls.filter(([name]) => name === "confirmSubmit").length, 1);
});

test("only explicit current read/terminal acknowledgement dispatch; output is escaped and uses complete field comparisons", () => {
  // Reverse property insertion order: matching is semantic, never JSON order.
  const reordered = Object.fromEntries(Object.entries(origin).reverse()); reordered.document = Object.fromEntries(Object.entries(origin.document).reverse());
  const f = fixture(resultPatch({ recovery: { origin: reordered, request, documentCurrent: true } })), h = harness(f);
  const html = h.render(); assert.match(html, /&lt;script&gt;private-output\(\)/); assert.doesNotMatch(html, /<script>private-output/);
  assert.equal(h.button("读取当前授权结果").disabled, false); h.button("读取当前授权结果").onClick();
  h.button("重新核验终态并结束原请求").onClick();
  assert.deepEqual(f.calls, [["readResult"], ["acknowledgeRecovery"]]);
});

test("unknown/reserved, failed, expired, changed source and current=false never expose old output", () => {
  const cases = [
    ...["queued", "running"].map(status => ({ name: status, patch: resultPatch({ run: { origin, run: { ...run, status, budgetStatus: "reserved" } }, recovery: { origin, request: { ...request, status, budgetStatus: "reserved" }, documentCurrent: true } }), ack: false })),
    { name: "unknown", patch: resultPatch({ run: { origin, run: { ...run, status: "unknown", budgetStatus: "reserved" } }, recovery: { origin, request: { ...request, status: "unknown", budgetStatus: "reserved" }, documentCurrent: true } }), ack: false, message: "结果未知，费用仍可能预留" },
    { name: "failed", patch: resultPatch({ run: { origin, run: { ...run, status: "failed", budgetStatus: "released" } }, recovery: { origin, request: { ...request, status: "failed", budgetStatus: "released" }, documentCurrent: true } }), ack: true },
    { name: "expired", patch: resultPatch({ run: { origin, run: { ...run, expiresAt: "2000-01-01T00:00:00.000Z" } }, recovery: { origin, request: { ...request, expiresAt: "2000-01-01T00:00:00.000Z" }, documentCurrent: true } }), ack: true, message: "原结果已过期" },
    { name: "current=false", patch: resultPatch({ recovery: { origin, request, documentCurrent: false } }), ack: true, message: "原来源已变化，仅显示恢复元数据" },
    { name: "no source", patch: resultPatch({ source: null }), ack: true },
    { name: "old revision", patch: resultPatch({ source: { ...initial().source, revision: 8 } }), ack: true },
    { name: "changed hash", patch: resultPatch({ source: { ...initial().source, bodySha256: "e".repeat(64) } }), ack: true },
    { name: "changed range", patch: resultPatch({ source: { ...initial().source, start: 21 } }), ack: true },
    { name: "no content", patch: resultPatch({ recovery: { origin, request: { ...request, contentAvailable: false }, documentCurrent: true } }), ack: true }
  ];
  for (const item of cases) {
    const f = fixture(item.patch), h = harness(f), html = h.render();
    assert.doesNotMatch(html, /private-output|当前授权生成结果/, item.name);
    assert.equal(h.button("读取当前授权结果").disabled, true, item.name);
    assert.equal(h.button("重新核验终态并结束原请求").disabled, !item.ack, item.name);
    h.button("读取当前授权结果").onClick(); assert.deepEqual(f.calls, [], item.name);
    assert.equal(h.button("按原标识查回元数据").disabled, false); h.button("按原标识查回元数据").onClick(); assert.deepEqual(f.calls, [["recover"]]);
    if (item.message) assert.ok(html.includes(item.message), item.name);
  }
});

test("mismatched result origins, overlong output and stale event gates cannot display or dispatch old content", () => {
  for (const patch of [
    { run: { origin: { ...origin, maximumEstimatedCostNanos: "1" }, run } },
    { run: { origin: { ...origin, agentPublicationEpoch: 20 }, run } },
    { run: { origin: { ...origin, document: { ...origin.document, sectionSha256: "e".repeat(64) } }, run } },
    { run: { origin, run: { ...run, id: "other-run" } } },
    { run: { origin, run: { ...run, output: "private-output".repeat(6000) } } }
  ]) {
    const f = fixture(resultPatch(patch)), h = harness(f); assert.doesNotMatch(h.render(), /private-output|当前授权生成结果/);
  }
  const f = fixture({ ...resultPatch(), confirmation: true, acknowledged: true }), h = harness(f); h.render();
  const read = h.button("读取当前授权结果").onClick, ack = h.button("重新核验终态并结束原请求").onClick, submit = h.node(AntD.Modal).onOk;
  f.patch({ recovery: { origin, request: { ...request, status: "unknown", budgetStatus: "reserved" }, documentCurrent: false }, acknowledged: false });
  read(); ack(); submit(); assert.deepEqual(f.calls, []);
  f.patch({ hasNextAgents: false }); h.button("读取下一页 Agent").onClick(); assert.deepEqual(f.calls, []);
});

test("all availability states are human readable; absent model configuration prevents confirmation", () => {
  const f = fixture(), h = harness(f);
  for (const [availability, message] of Object.entries({ unchecked: "尚未检查", ready: "已发布且兼容", unpublished: "尚未发布", incompatible: "不兼容", not_configured: "模型执行待配置", unavailable: "当前不可用" })) {
    f.patch({ availability }); assert.ok(h.render().includes(message), availability);
  }
  f.patch({ preview: { origin, inputFields: ["source", "instruction"], modelExecutionConfigured: false } });
  assert.match(h.render(), /模型执行待配置，当前不能提交生成/); assert.equal(h.button("核对来源与内部估算").disabled, true);
  h.button("核对来源与内部估算").onClick(); assert.deepEqual(f.calls, []);
});
