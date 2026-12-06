import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
const [action] = process.argv.slice(2); assert.ok(["opening", "verify"].includes(action));
const s = await createB16RootHttp(), path = ".artifacts/itrade-test/B46/data-opening.json";
const reportId = "51e182db-4534-4843-b11b-decca76131ef";
const { rows: report } = await s.sql("SELECT record_id,md5(to_jsonb(t)::text) AS hash FROM ai_itrade_business_question t WHERE record_id=$1 AND project_id=$2", [reportId, s.binding.projectId]);
assert.equal(report.length, 1);
const { rows: account } = await s.sql("SELECT id,run_key,limit_nanos::text FROM ai_evaluation_budget_run WHERE project_id=$1 AND kind='application'", [s.binding.projectId]);
assert.equal(account.length, 1);
const { rows: reservations } = await s.sql("SELECT id,status,reserved_nanos::text,charged_nanos::text FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [account[0].id]);
const data = { instanceId: s.binding.instanceId, report, account, reservations };
if (action === "opening") { assert.equal(existsSync(path), false); writeFileSync(path, JSON.stringify(data, null, 2), { mode: 0o600 }); }
else {
  assert.deepEqual(data, JSON.parse(readFileSync(path, "utf8")));
  writeFileSync(".artifacts/itrade-test/B46/preservation.json", JSON.stringify({ status: "PASS", reportId,
    originalReportPreserved: true, originalReservationsPreserved: true, originalPeriodAndBudgetPreserved: true,
    requestCount: reservations.length, newModelRequests: 0 }, null, 2), { mode: 0o600 });
}
console.log(JSON.stringify({ status: "PASS", action, requests: reservations.length, newModelRequests: 0 }));
