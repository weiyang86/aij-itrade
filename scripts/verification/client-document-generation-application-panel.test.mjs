import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

// Offline behavioral unit tests: actual React hooks/JSX and AntD components,
// with explicit calls to the controls' callbacks and registered cleanup.
// SSR does not mount a portal or prove subscription commits, browser focus,
// actual unmount timing, viewport layout or native behavior; root owns those.
const require = createRequire(resolve("apps/web/package.json"));
const React = require("react"), AntD = require("antd"), runtime = require("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server");
function compile(path, load) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(path, "utf8"), {
    fileName: path, reportDiagnostics: true, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true
    }
  });
  assert.deepEqual(diagnostics, []);
  const exports = {};
  new Function("require", "exports", outputText)(load, exports);
  return exports;
}
const adminPath = resolve("apps/web/app/components/admin-api.ts");
const { adminTheme } = compile(adminPath, createRequire(adminPath));
const scope = "private-auth-source-context", actions = ["compare-result", "confirm-application", "apply-result"];
const labels = {
  compare: "按当前结果比较章节替换", confirm: "核对并确认应用到全文草稿",
  title: "确认应用生成结果到全文草稿", ok: "确认应用到草稿", cancel: "取消，保留比较"
};
const notice = "仅应用到全文草稿，仍需在原编辑器明确保存；不会重新生成或自动保存。";
const origin = Object.freeze({
  format: "aij-document-generation-v1", document: Object.freeze({
    format: "aij-document-section-source-v1", indexFormat: "aij-plain-sections-v1",
    documentId: "10000000-0000-4000-8000-000000000001", revision: 17,
    bodySha256: "a".repeat(64), sectionId: "section-3", start: 51, end: 131, sectionSha256: "b".repeat(64)
  }), agentId: "20000000-0000-4000-8000-000000000002", agentVersionId: "original-agent-version",
  agentRevision: 19, agentPublicationEpoch: 23, catalogVersion: 29, modelCode: "original-model", modelRevision: 31,
  instructionSha256: "c".repeat(64), inputSha256: "d".repeat(64), maximumEstimatedCostNanos: "9223372036854775807"
});
const rawBody = " \n# 私有全文\n<script>doNotExecute()</script>\n😀尾部\n ";
function application(patch = {}) {
  return Object.freeze({
    runId: "original-private-run", createdAt: "2026-11-01T01:02:03.456Z", expiresAt: "2099-01-01T00:00:00.000Z",
    origin, outputSha256: "e".repeat(64), comparison: Object.freeze({
      documentId: origin.document.documentId, expectedRevision: 17, sourceSha256: origin.document.bodySha256,
      sectionId: "section-3", body: rawBody, changed: true
    }), confirmation: false, ...patch
  });
}
function fixture(patch = {}) {
  let state = Object.freeze({ contextKey: scope, busy: false, allowed: actions,
    issue: "私有问题", notice: "私有通知", application: application(), ...patch });
  const calls = [], listeners = new Set();
  const view = {
    getSnapshot: () => state,
    subscribe: notify => { listeners.add(notify); return () => listeners.delete(notify); },
    compareResult: async () => { calls.push("compare"); },
    requestApplyConfirmation: async () => { calls.push("confirm"); },
    cancelApplyConfirmation: () => { calls.push("cancel"); },
    applyComparedResult: async () => { calls.push("apply"); },
    suspend: () => { calls.push("suspend"); }
  };
  return { view, calls, patch: patch => {
    state = Object.freeze({ ...state, ...patch });
    for (const notify of listeners) notify();
  } };
}
function harness(f, retainBinding = false) {
  let nodes = [], effects = [];
  // Explicit unit model of the one committed binding ref across SSR renders.
  // This does not claim a real browser commit; root separately mounts the UI.
  let bindingRef;
  const trackedRuntime = { ...runtime };
  for (const name of ["jsx", "jsxs"]) trackedRuntime[name] = (...args) => {
    const element = runtime[name](...args); nodes.push(element); return element;
  };
  const observedReact = { ...React, useRef: initial => {
    const ref = React.useRef(initial);
    if (!retainBinding) return ref;
    bindingRef ??= ref;
    return bindingRef;
  }, useLayoutEffect: (effect, deps) => {
    effects.push(effect); React.useLayoutEffect(effect, deps);
  } };
  const path = resolve("apps/web/app/components/client-document-generation-application-panel.tsx");
  const actualRequire = createRequire(path);
  const { ClientDocumentGenerationApplicationPanel: Panel } = compile(path, name =>
    name === "react" ? observedReact : name === "react/jsx-runtime" ? trackedRuntime :
      name === "./admin-api" ? { adminTheme } : actualRequire(name));
  return {
    render(contextKey = scope, view = f.view) {
      nodes = []; effects = [];
      return renderToStaticMarkup(React.createElement(Panel, { contextKey, view }));
    },
    button(label) {
      const node = nodes.find(n => n.type === AntD.Button && n.props.children === label);
      assert.ok(node, label); return node.props;
    },
    modal() { return nodes.find(n => n.type === AntD.Modal)?.props; },
    modalBody() {
      const modal = this.modal(); assert.ok(modal);
      return renderToStaticMarkup(React.createElement(AntD.ConfigProvider, { theme: adminTheme }, modal.children));
    },
    nodes: () => nodes,
    setupRegisteredEffects() { return effects.map(effect => effect()).filter(cleanup => typeof cleanup === "function"); }
  };
}

test("actual React/AntD renders raw readonly full draft, complete provenance and separate save notice", () => {
  // Extra runtime fields must never leak via JSON serialization of a structural type.
  const app = application({ session: "SECRET_SESSION", validationKey: "SECRET_VALIDATION", origin: {
    ...origin, authPin: "SECRET_AUTH_PIN", document: { ...origin.document, session: "SECRET_DOCUMENT_SESSION" }
  } });
  const f = fixture({ application: app }), h = harness(f), html = h.render();
  assert.ok(html.includes(notice)); assert.ok(html.includes("章节生成结果比较与应用"));
  assert.ok(html.includes("&lt;script&gt;doNotExecute()&lt;/script&gt;"));
  assert.ok(!html.includes("<script>doNotExecute()")); assert.ok(!html.includes("SECRET_"));
  const body = h.nodes().find(n => n.type === "pre");
  assert.equal(body.props.children, rawBody); assert.equal(body.props.tabIndex, 0);
  assert.equal(body.props.style.whiteSpace, "pre-wrap"); assert.equal(body.props.style.overflow, "auto");
  for (const value of [app.runId, app.createdAt, app.expiresAt, app.outputSha256,
    ...Object.values(origin).filter(v => typeof v === "string"),
    ...Object.values(origin.document).filter(v => typeof v === "string")]) assert.ok(html.includes(value), value);
  for (const text of ["v17", "[51, 131)", "v19", "23 / 29", "v31"]) assert.ok(html.includes(text), text);
  assert.equal(h.nodes().find(n => n.type === AntD.ConfigProvider).props.theme, adminTheme);
  assert.equal(h.nodes().some(n => n.type === AntD.Input || n.type === AntD.Input.TextArea), false);
  assert.deepEqual(f.calls, []);
});

test("null and mismatched props immediately mask private text, notices and Modal JSX", () => {
  const f = fixture({ application: application({ confirmation: true }) }), h = harness(f);
  assert.ok(h.render().includes("私有问题")); assert.ok(h.modal()?.open);
  for (const contextKey of [null, "other-role-session-source"]) {
    assert.equal(h.render(contextKey), ""); assert.deepEqual(h.nodes(), []); assert.equal(h.modal(), undefined);
  }
  f.patch({ contextKey: null }); assert.equal(h.render(), "");
  assert.deepEqual(f.calls, []);
});

test("all four explicit actions invoke only the current injected methods in the same scope", () => {
  const f = fixture(), h = harness(f); h.render();
  const heldCompare = h.button(labels.compare).onClick;
  // Ensure callbacks look up methods at invocation, rather than capturing a function.
  f.view.compareResult = async () => { f.calls.push("current-compare"); };
  heldCompare(); h.button(labels.confirm).onClick();
  f.patch({ application: application({ confirmation: true }) }); h.render();
  h.modal().onOk(); h.modal().onCancel();
  assert.deepEqual(f.calls, ["current-compare", "confirm", "apply", "cancel"]);
});

test("real controls honor each allowed action; read-only comparison never confirms or applies", () => {
  for (const [allowed, compareDisabled, confirmDisabled, okDisabled] of [
    [[], true, true, true], [["compare-result"], false, true, true],
    [["confirm-application"], true, false, true], [["apply-result"], true, true, false]
  ]) {
    const f = fixture({ allowed, application: application({ confirmation: true }) }), h = harness(f); h.render();
    assert.equal(h.button(labels.compare).disabled, compareDisabled);
    assert.equal(h.button(labels.confirm).disabled, confirmDisabled);
    assert.equal(h.modal().okButtonProps.disabled, okDisabled);
    h.button(labels.compare).onClick(); h.button(labels.confirm).onClick(); h.modal().onOk();
    assert.deepEqual(f.calls, [...(!compareDisabled ? ["compare"] : []), ...(!confirmDisabled ? ["confirm"] : []), ...(!okDisabled ? ["apply"] : [])]);
  }
});

test("held callbacks re-read actual context, busy state and permissions even without a rerender", () => {
  const app = application({ confirmation: true }), f = fixture({ application: app }), h = harness(f); h.render();
  const held = [h.button(labels.compare).onClick, h.button(labels.confirm).onClick, h.modal().onOk];
  for (const patch of [
    { busy: true, allowed: actions, contextKey: scope },
    { busy: false, allowed: [], contextKey: scope },
    { busy: false, allowed: actions, contextKey: "changed-scope" },
    { busy: false, allowed: actions, contextKey: null }
  ]) {
    f.patch(patch); held.forEach(call => call()); assert.deepEqual(f.calls, []);
  }
  f.patch({ contextKey: scope, allowed: actions, busy: false }); held.forEach(call => call());
  assert.deepEqual(f.calls, ["compare", "confirm", "apply"]);
});

test("superseded or removed comparison fences held request, OK and cancel callbacks", () => {
  const f = fixture({ application: application({ confirmation: true }) }), h = harness(f); h.render();
  const confirm = h.button(labels.confirm).onClick, { onOk, onCancel } = h.modal();
  for (const app of [application({ runId: "new-run", confirmation: true }), application({ confirmation: false }), null]) {
    f.patch({ application: app }); confirm(); onOk(); onCancel(); assert.deepEqual(f.calls, []);
  }
});

test("changed=false and missing comparison show no confirmation Modal and cannot request/apply", () => {
  const app = application({ confirmation: true });
  const same = application({ ...app, comparison: { ...app.comparison, changed: false } });
  const f = fixture({ application: same }), h = harness(f);
  assert.ok(h.render().includes("替换结果与当前全文相同，无需应用。"));
  assert.equal(h.modal(), undefined); assert.equal(h.button(labels.confirm).disabled, true);
  h.button(labels.confirm).onClick(); assert.deepEqual(f.calls, []);
  f.patch({ application: null }); assert.ok(h.render().includes("请先主动读取当前授权生成结果"));
  assert.equal(h.button(labels.confirm).disabled, true); h.button(labels.confirm).onClick();
  h.button(labels.compare).onClick(); assert.deepEqual(f.calls, ["compare"]);
});

test("expiry and invalid timestamps hide body/Modal and prevent every application action", () => {
  for (const expiresAt of ["2000-01-01T00:00:00.000Z", "invalid-date"]) {
    const f = fixture({ application: application({ confirmation: true, expiresAt }) }), h = harness(f), html = h.render();
    assert.ok(html.includes("原结果已过期")); assert.ok(!html.includes("doNotExecute")); assert.equal(h.modal(), undefined);
    assert.equal(h.button(labels.compare).disabled, true); assert.equal(h.button(labels.confirm).disabled, true);
    h.button(labels.compare).onClick(); h.button(labels.confirm).onClick(); assert.deepEqual(f.calls, []);
  }
});

test("expiry is rechecked at click time, including the exact expiry boundary", () => {
  const originalNow = Date.now, deadline = originalNow() + 60_000;
  try {
    Date.now = () => deadline - 1;
    const f = fixture({ application: application({ confirmation: true, expiresAt: new Date(deadline).toISOString() }) }), h = harness(f); h.render();
    const compare = h.button(labels.compare).onClick, confirm = h.button(labels.confirm).onClick, modal = h.modal();
    assert.equal(modal.okButtonProps.disabled, false);
    Date.now = () => deadline; compare(); confirm(); modal.onOk(); assert.deepEqual(f.calls, []);
    modal.onCancel(); assert.deepEqual(f.calls, ["cancel"]);
  } finally { Date.now = originalNow; }
});

test("busy cancellation remains reachable and delegates fencing to the view without saving", () => {
  const app = application({ confirmation: true }), f = fixture({ busy: true, allowed: [], application: app }), h = harness(f); h.render();
  const modal = h.modal();
  assert.equal(h.button(labels.compare).disabled, true); assert.equal(h.button(labels.confirm).disabled, true);
  assert.equal(modal.confirmLoading, true); assert.equal(modal.okButtonProps.disabled, true);
  assert.notEqual(modal.cancelButtonProps?.disabled, true); assert.notEqual(modal.closable, false);
  modal.onOk(); assert.deepEqual(f.calls, []);
  // The original controller publishes cancellation; an old OK callback is then fenced.
  f.view.cancelApplyConfirmation = () => {
    f.calls.push("cancel"); f.patch({ busy: false, allowed: actions, application: application({ confirmation: false }) });
  };
  modal.onCancel(); modal.onOk(); modal.onCancel(); assert.deepEqual(f.calls, ["cancel"]);
});

test("Modal uses exact labels, bounded body scrolling and separate reachable wrapping footer", () => {
  const f = fixture({ application: application({ confirmation: true }) }), h = harness(f); h.render();
  const modal = h.modal(), html = h.modalBody();
  assert.equal(modal.title, labels.title); assert.equal(modal.okText, labels.ok); assert.equal(modal.cancelText, labels.cancel);
  assert.equal(modal.mask.closable, false); assert.equal(modal.destroyOnHidden, true);
  assert.equal(modal.styles.body.overflowY, "auto"); assert.equal(modal.styles.body.maxHeight, "60dvh");
  assert.equal(modal.styles.footer.flexWrap, "wrap"); assert.equal(modal.width, "min(720px, calc(100vw - 32px))");
  assert.ok(html.includes(notice)); assert.ok(html.includes("&lt;script&gt;doNotExecute()&lt;/script&gt;"));
  assert.ok(html.includes("tabindex=\"0\""));
  for (const label of [labels.compare, labels.confirm]) {
    assert.equal(h.button(label).style.whiteSpace, "normal"); assert.equal(h.button(label).style.height, "auto");
  }
});

test("render/effect setup never requests data; registered unmount cleanup suspends once and fences held handlers", () => {
  const f = fixture({ application: application({ confirmation: true }) }), h = harness(f); h.render();
  const held = [h.button(labels.compare).onClick, h.button(labels.confirm).onClick, h.modal().onOk, h.modal().onCancel];
  const cleanups = h.setupRegisteredEffects(); assert.deepEqual(f.calls, []); assert.equal(cleanups.length, 1);
  cleanups[0](); cleanups[0](); held.forEach(call => call()); assert.deepEqual(f.calls, ["suspend"]);
});

test("held compare cannot invoke a replacement view with the same context", () => {
  const a = fixture({ application: null }), b = fixture({ application: null }), h = harness(a, true);
  h.render(); const oldCleanup = h.setupRegisteredEffects()[0];
  const heldCompare = h.button(labels.compare).onClick;
  h.render(scope, b.view); h.setupRegisteredEffects();
  heldCompare(); assert.deepEqual(a.calls, []); assert.deepEqual(b.calls, []);
  oldCleanup(); oldCleanup();
  assert.deepEqual(a.calls, ["suspend"]); assert.deepEqual(b.calls, []);
  heldCompare(); h.button(labels.compare).onClick();
  assert.deepEqual(b.calls, ["compare"], "old cleanup must not deactivate the replacement binding");
});

test("shared immutable comparison cannot authorize old confirm, OK or cancel across view rebind", () => {
  const app = application({ confirmation: true });
  const a = fixture({ application: app }), b = fixture({ application: app }), h = harness(a, true);
  h.render(); const oldCleanup = h.setupRegisteredEffects()[0];
  const held = [h.button(labels.confirm).onClick, h.modal().onOk, h.modal().onCancel];
  h.render(scope, b.view); const newCleanup = h.setupRegisteredEffects()[0];
  held.forEach(call => call()); assert.deepEqual(a.calls, []); assert.deepEqual(b.calls, []);
  oldCleanup(); held.forEach(call => call());
  h.button(labels.confirm).onClick(); h.modal().onOk(); h.modal().onCancel();
  assert.deepEqual(a.calls, ["suspend"]); assert.deepEqual(b.calls, ["confirm", "apply", "cancel"]);
  const fresh = [h.button(labels.confirm).onClick, h.modal().onOk, h.modal().onCancel];
  newCleanup(); newCleanup(); fresh.forEach(call => call());
  assert.deepEqual(b.calls, ["confirm", "apply", "cancel", "suspend"]);
});
