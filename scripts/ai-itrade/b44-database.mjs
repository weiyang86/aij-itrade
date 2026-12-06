// Original saved-question constraints exercised with transient rows; always ROLLBACK.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { withTestDatabase } from "./test-database.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
const migration = "apps/api/prisma/migrations/20261206040000_ai_itrade_analysis_decisions/migration.sql";
const cases = await withTestDatabase(async db => {
  const { rows: [template] } = await db.query("SELECT * FROM ai_itrade_business_question WHERE record_id=$1", ["51e182db-4534-4843-b11b-decca76131ef"]); assert.ok(template);
  const { rows: [oldRun] } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND workspace_id=$2 AND member_id=$3 AND agent_code=$4 ORDER BY created_at LIMIT 1", [template.project_id, template.workspace_id, template.member_id, "itrade-business-questions-v1"]); assert.ok(oldRun);
  const passed = []; let sequence = 0; await db.query("BEGIN");
  try {
    async function create(questionId, prompt, run = null, trace = null) {
      const id = randomUUID(), key = createHash("sha256").update(id).digest("hex");
      await db.query("INSERT INTO ai_itrade_scoped_record(id,project_id,enterprise_id,source_key,kind,title,source_ref,owner_member_id,synthetic,status,created_at,updated_at) SELECT $1,project_id,enterprise_id,$2,kind,title,$3,owner_member_id,synthetic,status,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM ai_itrade_scoped_record WHERE id=$4", [id, "b44-pg:" + id, "urn:ai-itrade:b44:" + id, template.record_id]);
      await db.query("INSERT INTO ai_itrade_business_question(record_id,project_id,enterprise_id,workspace_id,member_id,question_id,idempotency_key,prompt_version,snapshot,status,ai_run_id,trace_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'queued',$10,$11)",
        [id, template.project_id, template.enterprise_id, template.workspace_id, template.member_id, questionId, key, prompt, JSON.stringify(template.snapshot), run, trace]);
      return id;
    }
    async function rejects(name, operation, code, message) {
      const point = "b44_" + (++sequence); await db.query("SAVEPOINT " + point); let rejected = false;
      try { await operation(); } catch (error) { assert.equal(error.code, code, name); if (message) assert.match(error.message, message); rejected = true; }
      finally { await db.query("ROLLBACK TO SAVEPOINT " + point); }
      assert.ok(rejected, name); passed.push(name);
    }
    const saved = await create("d30", "itrade-analysis-decision/v1"); passed.push("new-kind-and-prompt-accepted");
    await create("q1", "itrade-business-questions/v1"); passed.push("old-kind-and-prompt-preserved");
    await rejects("decision-old-prompt-rejected", () => create("d30", "itrade-business-questions/v1"), "23514");
    await rejects("old-kind-new-prompt-rejected", () => create("q1", "itrade-analysis-decision/v1"), "23514");
    await rejects("unknown-kind-rejected", () => create("d100", "itrade-analysis-decision/v1"), "23514");
    await rejects("decision-old-agent-rejected", () => create("d30", "itrade-analysis-decision/v1", oldRun.id), "P0001", /Invalid original question Run/);
    await rejects("old-kind-decision-agent-rejected", () => create("q1", "itrade-business-questions/v1", template.ai_run_id), "P0001", /Invalid original question Run/);
    await rejects("forged-trace-rejected", () => create("d30", "itrade-analysis-decision/v1", template.ai_run_id, randomUUID()), "P0001", /Invalid original question Trace/);
    await rejects("immutable-snapshot-rejected", () => db.query("UPDATE ai_itrade_business_question SET snapshot='{}'::jsonb WHERE record_id=$1", [saved]), "P0001");
    await rejects("immutable-delete-rejected", () => db.query("DELETE FROM ai_itrade_business_question WHERE record_id=$1", [saved]), "P0001");
    return passed;
  } finally { await db.query("ROLLBACK"); }
});
const result = { status: "PASS", migration, migrationSha256: createHash("sha256").update(readFileSync(migration)).digest("hex"),
  cases, allFixtureRowsRolledBack: true, database: "127.0.0.1:55440/ai_itrade_test", newModelRequests: 0 };
writeFileSync(".artifacts/itrade-test/B44/database.json", JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
