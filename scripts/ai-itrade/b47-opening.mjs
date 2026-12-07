// Root-only read-only baseline. Real environment values and model metadata stay private.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory, loadTestState, privateJson } from "./test-config.mjs";
const [action] = process.argv.slice(2); assert.ok(["opening", "verify"].includes(action));
const s = await createB16RootHttp(), { owner, values } = loadTestState();
const path = resolve(directory, "B47-opening.json"), artifact = ".artifacts/itrade-test/B47/";
mkdirSync(artifact, { recursive: true });
const tables = ["ai_itrade_marketing_task", "ai_itrade_marketing_task_version", "ai_itrade_marketing_plan", "ai_itrade_marketing_plan_version",
  "ai_itrade_marketing_generation", "ai_itrade_marketing_result_version", "ai_itrade_marketing_generation_plan_binding",
  "ai_itrade_campaign", "ai_itrade_campaign_publication", "ai_itrade_lead", "ai_itrade_trade_document", "ai_itrade_trade_document_version",
  "ai_itrade_business_question", "ai_knowledge_document", "ai_knowledge_document_version", "ai_itrade_industry_batch", "ai_itrade_industry_row"];
const originals = {};
for (const table of tables) {
  const { rows: [exists] } = await s.sql("SELECT to_regclass($1) AS name", ["public." + table]); assert.ok(exists.name, table);
  originals[table] = (await s.sql("SELECT md5(to_jsonb(t)::text) AS hash FROM public." + table + " t ORDER BY hash")).rows.map(r => r.hash);
}
const { rows: budgets } = await s.sql("SELECT id,run_key,used_nanos::text,limit_nanos::text FROM ai_evaluation_budget_run WHERE project_id=$1 AND kind='application'", [s.binding.projectId]);
assert.equal(budgets.length, 1); assert.equal(budgets[0].limit_nanos, "10000000000");
const { rows: reservations } = await s.sql("SELECT id,status,reserved_nanos::text,charged_nanos::text FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [budgets[0].id]);
const { rows: runs } = await s.sql("SELECT id,agent_code,md5(snapshot::text) AS hash,expires_at,content_purged_at FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [s.binding.projectId]);
const account = JSON.parse(JSON.stringify({ budgets, reservations, runs }));
if (action === "opening") {
  assert.equal(existsSync(path), false, "Never overwrite original baseline");
  const r = await s.http({ actor: "admins.baseSupervisor", name: "b47_open_catalog", path: "/admin/ai/center/configuration" });
  assert.equal(r.status, 200); const configuration = r.envelope.data;
  assert.equal(configuration.runtimeLimits.requestLimit, 1168); assert.equal(configuration.runtimeLimits.effectiveBudgetNanos, "10000000000");
  privateJson(path, { instanceId: owner.instanceId, repository: owner.repository, originals, account, configuration,
    privateCodes: JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), privateHashes: JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), at: new Date().toISOString() }, true);
} else {
  const before = JSON.parse(readFileSync(path, "utf8")); assert.equal(before.instanceId, owner.instanceId);
  for (const [table, hashes] of Object.entries(before.originals)) {
    const remaining = [...originals[table]];
    for (const hash of hashes) { const index = remaining.indexOf(hash); assert.ok(index >= 0, "Original row changed: " + table); remaining.splice(index, 1); }
  }
  for (const row of before.account.reservations) assert.deepEqual(account.reservations.find(r => r.id === row.id), row);
  for (const row of before.account.runs) {
    const after = account.runs.find(r => r.id === row.id); assert.ok(after);
    if (row.hash !== after.hash) assert.ok(row.hash && after.hash === null && after.content_purged_at
      && new Date(after.expires_at) <= new Date(after.content_purged_at), "Only original-owner retention may purge an expired Run");
  }
  assert.equal(account.budgets[0].id, before.account.budgets[0].id); assert.equal(account.budgets[0].run_key, before.account.budgets[0].run_key);
  assert.equal(account.reservations.length - before.account.reservations.length, 0, "No new model calls for sample data and interface translation");
  const added = account.runs.filter(r => !before.account.runs.some(old => old.id === r.id));
  assert.equal(added.length, 0);
  writeFileSync(artifact + "preservation.json", JSON.stringify({ status: "PASS", originalRowsPreserved: true, originalReservationsPreserved: true,
    originalRunSnapshotsPreservedOrExpired: true, originalRequests: before.account.reservations.length, currentRequests: account.reservations.length,
    newModelRequests: 0, requestLimit: 1168, budgetNanos: "10000000000", periodPreserved: true }, null, 2), { mode: 0o600 });
}
console.log(JSON.stringify({ status: "PASS", action, originalTables: tables.length, requests: account.reservations.length, newModelRequests: 0 }));
