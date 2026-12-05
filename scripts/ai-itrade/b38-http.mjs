import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { createB9TestHttp } from "./b9-test-http.mjs";
import { b36CjkPdf } from "./b36-pdf-fixture.mjs";
import { adminApi } from "./b8-model-configuration.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
const root = ".artifacts/itrade-test/B38/", read = path => JSON.parse(readFileSync(path, "utf8"));
const build = read(root + "build.json"); assert.equal(build.status, "PASS");
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const state = existsSync(root + "live-state.json") ? read(root + "live-state.json") : { instanceId: scoped.binding.instanceId, key: randomUUID() };
assert.equal(state.instanceId, scoped.binding.instanceId);
state.sourceDigest = build.sourceDigest;
const save = () => writeFileSync(root + "live-state.json", JSON.stringify(state, null, 2), { mode: 0o600 });
const query = "?" + new URLSearchParams({ enterpriseId }); let sequence = 0;
async function request(path, status = 200, options = {}) {
  const result = await scoped.http({ actor: "clients.author", name: "b38_" + (++sequence), path, ...options });
  assert.equal(result.status, status, path + ": " + result.status + " " + result.envelope.error?.code);
  return result;
}
const old = read(".artifacts/itrade-test/B36/live-state.json");
state.marketing = { taskId: old.marketing.task.id, generationId: old.marketing.generation.generation.id };
const taskPath = "/client/plugins/ai-itrade/marketing-tasks/" + state.marketing.taskId;
const task = (await request(taskPath + query)).envelope.data; assert.equal(task.revision, 1);
const exported = (await request("/client/plugins/ai-itrade/marketing-generation/" + task.id + "/requests/" + state.marketing.generationId + "/versions/1/export" + query)).envelope.data;
assert.ok(exported.version.text.length);
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await request(taskPath + query, status, { actor });
const b35 = read(".artifacts/itrade-test/B35/live-state.json").trade;
const successful = (await request("/client/plugins/ai-itrade/trade-documents/" + b35.document.id + "/recognitions/" + b35.recognitionId + query)).envelope.data;
assert.equal(successful.recognition.status, "succeeded"); assert.ok(successful.suggestion.summary.length);
state.recognition = { documentId: b35.document.id, requestId: b35.recognitionId, originalRunId: successful.recognition.runId,
  summary: successful.suggestion.summary, sourceRevision: successful.recognition.sourceRevision };
state.unbound = { documentId: old.recognition.document.id, requestId: old.recognition.requestId };
save();
if (!state.file) {
  const files = await createB9TestHttp();
  const bytes = b36CjkPdf(["合成采购协议用于系统知识检索验收", "买方星桥演练公司卖方青竹演练工厂金额人民币一百元"]);
  const body = new FormData(); body.append("file", new Blob([bytes], { type: "application/pdf" }), "B38-系统记录检索验收.pdf");
  state.file = (await files.client(0, "b38_system_synthetic_upload", "/client/files", 201, { method: "POST", body })).data;
  save();
}
if (!state.document) {
  const imported = (await request("/client/ai-itrade/trade-pdf-imports", 201, { method: "POST", body: { enterpriseId, documentType: "other", fileAssetId: state.file.id,
    expectedChecksum: state.file.checksum, idempotencyKey: "b38-import-" + state.key } })).envelope.data;
  state.document = (await request("/client/plugins/ai-itrade/trade-documents/" + imported.recordId + query)).envelope.data;
  save();
}
const systemBase = "/client/plugins/ai-itrade/system-knowledge";
const ask = async (text, name) => (await request(systemBase + "/queries", 201, { method: "POST", body: { enterpriseId, query: text, requestKey: "b38-" + name + "-" + state.key } })).envelope.data;
const recent = await ask("刚才我存储的贸易文档是什么文档", "recent");
assert.equal(recent.systemStatus, "records"); assert.equal(recent.citations[0].id, state.document.id);
assert.equal(recent.citations[0].file.originalName, state.file.originalName); assert.equal(recent.general, undefined);
assert.equal(recent.citations[0].savedAt, state.document.updatedAt);
const filename = await ask("查找B38-系统记录检索验收.pdf", "filename");
assert.ok(filename.citations.some(c => c.id === state.document.id || c.id === state.file.id));
const missing = await ask("我保存的贸易文档B38ZQK7F593C9A", "missing");
assert.equal(missing.systemStatus, "no_records"); assert.equal(missing.citations.length, 0); assert.equal(missing.general, undefined);
assert.ok(missing.answer.includes("没有找到"));
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await request(systemBase + "/queries", status,
  { actor, method: "POST", body: { enterpriseId, query: "刚才我存储的贸易文档是什么文档", requestKey: "b38-denied-" + state.key } });
await request(systemBase + "/runs/not-a-run" + query, 404);
const quotaAuthorized = existsSync(root + "model-authorization.json");
if (!quotaAuthorized) {
  const admin = await adminApi(), actual = (await admin("/admin/ai/center/configuration")).runtimeLimits;
  assert.equal(actual.requestLimit, 68); assert.equal(actual.usedRequests, 68, "Refusal test requires genuinely exhausted slots");
  const response = await request("/client/plugins/ai-itrade/trade-documents/" + state.unbound.documentId + "/recognitions/" + state.unbound.requestId + "/refresh", 429,
    { method: "POST", body: { enterpriseId } });
  assert.equal(response.envelope.error.code, "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED");
  const general = await ask("请解释B38ZQK7F593C9A", "general-quota");
  assert.equal(general.systemStatus, "no_records"); assert.equal(general.general.status, "unavailable");
  assert.equal(general.general.code, "MODEL_REQUEST_LIMIT_REACHED");
  assert.equal(general.general.label, "一般知识，非本系统记录"); state.general = general;
}
state.system = { recent, filename, missing }; state.calls = scoped.calls; save();
const common = { status: "PASS", sourceDigest: build.sourceDigest, database: "127.0.0.1:55440/ai_itrade_test",
  customerFilesUsedForAcceptance: false, newModelRequests: 0, enterpriseId, calls: scoped.calls };
writeFileSync(root + "http.json", JSON.stringify({ ...common, taskId: task.id, generationId: state.marketing.generationId, documentId: state.document.id }, null, 2), { mode: 0o600 });
writeFileSync(root + "http-recognition.json", JSON.stringify({ ...common, result: state.recognition, originalSameRequestQuotaDenial: !quotaAuthorized,
  newSyntheticFileOverview: state.document.id, newlyGeneratedSummary: false }, null, 2), { mode: 0o600 });
writeFileSync(root + "http-system.json", JSON.stringify({ ...common, system: state.system, general: state.general,
  checks: ["Real recent own file with exact name/time", "Real filename lookup", "Natural no-record personal answer without model", "Anonymous401 and foreign enterprise403", "Arbitrary Run404", "Original typed quota boundary"] }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, documentId: state.document.id, newModelRequests: 0 }));
