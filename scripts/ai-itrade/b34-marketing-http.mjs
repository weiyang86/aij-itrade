import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { createB34Evidence } from "./b34-http-tools.mjs";
import { withTestDatabase } from "./test-database.mjs";

assert.deepEqual(process.argv.slice(2), ["--read-existing"]);
const { output, save } = createB34Evidence("marketing");
const scoped = await createB16RootHttp();
const enterpriseId = scoped.fixture.enterprises.a.id;
const restored = JSON.parse(readFileSync(".artifacts/itrade-test/B34/original-copy-recovery.json", "utf8"));
assert.equal(restored.status, "PASS");
const recordId = "516db87f-ea7f-489a-9073-0ef86cb49e92";
const generation = "/client/plugins/ai-itrade/marketing-generation/" + recordId;
const get = async (name, path) => {
  const result = await scoped.http({ actor: "clients.author", name, path });
  assert.equal(result.status, 200);
  return result.envelope.data;
};
save();
try {
  const detail = await get("b34_copy_result", generation + "/requests/" + restored.originalRequest + "?enterpriseId=" + enterpriseId);
  assert.equal(detail.generation.status, "succeeded");
  assert.equal(detail.generation.runId, restored.originalRun);
  assert.equal(detail.generation.resultRevision, 1);
  assert.ok(detail.versions[0].text.length > 0);
  const history = await get("b34_copy_history", generation + "?enterpriseId=" + enterpriseId + "&page=1&pageSize=20");
  assert.ok(history.items.some(item => item.id === restored.originalRequest && item.status === "succeeded"));
  assert.ok(history.items.some(item => item.id === "8c540cdc-11e5-4834-b89c-504f7adf4b15" && item.status === "failed"));
  const campaigns = await get("b34_campaign_directory", "/client/plugins/ai-itrade/campaigns?enterpriseId=" + enterpriseId + "&page=1&pageSize=20");
  const reviews = await get("b34_review_directory", "/client/plugins/ai-itrade/campaign-reviews?enterpriseId=" + enterpriseId + "&page=1&pageSize=20");
  for (const [actor, expected] of [["anonymous", 401], ["clients.outsider", 403]]) {
    const result = await scoped.http({ actor, name: "b34_copy_denied_" + actor.replaceAll(".", "_"), path: generation + "/requests/" + restored.originalRequest + "?enterpriseId=" + enterpriseId });
    assert.equal(result.status, expected);
  }
  const accounting = await withTestDatabase(async database => (await database.query(`SELECT r.status,r.budget_status AS "budgetStatus",j.attempts,
    (SELECT count(*)::int FROM public.ai_execution_trace trace WHERE trace.job_id=j.id) AS traces,
    (SELECT count(*)::int FROM public.ai_evaluation_budget_reservation reservation
      JOIN public.ai_evaluation_budget_run budget ON budget.id=reservation.run_id
      WHERE budget.project_id=r.project_id AND budget.run_key='application:2026-11') AS slots
    FROM public.ai_agent_run r JOIN public.runtime_job j ON j.id=r.job_id WHERE r.id=$1`, [restored.originalRun])).rows[0]);
  assert.equal(accounting.status, "succeeded");
  assert.equal(accounting.budgetStatus, "settled");
  assert.equal(accounting.attempts, 1);
  assert.equal(accounting.traces, 1);
  assert.equal(accounting.slots, 61);
  output.checks.push("Current compiled API reads recovered original successful copy/version and preserves previous failed request");
  output.checks.push("Actual original campaign/review directories plus anonymous401/cross-enterprise403; backend review/publication unchanged with existing original acceptance evidence");
  output.directory = { campaigns: campaigns.total, reviews: reviews.total };
  output.accounting = accounting;
  output.calls = scoped.calls;
  output.status = "PASS";
  save();
  console.log(JSON.stringify({ status: output.status, checks: output.checks, accounting, newModelRequests: 0 }));
} catch (error) {
  output.status = "FAIL";
  output.calls = scoped.calls;
  output.error = error.message;
  save();
  throw error;
}
