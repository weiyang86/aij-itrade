import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGovernanceController, assertGovernanceView } from "./state.ts";
import { chain, casePath, graphSelection, curveBetween, tables, relations } from "./catalog.ts";
import { createMotionController, TRANSITION_MS } from "./motion.ts";
const producer = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8"));
const initial = () => structuredClone(producer.before);
const permissions = { view: true, operate: true, export: true, manage: true };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, permissionsPatch = {}) {
  const calls = [];
  const api = { read: async (...args) => { calls.push(["read", ...args]); return initial(); },
    check: async (...args) => { calls.push(["check", ...args]); return structuredClone(producer.checked); },
    repair: async (...args) => { calls.push(["repair", ...args]); return structuredClone(producer.sourceRepaired); },
    export: async (...args) => { calls.push(["export", ...args]); return structuredClone(producer.exported); }, ...overrides };
  const exports = [];
  const controller = createGovernanceController({ api, enterpriseId: "enterprise-A", permissions: { ...permissions, ...permissionsPatch }, requestKey: () => "request-123", onExport: response => exports.push(response) });
  return { controller, calls, exports };
}
test("actual serialized producer counts are displayed; start/read never writes or repairs", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.read();
  assert.deepEqual(f.calls.map(call => call[0]), ["read", "read"]);
  const a = f.controller.getSnapshot().view.assessment;
  assert.equal(a.score, 75); assert.equal(a.passed, 9); assert.equal(a.tested, 12); assert.equal(a.openRules, 3); assert.equal(a.impact, 3);
  f.controller.openEvidence("source"); assert.equal(f.controller.getSnapshot().evidenceView.rules[0].rows[0].source_ref, "");
});
test("canonical repair requires confirmation and transmits only revision/enterprise/request key", async () => {
  const calls = []; const f = fixture({ repair: async (...args) => { calls.push(args); return structuredClone(producer.sourceRepaired); } });
  await f.controller.start(); await f.controller.scan(); f.controller.openEvidence("source"); await f.controller.repair(); assert.equal(calls.length, 0);
  f.controller.confirm(true); await f.controller.repair();
  assert.equal(calls.length, 1); assert.equal(calls[0][0], "source");
  assert.deepEqual(calls[0][1], { enterpriseId: "enterprise-A", expectedRevision: 1, requestKey: "request-123" });
  assert.equal(f.controller.getSnapshot().operation.id, producer.sourceRepaired.run.id);
  assert.equal(f.controller.getSnapshot().view.revision, producer.sourceRepaired.revision);
});
test("conflict retains exact evidence and checked input through refresh until explicit re-confirmation", async () => {
  let reads = 0;
  const f = fixture({ read: async () => structuredClone(++reads === 1 ? producer.before : producer.checked), repair: async () => { throw { status: 409, correlationId: "cid-test" }; } });
  await f.controller.start(); f.controller.openEvidence("source"); f.controller.confirm(true);
  const old = f.controller.getSnapshot().evidenceView;
  await f.controller.repair(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().confirmed, true);
  assert.match(f.controller.getSnapshot().error, /cid-test/);
  await f.controller.read(); assert.equal(f.controller.getSnapshot().evidenceView, old); assert.equal(f.controller.getSnapshot().confirmed, true); assert.equal(f.controller.getSnapshot().view.revision, 1);
  f.controller.useCurrentEvidence(); assert.equal(f.controller.getSnapshot().confirmed, false); assert.equal(f.controller.getSnapshot().evidenceRevision, 1);
});
test("uncertain request retry reuses same immutable body and key, blocking a different write", async () => {
  const calls = []; let attempts = 0;
  const f = fixture({ check: async body => { calls.push(body); if (++attempts === 1) throw new Error("network unknown"); return structuredClone(producer.checked); } });
  await f.controller.start(); await f.controller.scan(); assert.equal(f.controller.getSnapshot().retry, "check");
  f.controller.openEvidence("country"); assert.equal(f.controller.getSnapshot().evidence, null);
  await f.controller.retry(); assert.equal(calls.length, 2); assert.equal(calls[0], calls[1]); assert.equal(f.controller.getSnapshot().retry, null);
});
test("no operation or export under readonly, missing manage, view denial or empty confirmation", async () => {
  for (const patch of [{ operate: false }, { manage: false }, { view: false }]) {
    const f = fixture({}, patch); await f.controller.start(); f.controller.openEvidence("source"); f.controller.confirm(true); await f.controller.repair(); await f.controller.scan();
    assert.ok(f.calls.every(call => call[0] === "read"));
  }
  const f = fixture({}, { export: false }); await f.controller.start(); await f.controller.export(); assert.equal(f.exports.length, 0);
});
test("pending duplicates cannot submit; dispose aborts and old late success cannot update state", async () => {
  const delayed = deferred(); let signal, count = 0;
  const f = fixture({ check: async (_body, inputSignal) => { count++; signal = inputSignal; return delayed.promise; } });
  await f.controller.start(); const pending = f.controller.scan(); await f.controller.scan(); assert.equal(count, 1);
  f.controller.dispose(); assert.equal(signal.aborted, true); delayed.resolve(structuredClone(producer.checked)); await pending;
  assert.equal(f.controller.getSnapshot().view, null); assert.equal(f.controller.getSnapshot().operation, null);
});
test("late old export has no Blob sink and old denial cannot purge a restarted identity", async () => {
  const delayed = deferred(); const f = fixture({ export: async () => delayed.promise });
  await f.controller.start(); const pending = f.controller.export(); f.controller.dispose(); await f.controller.start();
  delayed.resolve(structuredClone(producer.exported)); await pending; assert.equal(f.exports.length, 0); assert.equal(f.controller.getSnapshot().view.enterpriseId, "enterprise-A");
  const wait = deferred(); let reads = 0;
  const other = fixture({ read: async () => ++reads === 1 ? wait.promise : initial() }); const read = other.controller.start(); other.controller.dispose(); await other.controller.start(); wait.reject({ status: 403 }); await read;
  assert.equal(other.controller.getSnapshot().denied, false); assert.equal(other.controller.getSnapshot().view.enterpriseId, "enterprise-A");
});
test("current denial purges protected evidence while mismatched producer is never displayed", async () => {
  const f = fixture({ check: async () => { throw { status: 403 }; } }); await f.controller.start(); f.controller.openEvidence("event"); await f.controller.scan();
  assert.equal(f.controller.getSnapshot().denied, true); assert.equal(f.controller.getSnapshot().view, null); assert.equal(f.controller.getSnapshot().evidenceView, null);
  assert.throws(() => assertGovernanceView({ ...initial(), enterpriseId: "enterprise-B" }, "enterprise-A"));
  const wrong = initial(); wrong.rules[0].rows[0].synthetic = false; assert.throws(() => assertGovernanceView(wrong, "enterprise-A"));
});
test("real export receipt passes unchanged once and oversize export fails closed", async () => {
  const exported = structuredClone(producer.exported); const f = fixture({ export: async () => exported }); await f.controller.start(); await f.controller.export();
  assert.equal(f.exports[0], exported);
  const bad = fixture({ export: async () => ({ ...exported, total: 501 }) }); await bad.controller.start(); await bad.controller.export(); assert.equal(bad.exports.length, 0);
});
test("prototype logical catalog preserves 15 stable nodes, 18 edges, all case paths and topic intersections", () => {
  assert.equal(tables.length, 15); assert.equal(relations.length, 18); assert.equal(new Set(tables.map(t => t.id)).size, 15);
  for (const id of ["source", "country", "event"]) { const selected = casePath(id); assert.equal(selected.nodes.size, 4); assert.equal(selected.links.size, 3); }
  const upstream = chain("dws_trade_compliance"); assert.ok(upstream.nodes.has("ods_industry_document")); assert.ok(upstream.nodes.has("ads_rag_citations")); assert.equal(upstream.nodes.has("ads_campaign_insight"), false);
  const filtered = graphSelection("atlas", "source", "market", "ads_rag_citations"); assert.ok(filtered.nodes.has("dws_market_signals")); assert.equal(filtered.nodes.has("dws_trade_compliance"), false);
  assert.equal(graphSelection("atlas", "source", "all", ""), null);
  assert.equal(curveBetween({ left: 10, right: 20, top: 10, height: 20 }, { left: 100, right: 130, top: 20, height: 20 }, { left: 0, top: 0 }, false, 0), "M 20 20 C 58.4 20, 61.6 30, 100 30");
});
test("motion is paused by default; replay advances three 2050ms transitions and finishes; every timer clears", () => {
  const timers = new Map(); let next = 0, state;
  const controller = createMotionController(value => { state = value; }, { now: () => 0, set(fn, ms) { assert.equal(ms, TRANSITION_MS); timers.set(++next, fn); return next; }, clear(id) { timers.delete(id); } });
  assert.equal(controller.getSnapshot().paused, true);
  controller.replay(); assert.equal(state.phase, 1); assert.equal(timers.size, 1);
  const tick = () => { const [id, fn] = [...timers][0]; timers.delete(id); fn(); };
  tick(); assert.equal(state.phase, 2); controller.pause(); assert.equal(state.paused, true); assert.equal(timers.size, 0);
  controller.resume(); tick(); assert.equal(state.phase, 3); tick(); assert.deepEqual(state, { phase: 0, paused: true, playing: false }); assert.equal(timers.size, 0);
  controller.replay(); controller.dispose(); assert.equal(timers.size, 0); controller.replay(); assert.equal(timers.size, 0);
});
test("pause/resume keeps the remaining phase duration aligned with paused SMIL time", () => {
  let now = 0, next = 0; const timers = new Map();
  const controller = createMotionController(() => {}, { now: () => now, set(fn, ms) { timers.set(++next, { fn, ms }); return next; }, clear(id) { timers.delete(id); } });
  controller.replay(); now = 700; controller.pause(); assert.equal(timers.size, 0);
  now = 5000; controller.resume(); assert.equal([...timers.values()][0].ms, 1350);
  now = 5300; controller.pause(); controller.resume(); assert.equal([...timers.values()][0].ms, 1050);
  controller.stop(); assert.equal(timers.size, 0);
});
