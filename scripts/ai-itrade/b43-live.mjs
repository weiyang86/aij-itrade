// Root-only original HTTP and read-only preservation evidence. No configuration resets.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory, privateJson } from "./test-config.mjs";
const [action] = process.argv.slice(2);
assert.ok(["opening", "verify", "generate", "retry", "recover", "result"].includes(action));
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const taskId = "48b0e54a-579f-476b-ad12-998d1ca0e6aa", planId = "4321784c-89fc-4462-ac6e-8fcfb51b67ce";
const taskPath = "/client/plugins/ai-itrade/marketing-tasks/" + taskId, query = "?" + new URLSearchParams({ enterpriseId });
const artifact = ".artifacts/itrade-test/B43/", openingPath = resolve(directory, "B43-opening.json");
mkdirSync(artifact, { recursive: true });
let sequence = 0;
async function http(path, method = "GET", body, status = 200, actor = "clients.author") {
  const result = await scoped.http({ name: "b43_" + (++sequence), actor, path, method, body });
  assert.equal(result.status, status, method + " " + path + " " + JSON.stringify(result.envelope).slice(0, 500));
  return result.envelope.data;
}
async function preservation() {
  const { rows: originals } = await scoped.sql("SELECT 'task' AS kind,md5(to_jsonb(t)::text) AS hash FROM ai_itrade_marketing_task t WHERE record_id=$1 UNION ALL SELECT 'task-version-'||revision,md5(to_jsonb(v)::text) FROM ai_itrade_marketing_task_version v WHERE record_id=$1 UNION ALL SELECT 'plan',md5(to_jsonb(p)::text) FROM ai_itrade_marketing_plan p WHERE id=$2 UNION ALL SELECT 'plan-version-'||revision,md5(to_jsonb(v)::text) FROM ai_itrade_marketing_plan_version v WHERE plan_id=$2 ORDER BY kind", [taskId, planId]);
  const { rows: reservations } = await scoped.sql("SELECT r.id,r.status,r.reserved_nanos::text,r.charged_nanos::text,b.id AS budget_id,b.run_key,b.limit_nanos::text FROM ai_evaluation_budget_reservation r JOIN ai_evaluation_budget_run b ON b.id=r.run_id WHERE b.project_id=$1 AND b.kind='application' ORDER BY r.id", [scoped.binding.projectId]);
  const { rows: runs } = await scoped.sql("SELECT id,agent_code,md5(snapshot::text) AS hash,expires_at,content_purged_at FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [scoped.binding.projectId]);
  return JSON.parse(JSON.stringify({ originals, reservations, runs }));
}
const before = await preservation();
if (action === "opening") {
  assert.equal(existsSync(openingPath), false, "Never overwrite opening");
  const task = await http(taskPath + query), plan = await http(taskPath + "/plans/" + planId + query);
  assert.equal(task.revision, 14); assert.equal(plan.plan.sourceRevision, 12); assert.equal(plan.plan.resultRevision, 1);
  privateJson(openingPath, { instanceId: scoped.binding.instanceId, taskId, planId, before, task, plan, at: new Date().toISOString() }, true);
  console.log(JSON.stringify({ status: "PASS", action, taskRevision: task.revision, planSource: plan.plan.sourceRevision, originalRequests: before.reservations.length, newModelRequests: 0 }));
} else {
  const opening = JSON.parse(readFileSync(openingPath, "utf8"));
  assert.equal(opening.instanceId, scoped.binding.instanceId);
  assert.deepEqual(before.originals, opening.before.originals, "Never mutate original task/plan/versions");
  for (const row of opening.before.reservations) assert.deepEqual(before.reservations.find(r => r.id === row.id), row);
  for (const row of opening.before.runs) {
    const after = before.runs.find(r => r.id === row.id); assert.ok(after);
    assert.ok(isDeepStrictEqual(after, row) || (row.hash && after.hash === null && after.content_purged_at && new Date(after.expires_at) <= new Date(after.content_purged_at)), "Only original-owner retention may purge expired snapshots");
  }
  const task = await http(taskPath + query), plan = await http(taskPath + "/plans/" + planId + query);
  assert.equal(task.revision, 14); assert.equal(plan.plan.sourceIsCurrent, false);
  assert.deepEqual(plan.plan.taskCompatibility, { currentRevision: 14, contentUnchanged: true });
  assert.equal(plan.plan.capabilities.canEdit, true); assert.deepEqual(plan.versions, opening.plan.versions);
  const ledger = { originalReservationsPreserved: true, originalTaskPlanVersionsPreserved: true, originalRunSnapshotsPreservedOrExpired: true,
    originalRequests: opening.before.reservations.length, currentRequests: before.reservations.length };
  if (action === "verify") {
    const list = await http(taskPath + "/plans" + query);
    assert.deepEqual(list.items.find(r => r.planId === planId).taskCompatibility, plan.plan.taskCompatibility);
    const exported = await http(taskPath + "/plans/" + planId + "/versions/1/export" + query);
    assert.deepEqual(exported.plan.taskCompatibility, plan.plan.taskCompatibility);
    const base = { enterpriseId, expectedSourceRevision: 13, language: "中文", planId, planRevision: 1, requestKey: "b43_stale_" + randomUUID().replaceAll("-", "") };
    await http(taskPath + "/plan-generations", "POST", base, 409);
    await http(taskPath + "/plans/" + planId + query, "GET", undefined, 401, "anonymous");
    await http(taskPath + "/plans/" + planId + query, "GET", undefined, 403, "clients.outsider");
    assert.deepEqual(await preservation(), before, "Read and denial paths create no model request or source changes");
    writeFileSync(artifact + "http.json", JSON.stringify({ status: "PASS", taskId, planId, taskRevision: 14, planSourceRevision: 12,
      compatibility: plan.plan.taskCompatibility, canEdit: true, newPlanModelRequests: 0, newModelRequests: 0, ...ledger, calls: scoped.calls }, null, 2), { mode: 0o600 });
  } else if (action === "generate" || action === "retry") {
    const intent = artifact + "generation-intent.json";
    let body;
    if (action === "generate") {
      assert.equal(existsSync(intent), false, "Exactly one explicit paid request; recover original intent instead of another submission");
      body = { enterpriseId, expectedSourceRevision: 14, language: task.draft.languages[0], planId, planRevision: 1, requestKey: "b43_copy_" + randomUUID().replaceAll("-", "") };
      writeFileSync(intent, JSON.stringify({ taskId, body, beforeRuns: before.runs.map(r => r.id), at: new Date().toISOString() }, null, 2), { mode: 0o600 });
    } else {
      assert.equal(existsSync(artifact + "generation.json"), false);
      const original = JSON.parse(readFileSync(intent, "utf8")); assert.equal(original.taskId, taskId);
      assert.deepEqual(before.runs.map(r => r.id), original.beforeRuns, "Previous transaction rolled back without any model Run");
      body = original.body;
    }
    const result = await http(taskPath + "/plan-generations", "POST", body, 201);
    writeFileSync(artifact + "generation.json", JSON.stringify(result, null, 2), { mode: 0o600 });
  } else if (action === "recover") {
    const intent = JSON.parse(readFileSync(artifact + "generation-intent.json", "utf8"));
    const { rows } = await scoped.sql("SELECT id FROM ai_itrade_marketing_generation WHERE record_id=$1 AND source_revision=14 AND created_at >= $2", [taskId, intent.at]);
    assert.equal(rows.length, 1, "Read exactly the original request; no resubmission");
    const result = await http(taskPath + "/plan-generations/" + rows[0].id + query);
    writeFileSync(artifact + "generation.json", JSON.stringify(result, null, 2), { mode: 0o600 });
  } else {
    const saved = JSON.parse(readFileSync(artifact + "generation.json", "utf8"));
    let result = await http(taskPath + "/plan-generations/" + saved.generation.id + query);
    if (result.generation.status === "queued" || result.generation.status === "running") {
      result = await http(taskPath + "/plan-generations/" + saved.generation.id + "/refresh", "POST", { enterpriseId }, 201);
    }
    assert.equal(result.generation.status, "succeeded"); assert.equal(result.generation.sourceRevision, 14);
    assert.ok(result.versions[0].text.length > 30);
    const binding = result.planBinding; assert.ok(binding); assert.equal(binding.planId, planId); assert.equal(binding.planRevision, 1);
    assert.equal(binding.taskDigest, opening.plan.plan.taskDigest);
    const newRuns = before.runs.filter(r => !opening.before.runs.some(old => old.id === r.id));
    assert.equal(newRuns.filter(r => r.agent_code === "itrade-marketing-plan").length, 0);
    assert.ok(before.reservations.length - opening.before.reservations.length <= 1, "At most one real copy request");
    writeFileSync(artifact + "result.json", JSON.stringify({ status: "PASS", taskId, planId, generationId: result.generation.id,
      sourceRevision: 14, planSourceRevision: 12, resultRevision: result.versions[0].revision, textLength: result.versions[0].text.length,
      originalPlanDigestPreserved: true, newPlanModelRequests: 0, newModelRequests: 1, ...ledger, calls: scoped.calls }, null, 2), { mode: 0o600 });
  }
  console.log(JSON.stringify({ status: "PASS", action, ...ledger }));
}
