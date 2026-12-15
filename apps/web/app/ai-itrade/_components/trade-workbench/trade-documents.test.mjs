import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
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
const { TradeDocumentsSession } = require("./documents-model.ts");
const { TradeWorkbench } = require("./trade-workbench.tsx");
const { TradeDocumentsPanel, TradeDocumentsView } = require("./trade-documents-panel.tsx");
const { displayFileName } = require("../file-display-name.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { activeSource } = require("./model.ts");

const draft = (text = "人工贸易原文") => ({ documentType: "contract", text, fields: [{ id: "amount", label: "金额", value: "100", provenance: "manual" }] });
const file = { id: "file-1", originalName: "真实合同.pdf", mimeType: "application/pdf", size: 123, status: "active" };
const saved = (overrides = {}) => ({ id: "record-1", enterpriseId: "enterprise-1", ownerMemberId: "member-1", revision: 1,
  sourceMode: "text", file: null, draft: draft(), step: 2, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z", synthetic: false, ...overrides });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture(upload) {
  const calls = [];
  let document = null;
  const api = {
    list: async (enterpriseId, page, pageSize) => { calls.push(["list", enterpriseId, page]); return { items: document ? [document] : [], total: document ? 1 : 0, page, pageSize }; },
    create: async input => { calls.push(["create", input]); document = saved({ draft: input.draft, step: input.step, sourceMode: input.sourceMode, file: input.fileAssetId ? file : null }); return document; },
    read: async (enterpriseId, id) => { calls.push(["read", enterpriseId, id]); return document ?? saved(); },
    update: async (id, input) => { calls.push(["update", id, input]); document = saved({ draft: input.draft, step: input.step, revision: input.expectedRevision + 1 }); return document; },
    versions: async (enterpriseId, id) => { calls.push(["versions", enterpriseId, id]); return [{ revision: 1, draft: draft("历史原文"), step: 2, actorMemberId: "member-1", createdAt: "2026-11-28T00:00:00.000Z" }]; },
    download: async (enterpriseId, id) => { calls.push(["download", enterpriseId, id]); return { blob: new Blob(["synthetic"]), originalName: "synthetic.txt" }; }
  };
  const downloads = [];
  return { api, calls, downloads, session: new TradeDocumentsSession(api, "enterprise-1", upload, file => downloads.push(file)), setDocument: value => { document = value; } };
}
function edit(session, text = "本页人工更正") {
  const value = session.snapshot().value;
  session.change({ ...value, inputMode: "text", textDraft: draft(text) });
}
function renderSession(session) {
  const state = session.snapshot();
  return renderToStaticMarkup(React.createElement(TradeWorkbench, { value: state.value, onChange: session.change,
    readOnly: !!state.busy, sourceLocked: !!state.active || !!state.pendingFile,
    persistence: { state: state.busy === "save" ? "saving" : state.dirty ? "dirty" : state.active ? "saved" : "new",
      revision: state.active?.revision, onSave: !state.busy && state.dirty && !state.conflict ? session.save : undefined } }));
}
function viewProps(f, patch = {}) {
  return { enterprise: { id: "enterprise-1", name: "企业" }, api: f.api, permissions: { view: true, operate: true, export: true },
    sessionKey: "session", session: f.session, state: f.session.snapshot(), activity: { recognition: { dirty: false, busy: false }, analysis: { dirty: false, busy: false } }, onLoadDraft: () => false, ...patch };
}
function workflow(f, patch = {}) {
  const tree = captureRender(TradeDocumentsView, viewProps(f, patch));
  function find(node) { if (node?.type === TradeWorkbench) return node.props.workflow; for (const child of React.Children.toArray(node?.props?.children)) { const match = find(child); if (match) return match; } }
  return find(tree);
}
const renderView = f => renderToStaticMarkup(React.createElement(TradeDocumentsView, viewProps(f)));
const renderUpload = f => renderToStaticMarkup(workflow(f).uploadProgress);

test("synthetic upload 0 / 37 / 100 stays beside the file selection, awaits response, then persists through explicit association", async () => {
  const waiting = deferred(); let report;
  const f = fixture(async (_file, callback) => { report = callback; return waiting.promise; });
  f.session.change({ ...f.session.snapshot().value, inputMode: "document" });
  const initial = renderView(f);
  assert.match(initial, /准备上传 · 请选择文件/); assert.match(initial, /0%/);
  assert.ok(initial.indexOf("选择本地文件") < initial.indexOf('aria-label="文件上传进度"'));
  assert.ok(initial.indexOf('aria-label="文件上传进度"') < initial.indexOf("可选文档"));
  assert.equal(initial.match(/aria-label="文件上传进度"/g).length, 1);
  const request = f.session.upload([new File(["synthetic bytes"], "合成进度.pdf")]);
  assert.match(renderUpload(f), /准备上传 · 正在发起请求/); assert.match(renderUpload(f), /0%/);
  report({ loaded: 0, total: null }); assert.match(renderUpload(f), /准备上传/); assert.match(renderUpload(f), /0%/);
  report({ loaded: 37, total: 100 });
  assert.match(renderUpload(f), /37%/); assert.match(renderUpload(f), /37 字节 \/ 100 字节/); assert.match(renderUpload(f), /合成进度.pdf/);
  report({ loaded: 100, total: 100 });
  assert.match(renderUpload(f), /100%，等待服务器确认/); assert.equal(f.session.snapshot().pendingFile, null);
  assert.doesNotMatch(renderUpload(f), /上传已确认/); assert.equal(f.calls.length, 0);
  waiting.resolve(file); await request;
  assert.equal(f.session.snapshot().busy, null); assert.match(renderUpload(f), /100%/);
  assert.match(renderUpload(f), /上传已确认 · 待关联当前企业/);
  report({ loaded: 1, total: 100 }); assert.equal(f.session.snapshot().uploadProgress.loaded, 100);
  const saving = deferred(), create = f.api.create;
  f.api.create = async input => { await saving.promise; return create(input); };
  const save = f.session.save();
  assert.match(renderUpload(f), /正在保存资料关联/); assert.equal(f.session.snapshot().active, null);
  saving.resolve(); await save;
  assert.match(renderUpload(f), /已关联，尚未提取原文/); assert.match(renderUpload(f), /100%/);
  const value = f.session.snapshot().value;
  f.session.change({ ...value, documents: value.documents.map(row => ({ ...row, draft: { ...row.draft, text: "尚未保存的人工文本" } })) });
  assert.doesNotMatch(renderUpload(f), /来源文本已保存/);
  assert.deepEqual(f.calls.map(call => call[0]), ["create"]);
});

test("synthetic 100 percent followed by upload failure or inactive asset never claims confirmed upload", async () => {
  for (const failure of [{ status: 403 }, { status: 503 }, null]) {
    const waiting = deferred(); let report;
    const f = fixture(async (_file, callback) => { report = callback; return waiting.promise; });
    const request = f.session.upload([new File(["synthetic"], "合成失败.pdf")]);
    report({ loaded: 100, total: 100 });
    if (failure) waiting.reject(failure); else waiting.resolve({ ...file, status: "inactive" });
    await request;
    assert.equal(f.session.snapshot().uploadAttempt.phase, "failed"); assert.equal(f.session.snapshot().pendingFile, null);
    assert.match(renderUpload(f), /上传失败 · 尚未确认成功/); assert.doesNotMatch(renderUpload(f), /上传已确认|已关联/);
    assert.equal(f.calls.length, 0);
  }
});

test("aborted and stale synthetic callbacks cannot overwrite a new selection or another enterprise", async () => {
  const jobs = [];
  const f = fixture(async (file, report, signal) => { const waiting = deferred(); jobs.push({ file, report, signal, ...waiting }); return waiting.promise; });
  const first = f.session.upload([new File(["synthetic"], "旧文件.pdf")]);
  jobs[0].report({ loaded: 100, total: 100 }); f.session.invalidate();
  assert.equal(jobs[0].signal.aborted, true); assert.match(renderUpload(f), /上传已取消/);
  const second = f.session.upload([new File(["synthetic"], "新文件.pdf")]);
  jobs[1].report({ loaded: 37, total: 100 });
  jobs[0].report({ loaded: 100, total: 100 }); jobs[0].resolve(file); await first;
  assert.equal(f.session.snapshot().uploadAttempt.fileName, "新文件.pdf"); assert.equal(f.session.snapshot().uploadProgress.loaded, 37);
  assert.equal(f.session.snapshot().pendingFile, null);
  const other = new TradeDocumentsSession(f.api, "enterprise-2");
  assert.equal(other.snapshot().uploadAttempt, null); assert.equal(other.snapshot().uploadProgress, null);
  f.session.invalidate(); assert.equal(jobs[1].signal.aborted, true, "old completion must not detach the new abort controller");
  jobs[1].report({ loaded: 100, total: 100 }); jobs[1].resolve(file); await second;
  assert.equal(f.session.snapshot().uploadAttempt.phase, "cancelled"); assert.equal(f.session.snapshot().pendingFile, null);
  assert.doesNotMatch(renderUpload(f), /上传已确认/);
  const aborted = fixture(async () => { throw new DOMException("cancelled", "AbortError"); });
  await aborted.session.upload([new File(["synthetic"], "中止.pdf")]);
  assert.match(renderUpload(aborted), /上传已取消/); assert.equal(aborted.session.snapshot().pendingFile, null);
});

test("unknown synthetic multipart total never uses file size as denominator, including after response", async () => {
  const waiting = deferred(); let report;
  const f = fixture(async (_file, callback) => { report = callback; return waiting.promise; });
  const request = f.session.upload([new File(["synthetic"], "未知总量.pdf")]);
  report({ loaded: 37, total: null });
  assert.match(renderUpload(f), /37 字节 \/ 总字节数未知/); assert.doesNotMatch(renderUpload(f), /\d+%|value="/);
  waiting.resolve(file); await request;
  assert.match(renderUpload(f), /上传已确认/); assert.match(renderUpload(f), /服务器已确认上传/);
  assert.doesNotMatch(renderUpload(f), /\d+%/);
  f.session.removeUploaded(); assert.equal(f.session.snapshot().uploadAttempt, null); assert.equal(f.session.snapshot().uploadProgress, null);
  assert.doesNotMatch(renderView(f), /未知总量.pdf/);
});

test("PDF extraction has its own pending and failed stage while confirmed upload remains reusable", async () => {
  const f = fixture(async () => file); await f.session.upload([new File(["synthetic"], "合成提取.pdf")]);
  const waiting = deferred();
  const extracting = f.session.extractPdf({ preview: () => waiting.promise });
  assert.match(renderUpload(f), /正在提取并保存 PDF 原文/); assert.equal(f.session.snapshot().active, null);
  waiting.reject({ status: 503 }); await extracting;
  assert.match(renderUpload(f), /上传已确认 · 待关联当前企业/); assert.match(renderUpload(f), /尚未确认本次操作成功/);
  assert.equal(f.session.snapshot().pendingFile.id, file.id); assert.equal(f.calls.length, 0);
});
test("save-and-continue waits for confirmed persistence then opens AI step without executing a model", async () => {
  const f = fixture(); edit(f.session, "合成合同原文");
  const w = workflow(f); assert.equal(w.nextLabel, "保存并进入 AI 识别"); assert.equal(w.nextDisabled, false);
  await w.onNext(); assert.equal(f.session.snapshot().active.revision, 1); assert.equal(f.session.snapshot().value.step, 2); assert.equal(f.session.snapshot().dirty, false);
  assert.deepEqual(f.calls.map(c => c[0]), ["create"]);
  const failed = fixture(); edit(failed.session); failed.api.create = async () => { throw { status: 409 }; };
  await workflow(failed).onNext(); assert.equal(failed.session.snapshot().value.step, 1); assert.equal(failed.session.snapshot().dirty, true);
});
test("confirmed archive removes selected saved document only after server response and clears selection for reupload", async () => {
  const state = fixture(); state.setDocument(saved()); await state.session.load(); await state.session.open("record-1");
  const waiting = deferred(); let calls = 0;
  state.api.delete = async (id, body) => {
    calls++;
    assert.equal(id, "record-1");
    assert.deepEqual(body, { enterpriseId: "enterprise-1", expectedRevision: 1 });
    const result = await waiting.promise;
    state.setDocument(null);
    return result;
  };
  const deleting = state.session.delete(state.session.snapshot().active);
  await state.session.delete(state.session.snapshot().active);
  assert.equal(calls, 1); assert.equal(state.session.snapshot().active.id, "record-1");
  waiting.resolve({ id: "record-1", enterpriseId: "enterprise-1", revision: 1, status: "archived" }); await deleting;
  assert.equal(state.session.snapshot().active, null); assert.equal(state.session.snapshot().page.total, 0);
  assert.equal(state.session.snapshot().page.items.length, 0); assert.equal(state.session.snapshot().value.documents.length, 0);
  assert.match(state.session.snapshot().notice, /历史版本和原文件.*保留/);
});
test("the document library requests five records and falls back when the requested last page is gone", async () => {
  const f = fixture(), calls = [];
  f.api.list = async (_enterprise, page, pageSize) => {
    calls.push([page, pageSize]);
    return { items: page === 1 ? [saved()] : [], total: 5, page, pageSize };
  };
  await f.session.load(2);
  assert.deepEqual(calls, [[2, 5], [1, 5]]);
  assert.equal(f.session.snapshot().page.page, 1);
});
test("delete conflict, denial, dirty draft and stale identity cannot claim deletion or clear a newer selection", async () => {
  for (const status of [403, 409, 503]) {
    const state = fixture(); await state.session.open("record-1"); state.api.delete = async () => { throw { status }; };
    await state.session.delete(state.session.snapshot().active);
    assert.equal(state.session.snapshot().active.id, "record-1"); assert.equal(state.session.snapshot().notice, "");
    assert.ok(state.session.snapshot().error);
  }
  const dirty = fixture(); await dirty.session.open("record-1"); let calls = 0;
  dirty.api.delete = async () => { calls++; }; edit(dirty.session); await dirty.session.delete(dirty.session.snapshot().active); assert.equal(calls, 0);
  const late = fixture(), waiting = deferred(); await late.session.open("record-1"); late.api.delete = () => waiting.promise;
  const pending = late.session.delete(late.session.snapshot().active); late.session.invalidate();
  waiting.resolve({ id: "record-1", enterpriseId: "enterprise-1", revision: 1, status: "archived" }); await pending;
  assert.equal(late.session.snapshot().active.id, "record-1"); assert.equal(late.session.snapshot().notice, "");
});
test("remove current upload permits reselect without deleting asset bytes or calling a record API", async () => {
  let uploaded = 0;
  const state = fixture(async () => { uploaded++; return file; });
  await state.session.upload([new File(["synthetic"], "first.pdf")]);
  state.session.removeUploaded(); assert.equal(state.session.snapshot().pendingFile, null); assert.equal(state.session.snapshot().dirty, false);
  assert.match(state.session.snapshot().notice, /原上传文件仍保留/);
  await state.session.upload([new File(["synthetic"], "second.pdf")]);
  assert.equal(uploaded, 2); assert.equal(state.calls.length, 0);
});
test("uploaded PDF without text reuses original file for extraction instead of saving an empty record", async () => {
  let uploads = 0, chosen;
  const f = fixture(async () => { uploads++; return file; }); await f.session.upload([new File(["%PDF"], "合同.pdf")]);
  const w = workflow(f, { onExtractPdf: value => { chosen = value; } });
  assert.equal(w.nextLabel, "提取并保存 PDF 原文，继续识别"); await w.onNext();
  assert.equal(chosen.id, file.id); assert.equal(uploads, 1); assert.equal(f.calls.length, 0); assert.equal(f.session.snapshot().dirty, true);
});
test("legacy filename display restores only valid byte sequences and never invents lost C1 characters", () => {
  const original = "采购合同发票.pdf", wire = Buffer.from(original).toString("latin1");
  assert.equal(displayFileName(wire), original); assert.equal(displayFileName(original), original); assert.equal(displayFileName("café.pdf"), "café.pdf");
  const damaged = wire.replace(/[\u0080-\u009f]/g, "");
  assert.match(displayFileName(damaged), /名称编码异常/); assert.notEqual(displayFileName(damaged), original);
});

test("text create waits for server confirmation, then a new session lists and reads the saved version", async () => {
  const f = fixture();
  const waiting = deferred();
  const create = f.api.create;
  f.api.create = async input => { await waiting.promise; return create(input); };
  edit(f.session);
  const pending = f.session.save();
  assert.equal(f.session.snapshot().busy, "save");
  assert.equal(f.session.snapshot().active, null); assert.equal(f.session.snapshot().dirty, true);
  assert.ok(renderSession(f.session).includes("正在保存"));
  assert.ok(!renderSession(f.session).includes("已保存 · 版本"));
  waiting.resolve(); await pending;
  assert.equal(f.session.snapshot().active.revision, 1); assert.equal(f.session.snapshot().dirty, false);
  assert.ok(renderSession(f.session).includes("已保存 · 版本 1"));
  assert.deepEqual(Object.keys(f.calls[0][1]).sort(), ["draft", "enterpriseId", "sourceMode", "step"]);
  const fresh = new TradeDocumentsSession(f.api, "enterprise-1");
  await fresh.load(); assert.equal(fresh.snapshot().page.items.length, 1);
  await fresh.open("record-1"); assert.equal(activeSource(fresh.snapshot().value).draft.text, "本页人工更正");
});

test("failed save retains current text and has no fake saved record or success; concurrent clicks send once", async () => {
  const f = fixture();
  const waiting = deferred(); let creates = 0;
  f.api.create = async () => { creates++; return waiting.promise; };
  edit(f.session, "未保存原文");
  const pending = f.session.save(); await f.session.save();
  assert.equal(creates, 1);
  waiting.reject(new Error("network failed")); await pending;
  assert.equal(f.session.snapshot().active, null); assert.equal(f.session.snapshot().dirty, true);
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "未保存原文");
  assert.ok(f.session.snapshot().error.includes("尚未确认"));
  assert.ok(!renderSession(f.session).includes("已保存 · 版本"));
});

test("uploaded file id survives association failure and retry does not upload again", async () => {
  let uploads = 0;
  const waiting = deferred();
  const f = fixture(async () => { uploads++; return waiting.promise; });
  const pending = f.session.upload([{ name: "合同.pdf", size: 123 }]);
  assert.equal(f.session.snapshot().pendingFile, null);
  assert.equal(f.session.snapshot().active, null);
  waiting.resolve(file); await pending;
  assert.equal(f.session.snapshot().pendingFile.id, "file-1");
  assert.ok(f.session.snapshot().notice.includes("已上传但未关联"));
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "");
  const create = f.api.create;
  let attempts = 0;
  f.api.create = async input => { attempts++; if (attempts === 1) throw { status: 503 }; return create(input); };
  await f.session.save();
  assert.equal(f.session.snapshot().pendingFile.id, "file-1");
  assert.ok(f.session.snapshot().notice.includes("无需再次上传"));
  await f.session.save();
  assert.equal(uploads, 1); assert.equal(attempts, 2);
  assert.equal(f.calls[0][1].fileAssetId, "file-1");
  assert.equal(f.session.snapshot().active.file.id, "file-1"); assert.equal(f.session.snapshot().pendingFile, null);
});

test("upload failures or invalid batches never create a file or claim association success", async () => {
  let uploads = 0;
  const f = fixture(async () => { uploads++; throw new Error("upload failed"); });
  for (const files of [[{ name: "bad.exe", size: 1 }], [{ name: "empty.pdf", size: 0 }], [{ name: "a.pdf", size: 1 }, { name: "b.pdf", size: 1 }]]) await f.session.upload(files);
  assert.equal(uploads, 0);
  await f.session.upload([{ name: "a.pdf", size: 1 }]);
  assert.equal(uploads, 1); assert.equal(f.session.snapshot().pendingFile, null); assert.equal(f.session.snapshot().active, null);
  assert.ok(!f.session.snapshot().notice.includes("已上传"));
  edit(f.session, "先保留本页文本");
  await f.session.upload([{ name: "a.pdf", size: 1 }]);
  assert.equal(uploads, 1); assert.equal(activeSource(f.session.snapshot().value).draft.text, "先保留本页文本");
});

test("update uses the loaded revision; 409 keeps local draft and latest read requires explicit discard", async () => {
  const f = fixture(); f.setDocument(saved({ revision: 3 }));
  await f.session.open("record-1"); edit(f.session, "保留冲突草稿");
  f.api.update = async (id, input) => { f.calls.push(["update", id, input]); throw { status: 409, code: "VERSION_CONFLICT" }; };
  await f.session.save();
  assert.equal(f.calls.at(-1)[2].expectedRevision, 3);
  assert.equal(f.session.snapshot().active.revision, 3); assert.equal(f.session.snapshot().conflict, true);
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "保留冲突草稿");
  const callsAfterConflict = f.calls.length;
  await f.session.save(); assert.equal(f.calls.length, callsAfterConflict);
  await f.session.open("record-1"); assert.equal(activeSource(f.session.snapshot().value).draft.text, "保留冲突草稿");
  f.setDocument(saved({ revision: 4, draft: draft("系统新内容") }));
  await f.session.open("record-1", true);
  assert.equal(f.session.snapshot().active.revision, 4); assert.equal(f.session.snapshot().conflict, false);
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "系统新内容");
});

test("historical restoration is an unsaved draft; saving appends using current expected revision", async () => {
  const f = fixture(); f.setDocument(saved({ revision: 3 }));
  await f.session.open("record-1"); await f.session.versions();
  const version = f.session.snapshot().versions[0];
  f.session.restore(version);
  assert.equal(f.session.snapshot().active.revision, 3); assert.equal(f.session.snapshot().dirty, true);
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "历史原文");
  assert.ok(f.session.snapshot().notice.includes("尚未保存"));
  await f.session.save();
  assert.equal(f.calls.at(-1)[2].expectedRevision, 3);
  assert.equal(f.session.snapshot().active.revision, 4);
  assert.equal(version.revision, 1); assert.equal(version.draft.text, "历史原文");
});

test("401 clears private cached document, list, versions and draft", async () => {
  for (const status of [401]) {
    const f = fixture(); f.setDocument(saved());
    await f.session.load(); await f.session.open("record-1"); await f.session.versions(); edit(f.session);
    f.api.update = async () => { throw { status }; };
    await f.session.save();
    const state = f.session.snapshot();
    assert.equal(state.active, null); assert.equal(state.page.items.length, 0); assert.equal(state.versions.length, 0);
    assert.equal(activeSource(state.value).draft.text, ""); assert.equal(state.dirty, false);
  }
});

test("operate-only 403 retains unsaved input while host revalidates identity and view", async () => {
  const f = fixture(); f.setDocument(saved()); await f.session.open("record-1"); edit(f.session, "撤写权限后待人工留存");
  f.api.update = async () => { throw { status: 403 }; }; await f.session.save();
  assert.equal(activeSource(f.session.snapshot().value).draft.text, "撤写权限后待人工留存");
  assert.equal(f.session.snapshot().dirty, true); assert.equal(f.session.snapshot().active.id, "record-1");
  assert.ok(f.session.snapshot().error.includes("权限已失效"));
});

test("unmounted/changed session ignores late async results and wrong enterprise responses are not displayed", async () => {
  const f = fixture(); const waiting = deferred();
  f.api.read = () => waiting.promise;
  const pending = f.session.open("record-1"); f.session.invalidate();
  waiting.resolve(saved()); await pending;
  assert.equal(f.session.snapshot().active, null);
  f.api.read = async () => saved({ enterpriseId: "foreign" });
  await f.session.open("foreign"); assert.equal(f.session.snapshot().active, null);
  f.api.list = async () => ({ items: [saved({ enterpriseId: "foreign" })], total: 1, page: 1, pageSize: 20 });
  await f.session.load(); assert.equal(f.session.snapshot().page.items.length, 0);
});

test("readonly browsing changes no saved content/dirty state, and saved associations cannot switch source mode", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  f.session.browse({ ...f.session.snapshot().value, step: 4, resultTab: "original" });
  assert.equal(f.session.snapshot().dirty, false); assert.equal(f.session.snapshot().value.step, 4);
  f.session.change({ ...f.session.snapshot().value, inputMode: "text" });
  assert.equal(f.session.snapshot().value.inputMode, "document");
  const html = renderSession(f.session);
  assert.ok(html.includes("真实合同.pdf")); assert.ok(!html.includes("AI 已识别"));
});

test("download has no success until host byte retrieval completes, and denies propagate honestly", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  const waiting = deferred(); f.api.download = () => waiting.promise;
  const pending = f.session.download();
  assert.equal(f.session.snapshot().busy, "download"); assert.equal(f.session.snapshot().notice, "");
  waiting.reject({ status: 404, code: "FILE_UNAVAILABLE" }); await pending;
  assert.ok(f.session.snapshot().error.includes("不可用")); assert.ok(!f.session.snapshot().notice.includes("已取回"));
});

test("a non-upload retrieval abort never claims the upload was cancelled", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  f.api.download = async () => { throw new DOMException("Synthetic retrieval aborted", "AbortError"); };
  await f.session.download();
  assert.equal(f.downloads.length, 0);
  assert.equal(f.session.snapshot().uploadAttempt, null);
  assert.doesNotMatch(f.session.snapshot().notice, /上传已中止/);
  assert.notEqual(f.session.snapshot().error, "");
});

test("late file retrieval after session invalidation never calls the browser download sink", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  const waiting = deferred(); f.api.download = () => waiting.promise;
  const pending = f.session.download(); f.session.invalidate();
  waiting.resolve({ blob: new Blob(["synthetic file"]), originalName: "synthetic.txt" }); await pending;
  assert.equal(f.downloads.length, 0); assert.equal(f.session.snapshot().notice, "");
});

test("active authorized retrieval calls the separate sink once after bytes arrive", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  await f.session.download(); assert.equal(f.downloads.length, 1); assert.equal(f.session.snapshot().notice, "原文件已取回。");
});

test("same-session focus cancellation preserves manual draft and does not impersonate a real 401", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file })); await f.session.open("record-1");
  const value = f.session.snapshot().value;
  f.session.change({ ...value, documents: value.documents.map(document => ({ ...document, draft: draft("未保存的人工转录") })) });
  const fence = new SideEffectFence(); fence.activate(); const waiting = deferred();
  f.api.download = async () => { const generation = fence.begin(); return fence.issue(await waiting.promise, generation); };
  const pending = f.session.download(); fence.invalidate(); fence.activate();
  waiting.resolve({ blob: new Blob(["synthetic"]), originalName: "synthetic.txt" }); await pending;
  assert.equal(f.downloads.length, 0); assert.equal(activeSource(f.session.snapshot().value).draft.text, "未保存的人工转录");
  assert.equal(f.session.snapshot().dirty, true); assert.equal(f.session.snapshot().error, "");
  assert.ok(f.session.snapshot().notice.includes("重新核验而取消"));
});

test("panel permission denial renders no data and empty panel exposes real persistence controls without generated results", () => {
  const f = fixture();
  const props = { enterprise: { id: "enterprise-1", name: "授权企业" }, api: f.api, sessionKey: "session-1", permissions: { view: false, operate: false, export: false } };
  const denied = renderToStaticMarkup(React.createElement(TradeDocumentsPanel, props));
  assert.ok(denied.includes("没有此企业")); assert.ok(!denied.includes("授权企业"));
  const html = renderToStaticMarkup(React.createElement(TradeDocumentsPanel, { ...props, permissions: { view: true, operate: true, export: true } }));
  for (const label of ["刷新文档列表", "下一步：AI 识别", "读取历史版本", "授权取回原文件"]) assert.ok(html.includes(label));
  assert.ok(!html.includes("已保存 · 版本")); assert.equal(f.calls.length, 0, "render performs no I/O");
  const sources = ["documents-model.ts", "trade-documents-panel.tsx"].map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(sources, /localStorage|sessionStorage|dangerouslySetInnerHTML|FileReader|setTimeout/);
});

test("persistence extension keeps file original accessible for manual transcription and disables AI actions", async () => {
  const f = fixture(); f.setDocument(saved({ sourceMode: "file", file, draft: { ...draft(), text: "" }, step: 2 }));
  await f.session.open("record-1");
  const state = f.session.snapshot(); f.session.browse({ ...state.value, resultTab: "original" });
  const html = renderSession(f.session);
  assert.ok(html.includes("人工文本 / 更正"));
  assert.ok(html.includes("不代表 OCR 已执行")); assert.ok(html.includes("文件尚未读取或解析"));
  assert.match(html, /disabled=""[^>]*title="识别服务尚未接入/);
});

test("B14 restore boundary accepts an exact current history snapshot and saves a NEW revision only on explicit save", async () => {
  const f=fixture(); await f.session.open("record-1"); await f.session.versions();
  const version=f.session.snapshot().versions[0], immutable=JSON.stringify(version), boundary=f.session.restoreBoundary();
  assert.equal(f.session.restoreSelected(version,boundary,false),false);
  assert.equal(f.session.restoreSelected({...version,draft:draft("not the server snapshot")},boundary,true),false);
  assert.equal(f.session.restoreSelected(version,boundary,true),true);
  assert.equal(f.calls.some(c=>c[0]==="update"),false); assert.equal(f.session.snapshot().dirty,true);
  assert.equal(f.session.restoreSelected(version,boundary,true),false,"a second confirmation cannot overwrite loaded input");
  await f.session.save();
  const update=f.calls.find(c=>c[0]==="update");assert.equal(update[1],"record-1");assert.equal(update[2].expectedRevision,1);
  assert.equal(f.session.snapshot().active.revision,2);assert.equal(JSON.stringify(version),immutable);
});

test("B14 retained A confirmation cannot load into B, dirty input or an invalidated session", async () => {
  const f=fixture();await f.session.open("record-1");await f.session.versions();
  const a=f.session.snapshot().versions[0],old=f.session.restoreBoundary();
  f.setDocument(saved({id:"record-B",revision:3,draft:draft("B CURRENT")}));await f.session.open("record-B",true);await f.session.versions();
  assert.equal(f.session.restoreSelected(a,old,true),false);assert.equal(activeSource(f.session.snapshot().value).draft.text,"B CURRENT");
  const b=f.session.snapshot().versions[0],current=f.session.restoreBoundary();edit(f.session,"UNSAVED input");
  assert.equal(f.session.restoreSelected(b,current,true),false);assert.equal(activeSource(f.session.snapshot().value).draft.text,"UNSAVED input");
  f.session.discard();await f.session.versions();const latest=f.session.restoreBoundary();f.session.invalidate();
  assert.equal(f.session.restoreSelected(b,latest,true),false);assert.equal(f.calls.filter(c=>c[0]==="update").length,0);
});

test("B14 invalidated late version response is discarded and 409 keeps manual input", async () => {
  const f=fixture();await f.session.open("record-1");const waiting=deferred();f.api.versions=()=>waiting.promise;
  const pending=f.session.versions();f.session.invalidate();waiting.resolve([{revision:9,draft:draft("OLD"),step:2,actorMemberId:"member",createdAt:"2026-11-28T00:00:00Z"}]);await pending;
  assert.deepEqual(f.session.snapshot().versions,[]);
  edit(f.session,"UNSAVED conflict");f.api.update=async()=>{throw {status:409};};await f.session.save();
  assert.equal(f.session.snapshot().conflict,true);assert.equal(activeSource(f.session.snapshot().value).draft.text,"UNSAVED conflict");
  assert.equal(f.session.restoreSelected({revision:1,draft:draft(),step:2},f.session.restoreBoundary(),true),false);
});
