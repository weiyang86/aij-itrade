import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { TradeVersionCompare, TradeVersionCompareView } = require("./trade-version-compare.tsx");
const { createTradeVersionCompareController } = require("./state.ts");
const { compareManualFields, compareSavedText } = require("./comparison.ts");
const { TradeDocumentsSession } = require("../trade-workbench/documents-model.ts");
const { activeSource } = require("../trade-workbench/model.ts");
const time = "2026-11-30T01:02:03.004Z";
const field = (id, value = id, label = id) => ({ id, label, value, provenance: "manual" });
const version = (revision, patch = {}) => ({ revision, draft: { documentType: "contract", text: `Saved ${revision}`, fields: [] },
  step: 1, actorMemberId: `member-${revision}`, createdAt: time, ...patch });
function fixture(patch = {}) {
  const calls = [], versions = [version(2), version(1)];
  const current = { id: "doc-A", enterpriseId: "enterprise-A", ownerMemberId: "owner-A", revision: 2,
    sourceMode: "text", file: null, draft: versions[0].draft, step: 1, synthetic: true, createdAt: time, updatedAt: time };
  const props = { enterpriseId: "enterprise-A", sessionKey: "session-A", current, versions, permissions: { view: true, operate: true },
    busy: false, dirty: false, conflict: false, onLoadDraft: value => { calls.push(value); return true; }, ...patch };
  return { props, calls, controller: createTradeVersionCompareController(props) };
}
const view = f => captureRender(TradeVersionCompareView, { ...f.props, state: f.controller.getSnapshot(), controller: f.controller, returnFocus: { current: null } });
const html = f => renderToStaticMarkup(view(f));
function nodes(node, predicate, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  nodes(node.props?.children, predicate, found); return found;
}
const content = node => typeof node !== "object" ? String(node ?? "") : Array.isArray(node) ? node.map(content).join("") : content(node?.props?.children);
const button = (f, label) => nodes(view(f), node => node.type === "button" && content(node) === label)[0];
const load = f => button(f, "将基准旧版本载入人工草稿").props.onClick();
function update(f, patch) { f.props = { ...f.props, ...patch }; f.controller.update(f.props); }

test("SSR exports real component, sorts saved versions and shows exact members and ISO times", () => {
  const f = fixture();
  assert.equal(f.controller.getSnapshot().left, 1); assert.equal(f.controller.getSnapshot().right, 2);
  const markup = renderToStaticMarkup(React.createElement(TradeVersionCompare, f.props));
  assert.match(markup, /member-1/); assert.match(markup, /member-2/); assert.match(markup, /2026-11-30T01:02:03.004Z/);
  assert.match(markup, /原编辑区/); assert.match(markup, /保存人工复核/); assert.equal(f.calls.length, 0);
});

test("null document, missing identity, foreign enterprise, empty and single histories show honest disabled states", () => {
  for (const patch of [{ current: null }, { sessionKey: "" }, { enterpriseId: "enterprise-B" }]) {
    const f = fixture(patch); assert.match(html(f), /请先读取/); assert.doesNotMatch(html(f), /member-1/);
    f.controller.requestLoad(); assert.equal(f.controller.getSnapshot().confirmation, null);
  }
  const empty = fixture({ versions: [] }); assert.match(html(empty), /暂无历史版本/);
  const one = fixture({ versions: [version(1)] }); assert.match(html(one), /只有一个/);
  assert.equal(button(one, "将基准旧版本载入人工草稿").props.disabled, true);
  one.controller.requestLoad(); assert.equal(one.controller.getSnapshot().confirmation, null);
});

test("saved field IDs survive reorder and rename; addition/deletion/correction have explicit direction", () => {
  const left = { fields: [field("z"), field("same"), field("rename", "value", "old label"), field("edit", "old")] };
  const right = { fields: [field("edit", "new"), field("rename", "value", "new label"), field("same"), field("a")] };
  const rows = compareManualFields(left, right);
  assert.deepEqual(rows.map(row => [row.id, row.change]), [["a", "新增"], ["edit", "更正"], ["rename", "更正"], ["same", "相同"], ["z", "删除"]]);
  const f = fixture({ versions: [version(1, { draft: { documentType: "invoice", text: "old\nremoved", ...left } }),
    version(2, { draft: { documentType: "contract", text: "new", ...right } })] });
  assert.match(html(f), /文档类型 · 更正/); assert.match(html(f), /删除/); assert.match(html(f), /新增/); assert.match(html(f), /new label/);
});

test("shared positional comparison preserves whitespace/CR and distinguishes missing/empty lines", () => {
  const compared = compareSavedText("a\r\n", "a\nnew\nextra");
  assert.equal(compared.mode, "lines"); assert.equal(compared.lines[0].left, "a\r");
  assert.equal(compared.lines[1].left, ""); assert.equal(compared.lines[2].left, null);
  assert.equal(compared.changed, 3);
  const f = fixture({ versions: [version(1, { draft: { documentType: "other", text: "", fields: [] } }),
    version(2, { draft: { documentType: "other", text: "", fields: [] } })] });
  assert.match(html(f), /两版均无正文/); assert.match(html(f), /两版均无人工字段/);
});

test("shared bounded fallback keeps full saved bytes and renders all text safely", () => {
  for (const text of ["X".repeat(12001), "x\n".repeat(241), "X".repeat(1201), "x\u202ey"]) {
    assert.equal(compareSavedText(text, "other").mode, "columns");
  }
  const payload = '<script>alert("x")</script><img src=x onerror=alert(1)>';
  const f = fixture({ versions: [version(1, { actorMemberId: payload, draft: { documentType: "other", text: payload + "X".repeat(12001), fields: [field("id", payload, payload)] } }), version(2)] });
  const markup = html(f); assert.match(markup, /长文使用双栏/); assert.match(markup, /X{12001}/);
  assert.match(markup, /&lt;script&gt;/); assert.doesNotMatch(markup, /<script>|<img/);
});

test("no view hides saved bytes; readonly/dirty/conflict/busy block handlers as well as buttons", () => {
  const scenarios = [[{ permissions: { view: false, operate: true } }, /没有贸易文档查看/],
    [{ permissions: { view: true, operate: false } }, /只读权限/], [{ dirty: true }, /未保存输入/], [{ conflict: true }, /版本冲突/], [{ busy: true }, /正在加载/]];
  for (const [patch, message] of scenarios) {
    const f = fixture(patch); assert.match(html(f), message);
    f.controller.requestLoad(); assert.equal(f.controller.getSnapshot().confirmation, null); assert.equal(f.calls.length, 0);
    const trigger = button(f, "将基准旧版本载入人工草稿"); if (trigger) assert.equal(trigger.props.disabled, true);
    else assert.doesNotMatch(html(f), /Saved 1/);
  }
});

test("native select handler chooses saved revisions only; same/latest version cannot load", () => {
  const f = fixture();
  nodes(view(f), node => node.type === "select")[0].props.onChange({ currentTarget: { value: "2" } });
  assert.match(html(f), /当前选择相同版本/); assert.equal(button(f, "将基准旧版本载入人工草稿").props.disabled, true);
  f.controller.requestLoad(); assert.equal(f.controller.getSnapshot().confirmation, null);
  f.controller.select("left", 99); assert.equal(f.controller.getSnapshot().left, 2);
  assert.equal(f.calls.length, 0);
});

test("request/cancel/confirm are explicit, frozen to exact source and invoke host only once", () => {
  const f = fixture(), before = JSON.stringify(f.props);
  load(f); const cancelled = f.controller.getSnapshot().confirmation;
  assert.equal(f.calls.length, 0); assert.equal(cancelled.currentRevision, 2); assert.equal(cancelled.source.revision, 1);
  f.controller.cancel(cancelled); f.controller.confirm(cancelled); assert.equal(f.calls.length, 0);
  load(f); const token = f.controller.getSnapshot().confirmation;
  f.controller.confirm(cancelled); assert.equal(f.calls.length, 0);
  f.controller.confirm(token); f.controller.confirm(token); assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0], version(1)); assert.equal(JSON.stringify(f.props), before);
  assert.equal(f.controller.getSnapshot().confirmation, null); assert.equal(f.controller.getSnapshot().feedback, "loaded");
  f.calls[0].draft.text = "host mutated its copy"; assert.equal(f.props.versions[1].draft.text, "Saved 1");
});

test("confirmation is revoked by identity/enterprise/record/current revision/content/history or permission changes, even if reverted", () => {
  const patches = f => [{ sessionKey: "session-B" }, { enterpriseId: "enterprise-B" }, { current: { ...f.props.current, id: "doc-B" } },
    { current: { ...f.props.current, revision: 3 } }, { current: { ...f.props.current, draft: { ...f.props.current.draft, text: "changed" } } },
    { versions: [version(2), version(1, { actorMemberId: "other" })] }, { versions: [version(2)] },
    { permissions: { view: false, operate: false } }, { permissions: { view: true, operate: false } }, { busy: true }, { dirty: true }, { conflict: true }];
  for (let i = 0; i < patches(fixture()).length; i++) {
    const f = fixture(), original = f.props; load(f); const token = f.controller.getSnapshot().confirmation;
    update(f, patches(f)[i]); assert.equal(f.controller.getSnapshot().confirmation, null);
    f.controller.confirm(token); update(f, original); f.controller.confirm(token); assert.equal(f.calls.length, 0);
  }
});

test("in-place snapshot mutation and teardown cannot execute a retained confirmation", () => {
  const f = fixture(); load(f); const token = f.controller.getSnapshot().confirmation;
  f.props.versions[1].draft.text = "mutated after request"; f.controller.confirm(token); assert.equal(f.calls.length, 0);
  const g = fixture(); load(g); const old = g.controller.getSnapshot().confirmation;
  g.controller.dispose(); g.controller.confirm(old); g.controller.activate(); g.controller.confirm(old); assert.equal(g.calls.length, 0);
});

test("equal fresh props preserve confirmation; updated callback uses latest host port", () => {
  const f = fixture(), newer = []; load(f); const token = f.controller.getSnapshot().confirmation;
  update(f, { versions: JSON.parse(JSON.stringify([...f.props.versions].reverse())), onLoadDraft: value => { newer.push(value); return true; } });
  assert.equal(f.controller.getSnapshot().confirmation, token); f.controller.confirm(token);
  assert.equal(f.calls.length, 0); assert.equal(newer.length, 1);
});

test("stale host current revision and duplicate version numbers refuse restoration", () => {
  for (const versions of [[version(3), version(1)], [version(1), version(1)]]) {
    const f = fixture({ versions }); f.controller.requestLoad(); assert.equal(f.controller.getSnapshot().confirmation, null);
    assert.equal(button(f, "将基准旧版本载入人工草稿").props.disabled, true);
  }
});

test("existing restore loads only unsaved manual draft; original save sends expectedRevision and old versions remain unchanged (in-memory port)", async () => {
  const f = fixture(), updates = [], old = JSON.stringify(f.props.versions);
  const session = new TradeDocumentsSession({ read: async () => f.props.current, versions: async () => f.props.versions,
    update: async (id, body) => { updates.push({ id, body }); return { ...f.props.current, revision: 3, draft: body.draft, step: body.step }; } }, "enterprise-A");
  await session.open("doc-A"); await session.versions(); const boundary = session.restoreBoundary();
  update(f, { onLoadDraft: value => session.restoreSelected(value, boundary, true) }); load(f);
  f.controller.confirm(f.controller.getSnapshot().confirmation);
  assert.equal(session.snapshot().dirty, true); assert.equal(session.snapshot().active.revision, 2);
  assert.equal(activeSource(session.snapshot().value).draft.text, "Saved 1"); assert.equal(updates.length, 0);
  await session.save(); assert.equal(updates[0].body.expectedRevision, 2); assert.equal(session.snapshot().active.revision, 3);
  assert.equal(JSON.stringify(f.props.versions), old);
});

test("host false/throw retains confirmation, reports refusal, never claims loaded and cannot retry the consumed token", () => {
  for (const throws of [false, true]) {
    let calls = 0;
    const f = fixture({ onLoadDraft: () => { calls++; if (throws) throw new Error("private host detail"); return false; } });
    load(f); const token = f.controller.getSnapshot().confirmation;
    f.controller.confirm(token); f.controller.confirm(token);
    assert.equal(calls, 1); assert.equal(f.controller.getSnapshot().confirmation, token);
    assert.equal(f.controller.getSnapshot().feedback, "rejected");
    const messages = html(f); assert.match(messages, /宿主拒绝载入/); assert.doesNotMatch(messages, /已载入未保存/);
    assert.match(messages, /<dialog[^>]+aria-labelledby=/); assert.match(messages, /宿主未接收载入/);
    assert.match(messages, /disabled=""[^>]*>确认载入未保存草稿/);
    f.controller.cancel(token); assert.equal(f.controller.getSnapshot().confirmation, null);
  }
});
