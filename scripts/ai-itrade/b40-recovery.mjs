import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory, privateJson } from "./test-config.mjs";
import { adminApi } from "./b8-model-configuration.mjs";
const [mode] = process.argv.slice(2); assert.ok(["opening", "resume", "verify"].includes(mode));
const root = ".artifacts/itrade-test/B40/"; mkdirSync(root, { recursive: true });
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const taskId = "48b0e54a-579f-476b-ad12-998d1ca0e6aa", planId = "4321784c-89fc-4462-ac6e-8fcfb51b67ce";
const base = "/client/plugins/ai-itrade/marketing-tasks/" + taskId, query = "?enterpriseId=" + enterpriseId;
const hash = v => createHash("sha256").update(JSON.stringify(v)).digest("hex");
let sequence = 0;
async function call(path, method = "GET", actor = "clients.author", expected = method === "POST" ? 201 : 200) {
  const result = await scoped.http({ actor, name: "b40_" + (++sequence), path, method, ...(method === "POST" ? { body: { enterpriseId } } : {}) });
  assert.equal(result.status, expected, JSON.stringify({ path, status: result.status, code: result.envelope.error?.code })); return result.envelope.data;
}
async function accounting() {
  return (await scoped.sql("SELECT r.id,r.status,r.reserved_nanos::text,r.charged_nanos::text,b.limit_nanos::text,b.used_nanos::text,b.run_key FROM ai_evaluation_budget_reservation r JOIN ai_evaluation_budget_run b ON b.id=r.run_id WHERE b.project_id=$1 AND b.kind='application' ORDER BY r.id", [scoped.binding.projectId])).rows;
}
const task = await call(base + query); assert.equal(task.revision, 12);
let detail = await call(base + "/plans/" + planId + query);
assert.equal(detail.plan.sourceIsCurrent, true); assert.equal(detail.plan.requestedByCurrentMember, true);
const account = await accounting(), admin = await adminApi(), settings = await admin("/admin/ai/center/configuration");
assert.equal(settings.runtimeLimits.requestLimit, 1168); assert.equal(settings.runtimeLimits.effectiveBudgetNanos, "10000000000");
const statePath = resolve(directory, "B40-opening.json");
if (mode === "opening") {
  assert.equal(detail.plan.runId, null); assert.equal(detail.plan.status, "queued");
  privateJson(statePath, { instanceId: scoped.binding.instanceId, taskHash: hash(task), account, planBinding: hash([detail.plan.planId, detail.plan.sourceRevision, detail.plan.taskDigest, detail.plan.sources]),
    originalPlanCreated: detail.plan.createdAt, runtimeLimits: settings.runtimeLimits });
} else {
  const before = JSON.parse(readFileSync(statePath, "utf8")); assert.equal(before.instanceId, scoped.binding.instanceId); assert.equal(before.taskHash, hash(task));
  if (mode === "resume") {
    // A previous successful HTTP response may have been interrupted locally. Read
    // before retrying; the bound branch only reconciles its original immutable Run.
    if (!detail.plan.runId) detail = await call(base + "/plans/" + planId + "/refresh", "POST");
    assert.ok(detail.plan.runId); console.log(JSON.stringify({ phase: "ORIGINAL_REQUEST_BOUND", planId, runId: detail.plan.runId, status: detail.plan.status }));
    for (let index = 0; index < 15 && ["queued", "running"].includes(detail.plan.status) && !detail.plan.outcomeUncertain; index++) {
      await new Promise(resolve => setTimeout(resolve, 1200));
      detail = await call(base + "/plans/" + planId + "/refresh", "POST");
    }
    assert.equal(detail.plan.status, "succeeded"); assert.equal(detail.versions.length, 1);
  }
  const after = await accounting(); assert.ok(after.length - before.account.length >= 0 && after.length - before.account.length <= 1);
  for (const original of before.account) { const current = after.find(row => row.id === original.id); assert.ok(current); for (const key of ["status", "reserved_nanos", "charged_nanos", "limit_nanos", "run_key"]) assert.equal(current[key], original[key]); }
  assert.equal(hash([detail.plan.planId, detail.plan.sourceRevision, detail.plan.taskDigest, detail.plan.sources]), before.planBinding);
  assert.equal(detail.plan.createdAt, before.originalPlanCreated);
  for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await call(base + "/plans/" + planId + query, "GET", actor, status);
  assert.equal(hash(await call(base + query)), before.taskHash, "Recovery must not alter saved task");
  const receipt = { status: "PASS", mode, database: "127.0.0.1:55440/ai_itrade_test", planId, taskId, sourceRevision: 12,
    runId: detail.plan.runId, planStatus: detail.plan.status, savedVersions: detail.versions.length,
    originalReservations: before.account.length, currentReservations: after.length, newModelRequests: after.length - before.account.length,
    originalTaskAndSourcesPreserved: true, originalReservationsPreserved: true, runtimeLimits: settings.runtimeLimits, calls: scoped.calls };
  writeFileSync(root + mode + ".json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(receipt));
}
console.log(JSON.stringify({ status: "PASS", mode, planId }));
