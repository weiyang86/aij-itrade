import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const { renderToStaticMarkup } = require("react-dom/server");
const { createResultCompareController } = require("./state.ts");
const { MarketingResultCompare, MarketingResultCompareView } = require("./marketing-result-compare.tsx");
const { compareSavedText, COMPARE_LIMITS } = require("./compare.ts");
const { validateResultDetail } = require("./response.ts");
const { createMarketingGenerationApi, deliverMarketingResultExport } = require("../marketing-workbench/marketing-generation-api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const time = "2026-11-29T00:00:00Z";
const version = (revision, text = `Saved text ${revision}`) => ({ revision, text, origin: revision === 1 ? "generated" : "edited",
  actorMemberId: "member-A", runId: "run-A", promptVersion: "itrade-marketing-copy/v1", createdAt: time });
const detail = (patch = {}, versions = [version(1), version(2)]) => ({ generation: { id: "generation-A", recordId: "task-A", enterpriseId: "enterprise-A",
  sourceRevision: 3, sourceIsCurrent: true, language: "英语", status: "succeeded", resultRevision: versions.length,
  requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1", errorCode: null, createdAt: time, updatedAt: time, ...patch }, versions });
const draft = () => ({ enterpriseId: "enterprise-A", product: "合成设备", markets: ["东南亚"], countries: ["越南"], languages: ["英语"], goal: "获取潜在客户询盘" });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(overrides = {}, patch = {}) {
  const calls = [], exports = []; let server = detail();
  const methods = { detail: async () => server,
    save: async (_task, _generation, body) => { server = detail({}, [...server.versions, version(server.generation.resultRevision + 1, body.text.trim())]); return server; },
    exportVersion: async (_enterprise, _task, _generation, revision) => ({ format: "ai-itrade-marketing-result/v1", exportedAt: time,
      generation: server.generation, source: { revision: 3, draft: draft() }, version: server.versions.find(v => v.revision === revision) }), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  const props = { api, sessionKey: "member-A:session-1", enterprise: { id: "enterprise-A", name: "合成企业", canEdit: true, canExport: true },
    taskId: "task-A", generationId: "generation-A", currentSourceRevision: 3, onExport: value => { exports.push(value); }, ...patch };
  return { props, calls, exports, controller: createResultCompareController(props), getServer: () => server };
}
const view = (f, patch = {}) => captureRender(MarketingResultCompareView, { ...f.props, state: f.controller.getSnapshot(), controller: f.controller, ...patch });
const html = (f, patch) => renderToStaticMarkup(view(f, patch));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (typeof node.type === "function") return nodes(captureRender(node.type, node.props), predicate, result);
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
function text(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return text(node.props?.children);
}
const find = (f, type, label, patch) => nodes(view(f, patch), node => node.type === type && (!label || text(node) === label))[0];
const load = f => find(f, "button", "载入基准版本为独立草稿").props.onClick();
const edit = (f, value) => find(f, "textarea").props.onChange({ currentTarget: { value } });
const requestSave = f => find(f, "button", "保存恢复草稿为新版本").props.onClick();
const confirmSave = f => find(f, "button", "确认创建新版本").props.onClick();

test("detail reads exact existing binding and selects previous/latest real saved versions", async () => {
  const pending = deferred(), f = fixture({ detail: () => pending.promise });
  const started = f.controller.start(); assert.match(html(f), /正在读取服务器版本/);
  assert.deepEqual(f.calls[0].args.slice(0, 3), ["enterprise-A", "task-A", "generation-A"]);
  pending.resolve(detail({}, [version(2), version(1)])); await started;
  assert.equal(f.controller.getSnapshot().left, 1); assert.equal(f.controller.getSnapshot().right, 2);
  assert.doesNotMatch(html(f), /member-A|run-A|Prompt|生成请求/); assert.match(html(f), /源任务版本/);
  assert.equal(f.calls.length, 1);
});

test("native select event compares saved versions and never changes existing draft", async () => {
  const f = fixture(); await f.controller.start(); load(f); edit(f, "Keep draft");
  find(f, "select").props.onChange({ currentTarget: { value: "2" } });
  assert.equal(f.controller.getSnapshot().left, 2); assert.equal(f.controller.getSnapshot().draft, "Keep draft");
  assert.match(html(f), /当前选择相同版本/); assert.equal(f.calls.length, 1);
});

test("restore is explicitly unsaved; confirmed save appends latest+1 and old bytes remain unchanged", async () => {
  const pending = deferred(), f = fixture({ save: () => pending.promise }); await f.controller.start();
  const old = JSON.stringify(f.controller.getSnapshot().detail.versions); load(f);
  assert.equal(f.controller.getSnapshot().draft, "Saved text 1"); assert.match(html(f), /独立恢复草稿 · 未保存/);
  assert.equal(f.calls.some(call => call.name === "save"), false);
  edit(f, "Restored and reviewed"); requestSave(f);
  assert.equal(f.calls.some(call => call.name === "save"), false); assert.match(html(f), /服务器最新结果版本 2/);
  confirmSave(f); await tick();
  assert.deepEqual(f.calls.find(call => call.name === "save").args.slice(0, 3), ["task-A", "generation-A", {
    enterpriseId: "enterprise-A", expectedResultRevision: 2, text: "Restored and reviewed" }]);
  assert.equal(f.controller.getSnapshot().notice, null); assert.equal(f.controller.getSnapshot().hasDraft, true);
  pending.resolve(detail({}, [version(1), version(2), version(3, "Restored and reviewed")])); await tick();
  assert.equal(f.controller.getSnapshot().hasDraft, false); assert.equal(f.controller.getSnapshot().right, 3);
  assert.match(html(f), /已保存为服务器新版本 3/);
  assert.equal(JSON.stringify(f.controller.getSnapshot().detail.versions.slice(0, 2)), old);
});

test("native confirmation button handlers and Escape cancel preserve independent draft", async () => {
  const f = fixture(); await f.controller.start(); load(f); edit(f, "Keep custom draft"); requestSave(f);
  let prevented = false;
  view(f).props.onKeyDown({ key: "Escape", preventDefault() { prevented = true; } });
  assert.equal(prevented, true); assert.equal(f.controller.getSnapshot().confirmation, null);
  load(f); assert.equal(f.controller.getSnapshot().confirmation, "load");
  find(f, "button", "取消并保留草稿").props.onClick(); assert.equal(f.controller.getSnapshot().draft, "Keep custom draft");
  load(f); find(f, "button", "确认替换草稿").props.onClick();
  assert.equal(f.controller.getSnapshot().draft, "Saved text 1"); assert.equal(f.calls.length, 1);
});

test("400, 503 and cancelled saves preserve input and never claim success", async () => {
  for (const failure of [{ status: 400 }, { status: 503 }, { code: "UI_RESPONSE_STALE", status: 401 }]) {
    const f = fixture({ save: async () => { throw { ...failure, message: "SECRET" }; } }); await f.controller.start();
    load(f); edit(f, "Keep failure input"); requestSave(f); await f.controller.confirmSave();
    assert.equal(f.controller.getSnapshot().draft, "Keep failure input"); assert.equal(f.controller.getSnapshot().hasDraft, true);
    assert.equal(f.controller.getSnapshot().notice, null); assert.equal(f.controller.getSnapshot().denied, false);
    assert.ok(!html(f).includes("SECRET"));
    if (failure.code) { assert.match(html(f), /取消/); assert.ok(!html(f).includes("登录已失效")); }
  }
});

test("409 preserves draft; reload updates latest revision without discarding; a fresh confirmation is required", async () => {
  let reads = 0, saves = 0;
  const f = fixture({ detail: async () => ++reads === 1 ? detail() : detail({}, [version(1), version(2), version(3)]),
    save: async (_t, _g, body) => { if (++saves === 1) throw { status: 409 }; return detail({}, [version(1), version(2), version(3), version(4, body.text)]); } });
  await f.controller.start(); load(f); edit(f, "Local recovery"); requestSave(f); await f.controller.confirmSave();
  assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().draft, "Local recovery");
  f.controller.requestSave(); await f.controller.confirmSave(); assert.equal(saves, 1);
  await f.controller.reload(); assert.equal(f.controller.getSnapshot().draft, "Local recovery"); assert.equal(f.controller.getSnapshot().conflict, false);
  await f.controller.confirmSave(); assert.equal(saves, 1);
  requestSave(f); await f.controller.confirmSave();
  assert.equal(f.calls.filter(call => call.name === "save")[1].args[2].expectedResultRevision, 3);
  assert.equal(f.controller.getSnapshot().right, 4);
});

test("invalid or empty draft cannot save and remains visible; oversize controller inputs are preserved for correction", async () => {
  const f = fixture(); await f.controller.start(); load(f);
  for (const input of [" ", "x".repeat(20001)]) {
    edit(f, input); f.controller.requestSave(); await f.controller.confirmSave();
    assert.equal(f.controller.getSnapshot().draft, input); assert.equal(f.controller.getSnapshot().confirmation, null);
    assert.equal(find(f, "button", "保存恢复草稿为新版本").props.disabled, true);
  }
  assert.equal(f.calls.some(call => call.name === "save"), false);
});

test("double confirmation and repeated export cannot create concurrent writes or duplicate downloads", async () => {
  const saveWait = deferred(), exportWait = deferred();
  const f = fixture({ save: () => saveWait.promise, exportVersion: () => exportWait.promise });
  await f.controller.start(); load(f); edit(f, "Once"); requestSave(f);
  const firstSave = f.controller.confirmSave(); await f.controller.confirmSave(); await f.controller.reload();
  assert.equal(f.calls.filter(call => call.name === "save").length, 1);
  saveWait.resolve(detail({}, [version(1), version(2), version(3, "Once")])); await firstSave;
  const firstExport = f.controller.exportRevision(1); await f.controller.exportRevision(2);
  exportWait.resolve({ format: "ai-itrade-marketing-result/v1", exportedAt: time,
    generation: detail({}, [version(1), version(2), version(3, "Once")]).generation,
    source: { revision: 3, draft: draft() }, version: version(1) }); await firstExport;
  assert.equal(f.calls.filter(call => call.name === "exportVersion").length, 1); assert.equal(f.exports.length, 1);
});

test("failed reread preserves server snapshot and local input; explicit retry can recover", async () => {
  let reads = 0;
  const f = fixture({ detail: async () => { if (++reads === 2) throw { status: 503, message: "PRIVATE" }; return detail(); } });
  await f.controller.start(); load(f); edit(f, "Keep through failed reload");
  await f.controller.reload(); assert.equal(f.controller.getSnapshot().draft, "Keep through failed reload");
  assert.equal(f.controller.getSnapshot().detail.generation.resultRevision, 2); assert.ok(!html(f).includes("PRIVATE"));
  find(f, "button", "重新读取服务器版本").props.onClick(); await tick();
  assert.equal(f.controller.getSnapshot().error, null); assert.equal(f.controller.getSnapshot().draft, "Keep through failed reload");
});

test("permissions, original requester, source currency, status, dirty/busy source and server cap block restoration writes", async () => {
  const scenarios = [
    [{ requestedByCurrentMember: false }, {}, /原生成请求者/], [{ sourceIsCurrent: false }, {}, /历史源版本/],
    [{}, { currentSourceRevision: 4 }, /历史源版本/], [{}, { sourceDirty: true }, /未保存输入/],
    [{}, { sourceBusy: true }, /正在处理/], [{}, { enterprise: { id: "enterprise-A", name: "只读", canEdit: false, canExport: true } }, /没有营销操作权限/],
  ];
  for (const [row, props, message] of scenarios) {
    const f = fixture({ detail: async () => detail(row) }, props); await f.controller.start();
    f.controller.requestLoad(); f.controller.edit("blocked"); f.controller.requestSave(); await f.controller.confirmSave();
    assert.equal(f.controller.getSnapshot().hasDraft, false); assert.match(html(f), message);
    assert.equal(find(f, "button", "载入基准版本为独立草稿").props.disabled, true);
    await f.controller.exportRevision(1); assert.equal(f.exports.length, 1);
  }
  const capped = fixture({ detail: async () => detail({}, Array.from({ length: 1000 }, (_, i) => version(i + 1))) });
  await capped.controller.start(); assert.match(capped.controller.blockedReason(), /1000/); capped.controller.requestLoad();
  assert.equal(capped.controller.getSnapshot().hasDraft, false);
});

test("changing source flags during confirmation cancels it and gates controller writes while preserving draft", async () => {
  const f = fixture(); await f.controller.start(); load(f); edit(f, "Keep pending input"); requestSave(f);
  f.controller.updateSource({ currentSourceRevision: 3, sourceDirty: true }, f.props.onExport);
  assert.equal(f.controller.getSnapshot().confirmation, null); await f.controller.confirmSave();
  assert.equal(f.calls.some(call => call.name === "save"), false);
  assert.equal(f.controller.getSnapshot().draft, "Keep pending input");
  f.controller.updateSource({ currentSourceRevision: 3, sourceDirty: false }, f.props.onExport);
  assert.equal(f.controller.blockedReason(), null); requestSave(f); await f.controller.confirmSave();
  assert.equal(f.controller.getSnapshot().right, 3);
});

test("queued, failed and one-version records show honest empty/read-only/single-version states", async () => {
  for (const row of [{ status: "queued", runId: null, resultRevision: 0 }, { status: "failed", errorCode: "MODEL_FAILED", resultRevision: 0 }]) {
    const f = fixture({ detail: async () => detail(row, []) }); await f.controller.start();
    assert.match(html(f), /尚无已保存结果版本/); assert.equal(find(f, "select"), undefined);
  }
  const one = fixture({ detail: async () => detail({}, [version(1)]) }); await one.controller.start();
  assert.equal(one.controller.getSnapshot().left, 1); assert.equal(one.controller.getSnapshot().right, 1); assert.match(html(one), /只有一个/);
});

test("rejects foreign enterprise/task/generation/run/prompt, duplicate/gapped revisions and malformed metadata", async () => {
  const payloads = [detail({ enterpriseId: "enterprise-B" }), detail({ recordId: "task-B" }), detail({ id: "generation-B" }),
    detail({ runId: "run-B" }), detail({ promptVersion: "other" }), detail({}, [version(1), version(1)]), detail({}, [version(1), version(3)]),
    detail({}, [version(1), { ...version(2), runId: "run-B" }]), detail({}, [version(1), { ...version(2), promptVersion: "other" }]),
    detail({}, [version(1), { ...version(2), actorMemberId: "" }]), detail({}, [version(1), { ...version(2), text: "" }]),
    detail({}, [version(1), { ...version(2), createdAt: "invalid" }]), detail({ resultRevision: 3 }), detail({ sourceRevision: 0 })];
  for (const payload of payloads) {
    const f = fixture({ detail: async () => payload }); await f.controller.start();
    assert.equal(f.controller.getSnapshot().detail, null); assert.equal(find(f, "select"), undefined); assert.match(html(f), /操作未完成/);
  }
});

test("reload and save responses cannot mutate old saved bytes or rebind the generation", async () => {
  for (const changed of [detail({}, [version(1, "tampered"), version(2)]), detail({ runId: "run-B" }, [
    { ...version(1), runId: "run-B" }, { ...version(2), runId: "run-B" }])]) {
    let reads = 0; const f = fixture({ detail: async () => ++reads === 1 ? detail() : changed }); await f.controller.start(); load(f);
    await f.controller.reload(); assert.equal(f.controller.getSnapshot().detail.versions[0].text, "Saved text 1");
    assert.equal(f.controller.getSnapshot().hasDraft, true); assert.match(html(f), /操作未完成/);
  }
  const f = fixture({ save: async () => detail({}, [version(1, "tampered"), version(2), version(3, "restore")]) });
  await f.controller.start(); load(f); edit(f, "restore"); requestSave(f); await f.controller.confirmSave();
  assert.equal(f.controller.getSnapshot().hasDraft, true); assert.equal(f.controller.getSnapshot().detail.generation.resultRevision, 2);
  assert.equal(f.controller.getSnapshot().notice, null);
});

test("export reads exact selected saved revision, preserves original receipt object and excludes draft", async () => {
  let receipt;
  const f = fixture({ exportVersion: async (_e, _t, _g, r) => receipt = { format: "ai-itrade-marketing-result/v1", exportedAt: time,
    generation: detail().generation, source: { revision: 3, draft: draft() }, version: version(r) } });
  await f.controller.start(); load(f); edit(f, "UNSAVED");
  find(f, "button", "导出基准保存版本 1").props.onClick(); await tick();
  assert.deepEqual(f.calls.find(call => call.name === "exportVersion").args.slice(0, 4), ["enterprise-A", "task-A", "generation-A", 1]);
  assert.equal(f.exports[0], receipt); assert.equal(f.exports[0].version.text, "Saved text 1"); assert.equal(f.controller.getSnapshot().draft, "UNSAVED");
});

test("export failure, tampered binding/text/source, missing export permission or sink has no download/success", async () => {
  for (const change of [value => ({ ...value, version: version(2) }), value => ({ ...value, version: version(1, "changed") }),
    value => ({ ...value, generation: { ...value.generation, enterpriseId: "enterprise-B" } }),
    value => ({ ...value, source: { revision: 2, draft: draft() } }),
    value => ({ ...value, source: { revision: 3, draft: { ...draft(), enterpriseId: "enterprise-B" } } })]) {
    const f = fixture({ exportVersion: async () => change({ format: "ai-itrade-marketing-result/v1", exportedAt: time,
      generation: detail().generation, source: { revision: 3, draft: draft() }, version: version(1) }) });
    await f.controller.start(); await f.controller.exportRevision(1); assert.equal(f.exports.length, 0); assert.equal(f.controller.getSnapshot().notice, null);
  }
  for (const patch of [{ onExport: undefined }, { enterprise: { id: "enterprise-A", name: "合成", canEdit: true, canExport: false } }]) {
    const f = fixture({}, patch); await f.controller.start(); await f.controller.exportRevision(1);
    assert.equal(f.calls.some(call => call.name === "exportVersion"), false);
  }
  const failed = fixture({ exportVersion: async () => { throw { status: 503 }; } }); await failed.controller.start();
  await failed.controller.exportRevision(1); assert.equal(failed.exports.length, 0);
  const sinkFailure = fixture({}, { onExport: () => { throw new Error("DOWNLOAD_SECRET"); } }); await sinkFailure.controller.start();
  await sinkFailure.controller.exportRevision(1); assert.equal(sinkFailure.controller.getSnapshot().notice, null); assert.ok(!html(sinkFailure).includes("DOWNLOAD_SECRET"));
});

test("late detail/save/export outputs after identity disposal cannot display, save or download", async () => {
  for (const kind of ["detail", "save", "exportVersion"]) {
    const wait = deferred(), f = fixture({ [kind]: () => wait.promise });
    let pending;
    if (kind === "detail") pending = f.controller.start();
    else {
      await f.controller.start(); load(f); edit(f, "Old identity draft");
      if (kind === "save") { requestSave(f); pending = f.controller.confirmSave(); } else pending = f.controller.exportRevision(1);
    }
    f.controller.dispose();
    assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().draft, "");
    wait.resolve(kind === "save" ? detail({}, [version(1), version(2), version(3, "Old identity draft")]) : kind === "detail" ? detail() : {});
    await pending; assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.exports.length, 0);
    const count = f.calls.length; f.controller.requestLoad(); f.controller.requestSave(); await f.controller.confirmSave(); await f.controller.exportRevision(1);
    assert.equal(f.calls.length, count);
  }
});

test("401/403 clear inputs and block further operations; stale cancellation never fabricates denial", async () => {
  for (const code of [401, 403]) {
    const f = fixture({ save: async () => { throw { status: code }; } }); await f.controller.start(); load(f); edit(f, "Sensitive input"); requestSave(f); await f.controller.confirmSave();
    assert.equal(f.controller.getSnapshot().denied, true); assert.equal(f.controller.getSnapshot().hasDraft, false);
    assert.ok(!html(f).includes("Sensitive input")); const count = f.calls.length; await f.controller.reload(); await f.controller.exportRevision(1); assert.equal(f.calls.length, count);
  }
});

test("adapter + original SideEffectFence suppress download after revalidation and cancel late 403", async () => {
  const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let downloaded = 0;
  const api = createMarketingGenerationApi(async (url) => url.includes("/export?") ? wait.promise : detail(), fence, () => { throw new Error("must not deny new identity"); });
  const f = fixture({}, { api, onExport: value => { downloaded++; deliverMarketingResultExport(fence, value); } }); await f.controller.start();
  const pending = f.controller.exportRevision(1); fence.invalidate(); fence.activate(); wait.reject({ status: 403 }); await pending;
  assert.equal(downloaded, 0); assert.equal(f.controller.getSnapshot().denied, false); assert.match(html(f), /取消/);
});

test("StrictMode setup-cleanup-setup can restart while first output stays cancelled", async () => {
  const wait = deferred(); let reads = 0;
  const f = fixture({ detail: () => ++reads === 1 ? wait.promise : Promise.resolve(detail()) });
  const first = f.controller.start(); f.controller.dispose(); await f.controller.start();
  wait.resolve(detail({ enterpriseId: "enterprise-B" })); await first;
  assert.equal(f.controller.getSnapshot().detail.generation.enterpriseId, "enterprise-A"); assert.equal(f.controller.getSnapshot().error, null);
});

test("identity/session/enterprise/task/generation/permissions remount key changes and missing IDs render inert", () => {
  const f = fixture(); const first = captureRender(MarketingResultCompare, f.props);
  for (const patch of [{ sessionKey: "new-session" }, { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }, { taskId: "task-B" },
    { generationId: "generation-B" }, { enterprise: { ...f.props.enterprise, canEdit: false } }, { enterprise: { ...f.props.enterprise, canExport: false } }]) {
    assert.notEqual(captureRender(MarketingResultCompare, { ...f.props, ...patch }).key, first.key);
  }
  for (const patch of [{ sessionKey: "" }, { taskId: null }, { generationId: null }, { currentSourceRevision: 0 }]) {
    const value = captureRender(MarketingResultCompare, { ...f.props, ...patch }); assert.equal(value.type, "section"); assert.equal(nodes(value, node => node.type === "button").length, 0);
  }
});

test("line comparison is bounded, exact, escaped and degrades safely on long/complex input", async () => {
  assert.deepEqual(compareSavedText("same\nold", "same\nnew").lines.map(line => line.changed), [false, true]);
  assert.equal(compareSavedText("a\n", "a").lines[1].right, null);
  assert.equal(compareSavedText("a\r\n", "a\n").lines[0].left, "a\r");
  for (const input of ["x".repeat(COMPARE_LIMITS.characters + 1), "x\n".repeat(COMPARE_LIMITS.lines), "x".repeat(COMPARE_LIMITS.lineLength + 1), "text\u202econtrol", "a\u0000b"]) {
    assert.equal(compareSavedText(input, "other").mode, "columns");
  }
  assert.equal(compareSavedText(Array.from({ length: 240 }, () => "x").join("\n"), "other").mode, "lines");
  const attack = '<script>alert("x")</script>\n<img src=x onerror=alert(1)>';
  const f = fixture({ detail: async () => detail({}, [version(1, attack), version(2)]) }); await f.controller.start();
  assert.ok(!html(f).includes("<script>")); assert.match(html(f), /&lt;script&gt;/); assert.ok(!html(f).includes("<img"));
  const large = fixture({ detail: async () => detail({}, [version(1, attack + "x".repeat(13000)), version(2)]) }); await large.controller.start();
  assert.match(html(large), /双栏原文/); assert.ok(!html(large).includes("<script>"));
});

test("no browser persistence, synthetic endpoint, HTML injection or external diff dependency", () => {
  const source = ["state.ts", "compare.ts", "response.ts", "marketing-result-compare.tsx"].map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(source, /localStorage|sessionStorage|dangerouslySetInnerHTML|\bfetch\(|axios|from ["'](?:diff|monaco)/);
  assert.throws(() => validateResultDetail(detail({ id: "other" }), { enterpriseId: "enterprise-A", taskId: "task-A", generationId: "generation-A" }));
});
