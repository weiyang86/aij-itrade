import "./native-loader.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { apiDouble, detail, exported } from "../business-questions/test-fixtures.mjs";

const { createBusinessQuestionsController } = await import("../business-questions/state.ts");
const { validateQuestion } = await import("../business-questions/model.ts");
const { questions } = await import("../business-questions/types.ts");

const sample = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8"));
const source = readFileSync(new URL("./workspace.tsx", import.meta.url), "utf8");
function fixture(api = apiDouble(), patch = {}) {
  const deliveries = [];
  const options = { api, enterpriseId: "enterprise-A", synthetic: true,
    permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true,
    requestKey: () => "unit-only-original-request-key", onExport: data => deliveries.push(data), ...patch };
  return { c: createBusinessQuestionsController(options), deliveries };
}

test("actual original-API producer history and null answer pass the original controller unchanged; start only lists history", async () => {
  assert.equal(sample.serverProduced, true);
  assert.equal(sample.applicationSourceSha, "68394003d9c2b1bb80c60738ed594dae59bbd760");
  assert.equal(sample.newModelRequests, 0);
  const calls = [];
  const forbidden = async () => { throw new Error("No automatic paid/export/refresh call allowed"); };
  const c = createBusinessQuestionsController({ enterpriseId: sample.question.question.enterpriseId, synthetic: true,
    permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true,
    api: { list: async (...args) => { calls.push(["list", ...args.slice(0, 3)]); return sample.history; },
      detail: async (_enterprise, id) => { calls.push(["detail", id]); return sample.question; },
      create: forbidden, refresh: forbidden, exportVersion: forbidden } });
  await c.start();
  assert.deepEqual(calls, [["list", sample.question.question.enterpriseId, 1, 20]]);
  assert.equal(c.getSnapshot().detail, null);
  assert.equal(c.getSnapshot().history, sample.history);
  await c.open(sample.question.question.id);
  assert.equal(c.getSnapshot().detail, sample.question);
  assert.equal(c.getSnapshot().selected, "q1", "history detail does not mutate the selected preset");
  assert.equal(c.getSnapshot().detail.answer, null);
  assert.equal(c.getSnapshot().detail.question.status, "failed");
  assert.equal(c.getSnapshot().binding, null);
  c.dispose();
});

test("unit doubles: explicit same-key retry, CAS rejection and original refresh do not replace binding or original Run", async () => {
  const calls = [];
  const { c } = fixture(apiDouble({ create: async input => { calls.push(input); throw { status: calls.length === 1 ? 503 : 409 }; } }));
  c.select("q3"); await c.submit();
  const binding = c.getSnapshot().binding;
  c.select("q2"); await c.submit();
  assert.equal(c.getSnapshot().binding, binding); assert.equal(c.getSnapshot().selected, "q3");
  assert.equal(calls[0].requestKey, calls[1].requestKey);
  assert.deepEqual(Object.keys(calls[0]).sort(), ["enterpriseId", "questionId", "requestKey"]);
  c.setApi(apiDouble()); await c.submit();
  const run = c.getSnapshot().detail.question.runId;
  c.setApi(apiDouble({ refresh: async () => { const changed = detail("q3"); changed.question.runId = "other-run"; return changed; } }));
  await c.refresh(); assert.equal(c.getSnapshot().detail.question.runId, run); assert.ok(c.getSnapshot().error);
});

test("unit doubles: export delivers exact original receipt object; missing sink/permissions cannot deliver", async () => {
  const object = exported();
  const f = fixture(apiDouble({ exportVersion: async () => object }));
  await f.c.submit(); await f.c.exportVersion(); assert.equal(f.deliveries[0], object);
  for (const patch of [{ onExport: undefined }, { permissions: { view: true, operate: true, export: false } }]) {
    let called = false;
    const readonly = fixture(apiDouble({ exportVersion: async () => { called = true; return object; } }), patch);
    await readonly.c.submit(); await readonly.c.exportVersion(); assert.equal(called, false);
  }
});

test("unit doubles: readonly remains able to read authorized history but cannot submit or refresh", async () => {
  for (const patch of [{ executeAllowed: false }, { readRunAllowed: false }, { permissions: { view: true, operate: false, export: true } }]) {
    let created = 0, refreshed = 0;
    const { c } = fixture(apiDouble({ create: async () => { created++; return detail(); }, refresh: async () => { refreshed++; return detail(); } }), patch);
    await c.start(); await c.open("question-A"); await c.submit(); await c.refresh();
    assert.ok(c.getSnapshot().detail); assert.equal(created, 0); assert.equal(refreshed, 0);
  }
});

test("unit doubles: all five original IDs and truthful queued/running/failed/empty/null answers stay with original validation", async () => {
  assert.deepEqual(Object.keys(questions), ["q1", "q2", "q3", "q4", "q5"]);
  for (const questionId of Object.keys(questions)) {
    const d = detail(questionId);
    assert.equal(validateQuestion(d, "enterprise-A", true), d);
  }
  for (const status of ["queued", "running", "failed", "empty"]) {
    const d = detail(); d.question.status = status; d.answer = null;
    if (status === "empty") { d.question.runId = null; d.snapshot.metrics.forEach(m => { m.value = 0; }); d.snapshot.sources = []; d.snapshot.sourceRecordIds = []; }
    const { c } = fixture(apiDouble({ create: async () => d })); await c.submit();
    assert.equal(c.getSnapshot().detail, d); assert.equal(c.getSnapshot().detail.answer, null);
  }
});

test("unit doubles: denial cannot be cleared by select/newQuestion/retry and late disposed result cannot cross identity", async () => {
  const { c } = fixture(apiDouble({ list: async () => { throw { status: 403 }; } }));
  await c.start(); c.select("q3"); c.newQuestion(); await c.submit();
  assert.equal(c.getSnapshot().denied, true); assert.equal(c.getSnapshot().detail, null);
  let resolve;
  const wait = new Promise(yes => { resolve = yes; });
  const delayed = fixture(apiDouble({ create: () => wait }));
  const pending = delayed.c.submit(); delayed.c.dispose(); resolve(detail()); await pending;
  assert.equal(delayed.c.getSnapshot().detail, null);
});

test("component reuses the sole original owner/lifecycle/key, delegates trusted navigation, and contains no transport/storage/export clone", () => {
  assert.match(source, /from "\.\.\/business-questions\/state"/);
  assert.match(source, /useSyncExternalStore\(controller.subscribe, controller.getSnapshot, controller.getSnapshot\)/);
  assert.match(source, /controller.start\(\); return \(\) => controller.dispose\(\)/);
  assert.match(source, /controller.setApi\(props.api\)/); assert.match(source, /controller.setOnExport\(props.onExport\)/);
  assert.match(source, /JSON.stringify\(\[props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.permissions.view, props.permissions.operate, props.permissions.export, props.executeAllowed, props.readRunAllowed, !!props.onExport\]\)/);
  assert.match(source, /props.onOpenSource\?\.\(row\)/);
  assert.match(source, /showModal\(\)/); assert.match(source, /onClose=\{\(\) => trigger.current\?\.focus\(\)\}/);
  assert.match(source, /该快照不属于当前选题/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|setInterval|setTimeout|new Blob|createObjectURL|JSON.parse|structuredClone|dangerouslySetInnerHTML|href=|<h1/);
  const css = readFileSync(new URL("./workspace.module.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 450px\)/); assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /max-height: calc\(100dvh/); assert.match(css, /overscroll-behavior: contain/);
});
