// Original PostgreSQL trigger exercised with transient rows, always ROLLBACK.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { withTestDatabase } from "./test-database.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
const migration = "apps/api/prisma/migrations/20261206030000_ai_itrade_plan_content_compatibility/migration.sql";
const passed = await withTestDatabase(async db => {
  const { rows: [p] } = await db.query("SELECT p.*,encode(sha256(convert_to(v.content::text,'UTF8')),'hex') AS digest FROM ai_itrade_marketing_plan p JOIN ai_itrade_marketing_plan_version v ON v.plan_id=p.id AND v.revision=1 WHERE p.id=$1", ["4321784c-89fc-4462-ac6e-8fcfb51b67ce"]);
  assert.ok(p); const { rows: [changed] } = await db.query("SELECT revision FROM ai_itrade_marketing_task_version WHERE record_id=$1 AND draft IS DISTINCT FROM (SELECT draft FROM ai_itrade_marketing_task_version WHERE record_id=$1 AND revision=$2) ORDER BY revision LIMIT 1", [p.record_id, p.source_revision]);
  assert.ok(changed, "Existing historical changed business draft for rejection; never edit user's draft");
  await db.query("BEGIN");
  try {
    let sequence = 0; const cases = [];
    async function bind(revision, digest = p.digest, identitySuffix = "") {
      const id = randomUUID(), identity = createHash("sha256").update(randomUUID()).digest("hex");
      await db.query("INSERT INTO ai_itrade_marketing_generation(id,project_id,enterprise_id,workspace_id,record_id,source_revision,requester_member_id,language,idempotency_key,prompt_version,status,result_revision) VALUES($1,$2,$3,$4,$5,$6,$7,'中文',$8,'itrade-marketing-copy/v1','queued',0)", [id, p.project_id, p.enterprise_id, p.workspace_id, p.record_id, revision, p.requester_member_id, identity]);
      await db.query("INSERT INTO ai_itrade_marketing_generation_plan_binding(generation_id,plan_id,plan_revision,request_identity,request_digest,plan_version_digest,input_mode) VALUES($1,$2,1,$3,$4,$5,'saved-plan-goal-json/v1')", [id, p.id, identitySuffix || identity, "a".repeat(64), digest]);
      return id;
    }
    async function rejects(name, operation) {
      const savepoint = "b43_" + (++sequence); await db.query("SAVEPOINT " + savepoint);
      let rejected = false;
      try { await operation(); } catch (error) { assert.equal(error.code, "P0001"); rejected = true; }
      finally { await db.query("ROLLBACK TO SAVEPOINT " + savepoint); }
      assert.equal(rejected, true, name); cases.push(name);
    }
    await bind(14); cases.push("equal-content-12-to-14-accepted");
    const old = await bind(p.source_revision); cases.push("same-physical-source-still-accepted");
    await rejects("changed-business-draft-rejected", () => bind(changed.revision));
    await rejects("wrong-plan-version-digest-rejected", () => bind(14, "f".repeat(64)));
    await rejects("wrong-request-identity-rejected", () => bind(14, p.digest, "e".repeat(64)));
    await rejects("immutable-binding-update-rejected", () => db.query("UPDATE ai_itrade_marketing_generation_plan_binding SET plan_revision=1 WHERE generation_id=$1", [old]));
    await rejects("immutable-binding-delete-rejected", () => db.query("DELETE FROM ai_itrade_marketing_generation_plan_binding WHERE generation_id=$1", [old]));
    return cases;
  } finally { await db.query("ROLLBACK"); }
});
const receipt = { status: "PASS", migration, migrationSha256: createHash("sha256").update(readFileSync(migration)).digest("hex"),
  database: "127.0.0.1:55440/ai_itrade_test", cases: passed, allFixtureRowsRolledBack: true, newModelRequests: 0 };
writeFileSync(".artifacts/itrade-test/B43/database.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify(receipt));
