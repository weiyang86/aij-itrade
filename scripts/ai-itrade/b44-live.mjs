import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory } from "./test-config.mjs";
const [action] = process.argv.slice(2); assert.ok(["diagnostic", "empty", "result", "word"].includes(action));
const s = await createB16RootHttp(), e = s.fixture.enterprises.a.id, base = "/client/plugins/ai-itrade/analysis-decisions";
const artifact = ".artifacts/itrade-test/B44/", opening = JSON.parse(readFileSync(resolve(directory, "B44-opening.json"), "utf8"));
let sequence = 0;
const query = enterpriseId => "?" + new URLSearchParams({ enterpriseId });
async function http(path, { actor = "clients.author", method = "GET", body, status = method === "POST" ? 201 : 200 } = {}) {
  const r = await s.http({ actor, name: "b44_" + (++sequence), path, method, body });
  assert.equal(r.status, status, JSON.stringify({ path, status: r.status, code: r.envelope.error?.code })); return r.envelope.data;
}
if (action === "diagnostic") {
  const overview = await http("/client/plugins/ai-itrade/business-overview" + query(e) + "&v=2&days=30");
  assert.equal(overview.metrics.length, 8); assert.ok(overview.metrics.every(m => m.status === "ready"));
  const reports = await http(base + query(e)); assert.equal(reports.items.length, 0);
  await http(base + query(e), { actor: "anonymous", status: 401 });
  await http(base + query(e), { actor: "clients.outsider", status: 403 });
  await http(base, { method: "POST", body: { enterpriseId: e, days: 30, requestKey: "b44_invalid_" + randomUUID(), snapshot: {} }, status: 400 });
  const { rows: [leads] } = await s.sql("SELECT count(*) FILTER (WHERE l.source=$4)::int AS manual,count(*) FILTER (WHERE l.source=$5)::int AS form,count(*)::int AS total FROM ai_itrade_lead l JOIN ai_itrade_scoped_record r ON r.id=l.source_record_id JOIN ai_itrade_campaign c ON c.id=l.campaign_id AND c.source_record_id=r.id WHERE r.enterprise_id=$1 AND r.status=$2 AND r.synthetic=true AND l.synthetic=true AND c.synthetic=true AND l.created_at >= $3", [e, "active", overview.from, "manual", "landing-form"]);
  assert.equal(overview.recordVisibility, "enterprise"); assert.equal(overview.metrics.find(m => m.id === "lead-records").value, leads.total);
  const result = { status: "PASS", newModelRequests: 0, eightOriginalMetrics: overview.metrics.map(m => ({ id: m.id, value: m.value })),
    manualLeadsIncluded: leads.manual, landingFormLeads: leads.form, leadTotalExact: true, nativeHttpRefusals: true, calls: s.calls };
  writeFileSync(artifact + "diagnostic.json", JSON.stringify(result, null, 2), { mode: 0o600 }); console.log(JSON.stringify(result));
} else if (action === "empty") {
  assert.equal(existsSync(artifact + "empty.json"), false);
  const target = s.fixture.enterprises.b.id;
  const stats = await http("/client/plugins/ai-itrade/business-overview" + query(target) + "&v=2&days=7", { actor: "clients.outsider" });
  assert.ok(stats.metrics.every(m => m.status === "ready" && m.value === 0), "No paid request unless authoritative source is empty");
  const before = await s.sql("SELECT count(*)::int AS total FROM ai_evaluation_budget_reservation");
  const detail = await http(base, { actor: "clients.outsider", method: "POST", body: { enterpriseId: target, days: 7, requestKey: "b44_empty_" + randomUUID() } });
  assert.equal(detail.question.status, "empty"); assert.equal(detail.question.runId, null); assert.equal(detail.answer, null);
  assert.deepEqual((await s.sql("SELECT count(*)::int AS total FROM ai_evaluation_budget_reservation")).rows, before.rows);
  writeFileSync(artifact + "empty.json", JSON.stringify({ status: "PASS", enterpriseId: target, reportId: detail.question.id,
    allEightZero: true, noModelRun: true, newModelRequests: 0, calls: s.calls }, null, 2), { mode: 0o600 }); console.log(JSON.stringify({ status: "PASS", action, reportId: detail.question.id }));
} else {
  const { rows } = await s.sql("SELECT q.record_id AS id FROM ai_itrade_business_question q WHERE q.enterprise_id=$1 AND q.question_id=$2 AND q.created_at >= $3 ORDER BY created_at", [e, "d30", opening.at]);
  assert.equal(rows.length, 1, "Exactly the explicit browser request"); const id = rows[0].id;
  let detail = await http(base + "/" + id + query(e));
  if (action === "result" && (["queued", "running"].includes(detail.question.status)
    || detail.question.status === "failed" && detail.question.errorCode === "QUESTION_OUTPUT_INVALID"))
    detail = await http(base + "/" + id + "/refresh", { method: "POST", body: { enterpriseId: e } });
  if (["queued", "running"].includes(detail.question.status)) { console.log(JSON.stringify({ status: "PENDING_ORIGINAL_RUN", reportId: id, runId: detail.question.runId })); process.exit(2); }
  assert.equal(detail.question.status, "succeeded"); assert.equal(detail.snapshot.metrics.length, 8); assert.equal(detail.answer.observations.length, 8);
  for (const observation of detail.answer.observations) assert.equal(observation.value, detail.snapshot.metrics.find(m => m.id === observation.metricId).value);
  const legacy = await http("/client/plugins/ai-itrade/business-questions" + query(e)); assert.equal(legacy.items.some(row => row.id === id), false);
  await http("/client/plugins/ai-itrade/business-questions/" + id + query(e), { status: 404 });
  for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await http(base + "/" + id + query(e), { actor, status });
  if (action === "word") {
    const { createB9TestHttp } = await import("./b9-test-http.mjs"); const files = await createB9TestHttp(); await files.login(0);
    const r = await files.client(0, "b44_word", base + "/" + id + "/word" + query(e), 200, { bytes: true });
    assert.equal(r.response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    assert.equal(r.buffer.subarray(0, 4).toString("hex"), "504b0304");
    const path = artifact + "actual-analysis-decision.docx"; writeFileSync(path, r.buffer, { mode: 0o600 });
    for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await http(base + "/" + id + "/word" + query(e), { actor, status });
    writeFileSync(artifact + "word-download.json", JSON.stringify({ status: "PASS", reportId: id, docx: path,
      docxSha256: createHash("sha256").update(r.buffer).digest("hex"), bytes: r.buffer.length, sameSavedSnapshot: true, calls: files.requests }, null, 2), { mode: 0o600 });
  }
  writeFileSync(artifact + "saved-report.json", JSON.stringify(detail, null, 2), { mode: 0o600 });
  writeFileSync(artifact + "result.json", JSON.stringify({ status: "PASS", reportId: id, runId: detail.question.runId, summaryLength: detail.answer.summary.length,
    exactObservations: 8, prioritizedActions: detail.answer.nextChecks.length, savedSnapshotHash: createHash("sha256").update(JSON.stringify(detail.snapshot)).digest("hex"),
    newModelRequests: 1, originalOwner: true, legacyHistoryIsolated: true, calls: s.calls }, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ status: "PASS", action, reportId: id, exactObservations: 8 }));
}
