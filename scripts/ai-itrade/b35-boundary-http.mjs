import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { b35Live } from "./b35-live-tools.mjs";
import { createB9TestHttp } from "./b9-test-http.mjs";
import { temporaryAuditFault } from "./b11-publication-acceptance/temporary.mjs";
import { withTestDatabase } from "./test-database.mjs";

assert.deepEqual(process.argv.slice(2), ["--execute"]);
const live = await b35Live();
const { state, enterpriseId, query, json, key } = live;
const files = await createB9TestHttp();
const cleanup = [];
const removers = [];
const checks = [];
const marketing = state.marketing;
const activity = state.activities;
const trade = state.trade;
try {
  const campaignId = marketing.campaign.id;
  const direct = "/client/plugins/ai-itrade/campaign-publications/direct";
  const finalBody = { enterpriseId, campaignId, expectedRevision: activity.finalPublication.campaignRevision, idempotencyKey: key("publish-new-version") };
  const replay = await json("final_direct_replay", direct, 201, { method: "POST", body: finalBody });
  assert.equal(replay.id, activity.finalPublication.id);
  await json("final_direct_no_grant", direct, 403, { actor: "clients.applicant", method: "POST", body: finalBody });
  await json("final_direct_anonymous", direct, 401, { actor: "anonymous", method: "POST", body: finalBody });
  await json("final_direct_stale", direct, 409, { method: "POST", body: { ...finalBody, expectedRevision: 1, idempotencyKey: key("stale-direct-final") } });
  await json("final_direct_no_forged_review", direct, 400, { method: "POST", body: { ...finalBody, reviewId: "forged" } });
  checks.push("Current compiled direct publication exact replay and no-grant403/anonymous401/stale409/forged-review400");
  const handover = "/client/plugins/ai-itrade/marketing-tasks/" + marketing.task.id + "/collaboration/handover";
  const before = await json("handover_before_fault", handover + query);
  const handoverName = "b35_handover_audit_failure";
  const handoverFault = temporaryAuditFault(withTestDatabase, [files.invocation + "_" + handoverName], cleanup);
  removers.push(() => handoverFault.remove());
  await handoverFault.install();
  try {
    await files.client(0, handoverName, handover, 503, { method: "POST", body: { enterpriseId,
      memberId: live.scoped.fixture.clients.applicant.id, expectedRevision: before.revision } });
  } finally { await handoverFault.remove(); }
  const after = await json("handover_after_fault", handover + query);
  assert.equal(after.revision, before.revision);
  assert.deepEqual(after.creator, before.creator);
  assert.deepEqual(after.responsible, before.responsible);
  assert.deepEqual(after.history, before.history);
  await json("handover_invalid_target", handover, 403, { method: "POST", body: { enterpriseId,
    memberId: live.scoped.fixture.clients.outsider.id, expectedRevision: before.revision } });
  checks.push("Real handover AuditLog failure rolls back responsibility/CAS/history; foreign target403");
  const wordPath = "/client/plugins/ai-itrade/trade-documents/" + trade.document.id + "/reports/" + trade.report.id + "/word" + query;
  const wordName = "b35_word_audit_failure";
  const wordFault = temporaryAuditFault(withTestDatabase, [files.invocation + "_" + wordName], cleanup);
  removers.push(() => wordFault.remove());
  await wordFault.install();
  try {
    const denied = await files.client(0, wordName, wordPath, 503, { bytes: true });
    assert.equal(denied.buffer, undefined);
    assert.equal(denied.response.headers.get("content-disposition"), null);
  } finally { await wordFault.remove(); }
  const word = await files.client(0, "b35_word_after_audit_recovery", wordPath, 200, { bytes: true });
  assert.equal(word.buffer.subarray(0, 4).toString("hex"), "504b0304");
  writeFileSync(trade.wordPath, word.buffer, { mode: 0o600 });
  checks.push("Actual Word export returns no attachment bytes before successful original audit commit, then recovers normally");
  await withTestDatabase(async database => {
    for (const [table, sourceId, version, label] of [["ai_itrade_trade_recognition", trade.recognitionId, "itrade-trade-recognition/v1", "recognition"],
      ["ai_itrade_trade_analysis", trade.analysisId, "itrade-trade-analysis/v1", "analysis"]]) {
      const identifier = randomUUID();
      await database.query("BEGIN");
      try {
        await assert.rejects(database.query(`INSERT INTO ${table}
          (id,project_id,enterprise_id,workspace_id,record_id,source_revision,requester_member_id,idempotency_key,prompt_version,ai_run_id,created_at,updated_at)
          SELECT $1,project_id,enterprise_id,workspace_id,record_id,source_revision,requester_member_id,$2,$3,ai_run_id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
          FROM ${table} WHERE id=$4`, [identifier, randomUUID().replaceAll("-", "").repeat(2), version, sourceId]),
        error => error.code === "P0001" && /Invalid original/.test(error.message), label + " exact prompt/Run pairing");
      } finally { await database.query("ROLLBACK"); }
      assert.equal((await database.query("SELECT id FROM " + table + " WHERE id=$1", [identifier])).rowCount, 0);
    }
    for (const fault of cleanup) {
      assert.equal(fault.status, "REMOVED_EXACT");
      const remaining = await database.query("SELECT oid FROM pg_proc WHERE proname=$1", [fault.objectName]);
      assert.equal(remaining.rowCount, 0);
    }
  });
  checks.push("Both v2 Run bindings reject a v1 prompt alias in real PostgreSQL; rollback leaves no synthetic provenance or temporary audit triggers");
  state.calls.push(...files.requests);
  state.boundaries = { status: "PASS", checks, cleanup, sourceDigest: state.sourceDigest };
  live.save();
  writeFileSync(".artifacts/itrade-test/B35/boundaries.json", JSON.stringify({ ...state.boundaries, database: state.database, customerFilesUsed: false,
    newModelRequests: 0 }, null, 2) + "\n", { mode: 0o600 });
  console.log(JSON.stringify({ status: "PASS", checks, cleanup: cleanup.map(fault => fault.status), newModelRequests: 0 }));
} finally { for (const remove of removers.reverse()) await remove(); }
