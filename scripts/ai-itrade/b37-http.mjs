import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { b36CjkPdf } from "./b36-pdf-fixture.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
const root = ".artifacts/itrade-test/B37/", read = path => JSON.parse(readFileSync(path, "utf8"));
const build = read(root + "build.json"), old = read(".artifacts/itrade-test/B36/live-state.json"), budget = read(".artifacts/itrade-test/B36/model-opening.json");
assert.equal(build.status, "PASS");
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const query = "?" + new URLSearchParams({ enterpriseId }), taskId = old.marketing.task.id, generationId = old.marketing.generation.generation.id;
let sequence = 0;
async function request(path, status = 200, actor = "clients.author") {
  const response = await scoped.http({ name: "b37_" + (++sequence), path, actor });
  assert.equal(response.status, status, path); return response.envelope.data;
}
const taskPath = "/client/plugins/ai-itrade/marketing-tasks/" + taskId;
const task = await request(taskPath + query);
const saved = await request("/client/plugins/ai-itrade/marketing-generation/" + taskId + "/requests/" + generationId + "/versions/1/export" + query);
assert.ok(saved.version.text.length > 0);
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await request(taskPath + query, status, actor);
const tradePath = "/client/plugins/ai-itrade/trade-documents/" + old.recognition.document.id;
const trade = await request(tradePath + query);
assert.ok(trade.draft.text.length > 0);
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await request(tradePath + query, status, actor);
let createdDocument;
if (existsSync(root + "ui-upload.json")) {
  const ui = read(root + "ui-upload.json"); assert.equal(ui.sourceDigest, build.sourceDigest);
  createdDocument = await request("/client/plugins/ai-itrade/trade-documents/" + ui.recordId + query);
  assert.equal(createdDocument.file.id, ui.fileAssetId);
  assert.equal(createdDocument.draft.text, "合成贸易资料用于上传进度验收\n\n此资料不含客户信息不触发模型调用");
}
await withTestDatabase(async database => {
  const { rows } = await database.query("SELECT id,status,charged_nanos::text AS \"chargedNanos\" FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [budget.budget.id]);
  assert.deepEqual(rows, budget.reservations);
  const { rows: [current] } = await database.query("SELECT used_nanos::text AS used,limit_nanos::text AS limit FROM ai_evaluation_budget_run WHERE id=$1", [budget.budget.id]);
  assert.equal(current.used, budget.budget.usedNanos); assert.equal(current.limit, "1000000000");
});
const filePath = root + "B37-合成资料上传进度.pdf";
writeFileSync(filePath, b36CjkPdf(["合成贸易资料用于上传进度验收", "此资料不含客户信息不触发模型调用"]), { mode: 0o600 });
const receipt = { status: "PASS", sourceDigest: build.sourceDigest, database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsedForAcceptance: false,
  newModelRequests: 0, enterpriseId, taskId, generationId, taskRevision: task.revision, filePath, createdDocument,
  checks: ["Original current saved task/export readable", "Marketing/trade anonymous401 and cross-enterprise403", "All original 68 reservations and charges unchanged"], calls: scoped.calls };
writeFileSync(root + "http.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, newModelRequests: 0, createdDocumentId: createdDocument?.id }));
