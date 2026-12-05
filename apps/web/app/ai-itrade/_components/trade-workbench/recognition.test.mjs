import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, name) => String(name) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createRecognitionController, recognitionFailure } = require("./recognition-state.ts");
const { createTradeRecognitionApi } = require("./recognition-api.ts");
const { TradeRecognitionPanel } = require("./recognition-panel.tsx");
const { TradeDocumentsPanel } = require("./trade-documents-panel.tsx");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

const document = () => ({ id: "record-1", enterpriseId: "enterprise-1", ownerMemberId: "member-1", revision: 1,
  sourceMode: "text", file: null, draft: { documentType: "contract", text: "😀 USD 100", fields: [] }, step: 2,
  synthetic: false, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() });
const detail = (patch = {}) => ({ recognition: { id: "recognition-1", recordId: "record-1", enterpriseId: "enterprise-1",
  sourceRevision: 1, sourceIsCurrent: true, requestedByCurrentMember: true, runId: "run-1", status: "succeeded",
  promptVersion: "itrade-trade-recognition/v1", parseErrorCode: null, reviewedRevision: null,
  createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(), ...patch },
  suggestion: { documentType: "contract", summary: "<script>safe text</script>", fields: [{ id: "amount", label: "金额", value: "USD 100", quote: "USD 100", occurrence: 1, start: 3, end: 10 }] },
  review: null, reviewerMemberId: null, traceId: "trace-1" });
const access = (patch = {}) => ({ operate: true, execute: true, readRun: true, sourceDirty: false, documentBusy: false, ...patch });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(options = {}) {
  const calls = [], reviewed = [];
  const api = {
    list: async (...args) => { calls.push(["list", ...args]); return { items: [detail().recognition], total: 1, page: args[2], pageSize: 20 }; },
    detail: async (...args) => { calls.push(["detail", ...args]); return detail(); },
    submit: async (...args) => { calls.push(["submit", ...args]); return detail(); },
    refresh: async (...args) => { calls.push(["refresh", ...args]); return detail(); },
    review: async (...args) => { calls.push(["review", ...args]); return { ...detail({ reviewedRevision: 2, sourceIsCurrent: false }), review: args[2].review,
      reviewerMemberId: "member-1", document: { ...document(), revision: 2, draft: { ...document().draft, fields: args[2].review.fields.map(field => ({ ...field, provenance: "manual" })) } } }; }
  };
  const controller = createRecognitionController({ api, document: document(), access: access(), requestKey: () => "test-key-1234567890", onReviewed: value => reviewed.push(value), ...options });
  return { controller, api, calls, reviewed };
}
async function open(f) { await f.controller.open("recognition-1"); }
function edit(f, value = "USD 101") { const editor = f.controller.getSnapshot().editor; f.controller.edit({ ...editor, fields: editor.fields.map(field => ({ ...field, value })) }); }

test("submit contains only saved revision and idempotency key; never client raw source or scope identity", async () => {
  const f = fixture(); await f.controller.submit();
  assert.deepEqual(f.calls[0].slice(0, 3), ["submit", "record-1", { enterpriseId: "enterprise-1", expectedRevision: 1, idempotencyKey: "test-key-1234567890" }]);
  assert.equal(f.controller.getSnapshot().detail.recognition.runId, "run-1"); assert.ok(f.controller.getSnapshot().notice.includes("未写入"));
});

test("empty/unextracted/unsupported source, model permissions and dirty source prevent admission", async () => {
  for (const patch of [{ execute: false }, { operate: false }, { sourceDirty: true }, { documentBusy: true }]) {
    const f = fixture({ access: access(patch) }); await f.controller.submit(); assert.equal(f.calls.length, 0);
  }
  for (const draft of [{ ...document().draft, text: "" }, { ...document().draft, documentType: "invalid" }]) {
    const f = fixture({ document: { ...document(), sourceMode: "file", draft } }); await f.controller.submit(); assert.equal(f.calls.length, 0);
  }
});

test("uncertain submission retries the same key and simultaneous clicks submit once", async () => {
  let keys = 0, attempts = 0; const f = fixture({ requestKey: () => `test-key-${++keys}-123456789` }), waiting = deferred();
  f.api.submit = async (_id, input) => { attempts++; f.calls.push(input); if (attempts === 1) return waiting.promise; return detail(); };
  const pending = f.controller.submit(); await f.controller.submit(); assert.equal(attempts, 1);
  waiting.reject({ status: 503 }); await pending; assert.equal(f.controller.getSnapshot().uncertain, true);
  await f.controller.submit(); assert.equal(keys, 1); assert.equal(f.calls[0].idempotencyKey, f.calls[1].idempotencyKey);
  await f.controller.submit(); assert.equal(keys, 2, "new paid request requires another explicit click after a confirmed response");
});

test("same-account permission changes and refresh retain dirty human values", async () => {
  const f = fixture(); await open(f); edit(f);
  f.controller.update(document(), access({ operate: false, execute: false })); await f.controller.save(); assert.equal(f.calls.filter(call => call[0] === "review").length, 0);
  assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101");
  f.controller.update(document(), access()); await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101"); assert.equal(f.controller.getSnapshot().dirty, true);
  await f.controller.open("other"); assert.equal(f.calls.filter(call => call[0] === "detail").length, 1, "dirty input blocks history replacement");
});

test("only explicit new request abandons an uncertain key after a source revision change", async () => {
  let keys = 0; const f = fixture({ requestKey: () => `test-key-${++keys}-123456789` });
  f.api.submit = async (_id, input) => { f.calls.push(input); throw { status: 503 }; };
  await f.controller.submit(); f.controller.update({ ...document(), revision: 2 }, access());
  await f.controller.submit(); assert.equal(f.calls[0].idempotencyKey, f.calls[1].idempotencyKey);
  await f.controller.newRequest(); assert.notEqual(f.calls[1].idempotencyKey, f.calls[2].idempotencyKey); assert.equal(keys, 2);
});

test("a newer source revision or dirty main document prevents write-back without replacing editor", async () => {
  const f = fixture(); await open(f); edit(f);
  f.controller.update({ ...document(), revision: 2, draft: { ...document().draft, text: "人工新版本" } }, access());
  await f.controller.save(); assert.equal(f.calls.filter(call => call[0] === "review").length, 0); assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101");
  f.controller.update(document(), access({ sourceDirty: true })); await f.controller.save(); assert.equal(f.calls.filter(call => call[0] === "review").length, 0);
});

test("same-identity API replacement cancels old responses and keeps human input", async () => {
  const f = fixture(); await open(f); edit(f); const waiting = deferred(); f.api.refresh = () => waiting.promise;
  const pending = f.controller.refresh(); f.controller.update(document(), access({ operate: false }), { ...f.api });
  waiting.resolve(detail()); await pending; assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101");
  assert.equal(f.controller.getSnapshot().dirty, true); assert.equal(f.controller.getSnapshot().pending, null);
});

test("409 keeps review input and does not claim a saved document", async () => {
  const f = fixture(); await open(f); edit(f); f.api.review = async () => { throw { status: 409 }; };
  await f.controller.save(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101"); assert.equal(f.reviewed.length, 0);
});

test("confirmed review appends via server response and preserves immutable suggestion", async () => {
  const f = fixture(); await open(f); edit(f); await f.controller.save();
  const call = f.calls.find(call => call[0] === "review"); assert.equal(call[3].expectedRevision, 1); assert.equal(call[3].review.fields[0].value, "USD 101");
  assert.equal(f.controller.getSnapshot().detail.suggestion.fields[0].value, "USD 100"); assert.equal(f.controller.getSnapshot().detail.recognition.reviewedRevision, 2);
  assert.equal(f.reviewed.length, 1); assert.equal(f.reviewed[0].revision, 2); assert.equal(f.controller.getSnapshot().dirty, false);
});

test("human review can remove a model field and add a manual field without altering its original evidence", async () => {
  const f = fixture(); await open(f);
  f.controller.edit({ ...f.controller.getSnapshot().editor, fields: [{ id: "manual-new", label: "人工新增", value: "人工确认值" }] });
  await f.controller.save(); const call = f.calls.find(call => call[0] === "review");
  assert.deepEqual(call[3].review.fields, [{ id: "manual-new", label: "人工新增", value: "人工确认值" }]);
  assert.equal(f.controller.getSnapshot().detail.suggestion.fields[0].quote, "USD 100");
});

test("401 clears private state, operate-only 403 keeps same-identity editor, cancellation never impersonates 401", async () => {
  for (const error of [{ status: 401 }, { status: 403 }, { code: "UI_RESPONSE_STALE" }, Object.assign(new Error("cancelled"), { name: "AbortError" })]) {
    const f = fixture(); await open(f); edit(f); f.api.review = async () => { throw error; }; await f.controller.save();
    if (error.status === 401) { assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor, null); }
    else { assert.equal(f.controller.getSnapshot().editor.fields[0].value, "USD 101"); assert.equal(f.controller.getSnapshot().dirty, true); }
  }
});

test("identity disposal drops late success and late denial without invoking the old onReviewed sink", async () => {
  for (const denied of [false, true]) {
    const f = fixture(); await open(f); edit(f); const waiting = deferred(), original = f.api.review;
    f.api.review = () => waiting.promise; const pending = f.controller.save(); f.controller.dispose();
    if (denied) waiting.reject({ status: 401 }); else waiting.resolve(await original("record-1", "recognition-1", { review: f.controller.getSnapshot().editor ?? { documentType: "contract", summary: "", fields: [] } }));
    await pending; assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.reviewed.length, 0); assert.equal(f.controller.getSnapshot().error, "");
  }
});

test("wrong enterprise/record/type and forged evidence responses never become selectable suggestions", async () => {
  for (const transform of [value => ({ ...value, recognition: { ...value.recognition, enterpriseId: "foreign" } }),
    value => ({ ...value, recognition: { ...value.recognition, recordId: "foreign" } }),
    value => ({ ...value, suggestion: { ...value.suggestion, documentType: "customs" } }),
    value => ({ ...value, suggestion: { ...value.suggestion, fields: [{ ...value.suggestion.fields[0], quote: "forged!" }] } })]) {
    const f = fixture(); f.api.detail = async () => transform(detail()); await open(f); assert.equal(f.controller.getSnapshot().detail, null);
  }
});

test("failed and unknown original states never manufacture suggestions or automatically submit a new request", async () => {
  for (const status of ["failed", "unknown"]) {
    const f = fixture(); f.api.detail = f.api.refresh = async () => ({ ...detail({ status }), suggestion: null });
    await open(f); await f.controller.refresh(); await f.controller.save();
    assert.equal(f.controller.getSnapshot().detail.recognition.status, status); assert.equal(f.controller.getSnapshot().editor, null);
    assert.equal(f.calls.filter(call => call[0] === "submit" || call[0] === "review").length, 0);
  }
});

test("SDK adapter shares original fence and late 401 becomes cancellation without notifying the new session", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const client = async (path, init) => { calls.push({ path, init }); return detail(); };
  const api = createTradeRecognitionApi(client, fence, () => denied++);
  await api.submit("record-1", { enterpriseId: "enterprise-1", expectedRevision: 1, idempotencyKey: "test-key-1234567890" });
  await api.refresh("enterprise-1", "record-1", "recognition-1");
  assert.equal(calls[0].path, "/client/plugins/ai-itrade/trade-documents/record-1/recognitions"); assert.equal(calls[1].init.method, "POST");
  const waiting = deferred(), late = createTradeRecognitionApi(() => waiting.promise, fence, () => denied++);
  const pending = late.detail("enterprise-1", "record-1", "recognition-1"); fence.invalidate(); fence.activate(); waiting.reject({ status: 401 });
  await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0);
});

test("panel renders honest source/model permission blockers and retains original manual report component", () => {
  const f = fixture(); const props = { api: f.api, document: { ...document(), draft: { ...document().draft, text: "" } }, sourceDirty: false, documentBusy: false,
    permissions: { view: true, operate: true }, executeAllowed: false, readRunAllowed: false, sessionKey: "session-1" };
  const html = renderToStaticMarkup(React.createElement(TradeRecognitionPanel, props));
  for (const label of ["可核对文字", "缺少模型执行权限", "缺少模型运行读取权限", "识别文档（AI）", "不代表风险分析报告"]) assert.ok(html.includes(label));
  assert.equal(f.calls.length, 0, "render performs no model or API requests");
  assert.equal(renderToStaticMarkup(React.createElement(TradeRecognitionPanel, { ...props, permissions: { view: false, operate: false } })), "");
  const source = ["recognition-panel.tsx", "recognition-state.ts", "recognition-api.ts"].map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|localStorage|sessionStorage|fetch\(/);
  const panel = readFileSync(new URL("trade-documents-panel.tsx", import.meta.url), "utf8"); assert.ok(panel.includes("TradeReportsPanel")); assert.ok(panel.includes("!current.dirty && !current.busy"));
  assert.ok(panel.includes("key={`${sessionKey}:${enterprise.id}:${state.active.id}`}")); assert.equal(typeof TradeDocumentsPanel, "function");
  assert.ok(recognitionFailure({ status: 409 }).includes("输入仍保留"));
});
