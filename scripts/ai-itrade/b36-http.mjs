import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { createB9TestHttp } from "./b9-test-http.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { b36CjkPdf } from "./b36-pdf-fixture.mjs";

assert.deepEqual(process.argv.slice(2), ["--execute"]);
const root = ".artifacts/itrade-test/B36/", read = file => JSON.parse(readFileSync(file, "utf8"));
const build = read(root + "build.json"), opening = read(root + "model-opening.json"), scoped = await createB16RootHttp();
assert.equal(build.status, "PASS");
const state = existsSync(root + "live-state.json") ? read(root + "live-state.json") : { instanceId: scoped.binding.instanceId, key: randomUUID(), checks: [], marketing: {}, recognition: {} };
assert.equal(state.instanceId, scoped.binding.instanceId);
state.sourceDigest = build.sourceDigest;
const save = () => writeFileSync(root + "live-state.json", JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
let sequence = 0;
const json = async (name, path, status = 200, options = {}) => {
  const response = await scoped.http({ actor: "clients.author", name: "b36_" + (++sequence) + "_" + name, path, ...options });
  assert.equal(response.status, status, name + ": " + response.status + " " + response.envelope.error?.code);
  return response;
};
const enterpriseId = scoped.fixture.enterprises.a.id, query = "?" + new URLSearchParams({ enterpriseId });
const marketingTaskId = "516db87f-ea7f-489a-9073-0ef86cb49e92", generationId = "8d369e6f-2cfc-4cee-8fd6-6e0ff7679fae";
const taskPath = "/client/plugins/ai-itrade/marketing-tasks/" + marketingTaskId;
const generationPath = "/client/plugins/ai-itrade/marketing-generation/" + marketingTaskId + "/requests/" + generationId;
const exportedPath = generationPath + "/versions/1/export" + query;
state.marketing.task = (await json("current_saved_task", taskPath + query)).envelope.data;
state.marketing.generation = (await json("current_saved_result", generationPath + query)).envelope.data;
state.marketing.exported = (await json("authorized_original_export", exportedPath)).envelope.data;
assert.equal(state.marketing.task.revision, 1);
assert.equal(state.marketing.generation.generation.sourceRevision, 1);
assert.ok(state.marketing.exported.version.text.length > 0);
assert.equal(state.marketing.exported.source.revision, state.marketing.generation.generation.sourceRevision);
const require = createRequire(import.meta.url);
require("ts-node").register({ project: resolve("apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json"), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node" } });
const { marketingChannelOutput, marketingOutputFile } = require(resolve("apps/web/app/ai-itrade/_components/marketing-output/render.ts"));
state.marketing.materials = [];
for (const channel of ["wechat", "x", "youtube", "bilibili"]) {
  const snapshot = state.marketing.exported, output = marketingChannelOutput(snapshot.version, snapshot.generation.language, channel);
  assert.equal(output.original, snapshot.version.text);
  if (channel === "x") assert.equal(output.sections.map(section => section.text).join(""), snapshot.version.text);
  else assert.ok(output.text.includes(snapshot.version.text));
  for (const representation of ["text", "poster"]) {
    const file = marketingOutputFile(snapshot, { kind: "channel", channel, representation, action: "download" });
    assert.equal(file.body, output[representation]);
    const path = root + "channel-" + channel + "." + file.extension;
    writeFileSync(path, file.body, { mode: 0o600 });
    state.marketing.materials.push({ channel, representation, path, width: output.width, height: output.height });
  }
}
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await json("export_denied_" + status, exportedPath, status, { actor });
save();
const files = await createB9TestHttp(), recognition = state.recognition;
const pages = ["合成贸易合同买方示例公司卖方示例工厂金额一百元", "此文件仅用于中文字符映射和页码验收不含客户资料"];
const bytes = b36CjkPdf(pages);
writeFileSync(root + "B36-中文映射合成.pdf", bytes, { mode: 0o600 });
if (!recognition.file) {
  const body = new FormData(); body.append("file", new Blob([bytes], { type: "application/pdf" }), "B36-中文映射合成.pdf");
  recognition.file = (await files.client(0, "b36_cjk_upload", "/client/files", 201, { method: "POST", body })).data;
  save();
}
const importBase = "/client/ai-itrade/trade-pdf-imports";
const preview = (await json("cjk_preview", importBase + "/preview", 201, { method: "POST", body: { enterpriseId, documentType: "other", fileAssetId: recognition.file.id } })).envelope.data;
assert.equal(preview.content, pages.join("\n\n"));
assert.deepEqual(preview.pages.map(page => preview.content.slice(page.start, page.end)), pages);
if (!recognition.document) {
  const imported = (await json("cjk_save_source", importBase, 201, { method: "POST", body: { enterpriseId, documentType: "other", fileAssetId: recognition.file.id,
    expectedChecksum: recognition.file.checksum, idempotencyKey: "b36-import-" + state.key } })).envelope.data;
  recognition.document = (await json("cjk_saved_document", "/client/plugins/ai-itrade/trade-documents/" + imported.recordId + query)).envelope.data;
  save();
}
assert.equal(recognition.document.draft.text, pages.join("\n\n"));
const recognitionBase = "/client/plugins/ai-itrade/trade-documents/" + recognition.document.id + "/recognitions";
const denied = await json("quota_exhausted_no_provider", recognitionBase, 429, { method: "POST", body: { enterpriseId, expectedRevision: 1, idempotencyKey: "b36-recognition-" + state.key } });
assert.equal(denied.envelope.error.code, "TRADE_RECOGNITION_LIMIT_REACHED");
const list = (await json("unbound_request_preserved", recognitionBase + query + "&page=1&pageSize=20")).envelope.data;
assert.equal(list.total, 1);
recognition.requestId = list.items[0].id;
assert.equal(list.items[0].runId, null);
assert.equal(list.items[0].status, null);
save();
const retry = await json("same_unbound_request_retry", recognitionBase + "/" + recognition.requestId + "/refresh", 429, { method: "POST", body: { enterpriseId } });
assert.equal(retry.envelope.error.code, "TRADE_RECOGNITION_LIMIT_REACHED");
assert.equal((await json("same_request_no_duplicate", recognitionBase + query + "&page=1&pageSize=20")).envelope.data.total, 1);
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await json("recognition_denied_" + status,
  recognitionBase + "/" + recognition.requestId + "/refresh", status, { actor, method: "POST", body: { enterpriseId } });
const old = read(".artifacts/itrade-test/B35/live-state.json").trade;
const previous = (await json("old_v2_run_read", "/client/plugins/ai-itrade/trade-documents/" + old.document.id + "/recognitions/" + old.recognitionId + query)).envelope.data;
assert.equal(previous.recognition.runId, old.recognition.recognition.runId);
assert.equal(previous.recognition.status, "succeeded");
assert.ok(previous.suggestion.fields.length > 0);
await withTestDatabase(async database => {
  const { rows } = await database.query("SELECT id,status,charged_nanos::text AS \"chargedNanos\" FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [opening.budget.id]);
  assert.deepEqual(rows, opening.reservations);
  const { rows: [budget] } = await database.query("SELECT used_nanos::text AS used,limit_nanos::text AS limit FROM ai_evaluation_budget_run WHERE id=$1", [opening.budget.id]);
  assert.equal(budget.used, opening.budget.usedNanos); assert.equal(budget.limit, "1000000000");
  const original = read(root + "opening-recognition-metadata.json");
  assert.ok(original.unboundRecognitions.length > 0);
  const unchanged = await database.query("SELECT id,record_id,source_revision,created_at FROM ai_itrade_trade_recognition WHERE record_id=$1 AND ai_run_id IS NULL ORDER BY created_at", [original.unboundRecognitions[0].record_id]);
  assert.equal(JSON.stringify(unchanged.rows), JSON.stringify(original.unboundRecognitions));
});
state.checks = ["Authorized immutable original marketing result/export plus anonymous401/cross-enterprise403", "Real uploaded CJK PDF with bundled Adobe CMap exact text/pages",
  "Exhausted quota returns actionable429 without provider attempt; same orphan request retry does not duplicate", "Existing successful v2 source/result remains readable; original user unbound rows/budget/unknown retained"];
state.calls = [...scoped.calls, ...files.requests];
save();
for (const card of ["marketing", "recognition"]) writeFileSync(root + "http-" + card + ".json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsedForAcceptance: false, newModelRequests: 0, checks: state.checks, calls: state.calls, result: state[card] }, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, marketingTaskId, generationId, recognitionRecordId: recognition.document.id, recognitionRequestId: recognition.requestId, newModelRequests: 0 }));
