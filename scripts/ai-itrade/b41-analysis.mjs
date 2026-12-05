import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory, privateJson } from "./test-config.mjs";
import { adminApi } from "./b8-model-configuration.mjs";
const [mode] = process.argv.slice(2); assert.ok(["opening", "run", "verify"].includes(mode));
const root = ".artifacts/itrade-test/B41/"; mkdirSync(root, { recursive: true });
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const documentId = "8e25f848-c737-4883-95fa-a3727ca9bced", failedIds = ["3bffa721-7968-4aff-9e51-dc83007958b5", "5f3ef4cb-9703-4712-b102-4c6114d95cc6"];
const base = "/client/plugins/ai-itrade/trade-documents/" + documentId, query = "?enterpriseId=" + enterpriseId;
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let sequence = 0;
async function request(path, { method = "GET", body, actor = "clients.author", status = method === "POST" ? 201 : 200 } = {}) {
  const result = await scoped.http({ actor, name: "b41_" + (++sequence), path, method, ...(body ? { body } : {}) });
  assert.equal(result.status, status, JSON.stringify({ status: result.status, code: result.envelope.error?.code })); return result.envelope.data;
}
async function preserved() {
  const { rows: reservations } = await scoped.sql("SELECT r.id,r.status,r.reserved_nanos::text,r.charged_nanos::text,b.run_key,b.limit_nanos::text FROM ai_evaluation_budget_reservation r JOIN ai_evaluation_budget_run b ON b.id=r.run_id WHERE b.project_id=$1 AND b.kind='application' ORDER BY r.id", [scoped.binding.projectId]);
  const { rows: failures } = await scoped.sql("SELECT a.id,md5(to_jsonb(a)::text) AS analysis_hash,md5(to_jsonb(r)::text) AS run_hash FROM ai_itrade_trade_analysis a JOIN ai_agent_run r ON r.id=a.ai_run_id WHERE a.project_id=$1 AND a.id=ANY($2::text[]) ORDER BY a.id", [scoped.binding.projectId, failedIds]);
  return { reservations, failures };
}
const openingPath = resolve(directory, "B41-opening.json"), statePath = resolve(directory, "B41-request.json");
const document = await request(base + query); assert.equal(document.revision, 1);
const account = await preserved(), admin = await adminApi(), settings = await admin("/admin/ai/center/configuration");
assert.equal(settings.runtimeLimits.requestLimit, 1168); assert.equal(settings.runtimeLimits.effectiveBudgetNanos, "10000000000");
if (mode === "opening") {
  assert.equal(account.failures.length, 2);
  for (const id of failedIds) { const detail = await request(base + "/analyses/" + id + query); assert.equal(detail.analysis.parseErrorCode, "ANALYSIS_OUTPUT_INVALID"); }
  privateJson(openingPath, { instanceId: scoped.binding.instanceId, documentHash: hash(document), account, runtimeLimits: settings.runtimeLimits });
} else {
  const before = JSON.parse(readFileSync(openingPath, "utf8")); assert.equal(before.instanceId, scoped.binding.instanceId); assert.equal(before.documentHash, hash(document));
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { instanceId: scoped.binding.instanceId, key: "b41-" + randomUUID() };
  assert.equal(state.instanceId, scoped.binding.instanceId);
  let detail;
  if (mode === "run" && !state.analysisId) {
    privateJson(statePath, state);
    detail = await request(base + "/analyses", { method: "POST", body: { enterpriseId, expectedRevision: 1, idempotencyKey: state.key } });
    state.analysisId = detail.analysis.id; privateJson(statePath, state);
    console.log(JSON.stringify({ phase: "ANALYSIS_REQUEST_SAVED", analysisId: state.analysisId, status: detail.analysis.status }));
  } else {
    assert.ok(state.analysisId); detail = await request(base + "/analyses/" + state.analysisId + query);
  }
  if (mode === "run") for (let index = 0; index < 15 && !detail.suggestion && !detail.analysis.parseErrorCode && [null, "queued", "running", "succeeded"].includes(detail.analysis.status); index++) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    detail = await request(base + "/analyses/" + state.analysisId + "/refresh", { method: "POST", body: { enterpriseId } });
  }
  assert.equal(detail.analysis.status, "succeeded"); assert.equal(detail.analysis.parseErrorCode, null); assert.ok(detail.suggestion);
  assert.ok(detail.traceId, "Original successful Trace must be bound");
  assert.equal(detail.analysis.reviewRevision, 0); assert.equal(detail.analysis.sourceRevision, 1);
  assert.ok(detail.suggestion.items.some(item => item.kind === "business-background")); assert.ok(detail.suggestion.items.some(item => item.kind === "business-value"));
  for (const item of detail.suggestion.items) assert.equal(detail.source.draft.text.slice(item.start, item.end), item.quote);
  const after = await preserved(); assert.equal(after.reservations.length - before.account.reservations.length, 1);
  for (const old of before.account.reservations) assert.deepEqual(after.reservations.find(row => row.id === old.id), old);
  assert.deepEqual(after.failures, before.account.failures); assert.equal(hash(await request(base + query)), before.documentHash);
  for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await request(base + "/analyses/" + state.analysisId + query, { actor, status });
  const receipt = { status: "PASS", mode, documentId, analysisId: state.analysisId, runId: detail.analysis.runId, sourceRevision: 1,
    newModelRequests: 1, originalFailuresAndRunsPreserved: true, originalReservationsPreserved: true, originalDocumentPreserved: true,
    requestLimit: 1168, budgetNanos: "10000000000", originalRequests: before.account.reservations.length, currentRequests: after.reservations.length,
    items: detail.suggestion.items.map(item => ({ kind: item.kind, exactSourceQuote: true })), traceBound: true, humanReviewCreated: false,
    database: "127.0.0.1:55440/ai_itrade_test", calls: scoped.calls };
  writeFileSync(root + mode + ".json", JSON.stringify(receipt, null, 2), { mode: 0o600 }); console.log(JSON.stringify(receipt));
}
console.log(JSON.stringify({ status: "PASS", mode }));
