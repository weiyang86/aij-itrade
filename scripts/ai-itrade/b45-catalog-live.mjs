// Root-only: original guarded local synthetic enterprise and original HTTP import owner.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory } from "./test-config.mjs";

assert.deepEqual(process.argv.slice(2), ["--execute"]);
const s = await createB16RootHttp(), enterpriseId = s.fixture.enterprises.a.id;
const opening = JSON.parse(readFileSync(resolve(directory, "B45-opening.json"), "utf8"));
assert.equal(opening.instanceId, s.binding.instanceId);
const dataset = JSON.parse(readFileSync("fixtures/ai-itrade/industry-samples-v2026-12/samples.json", "utf8"));
assert.equal(dataset.synthetic, true); assert.equal(dataset.documents.length, 9);
const base = "/client/plugins/ai-itrade/industry-catalog", query = "?" + new URLSearchParams({ enterpriseId });
let seq = 0;
async function http(path, { actor = "clients.author", method = "GET", body, status = method === "POST" ? 201 : 200 } = {}) {
  const r = await s.http({ actor, name: "b45_catalog_" + (++seq), path, method, body });
  assert.ok((Array.isArray(status) ? status : [status]).includes(r.status), "Unexpected HTTP " + r.status + " " + path);
  return r.envelope.data;
}
const context = await http("/client/plugins/ai-itrade/enterprise-context" + query);
assert.equal(context.enterprise.id, enterpriseId); assert.equal(context.enterprise.synthetic, true);
const names = (await http(base + "/directory" + query)).industries.map(i => i.name);
assert.deepEqual(names, ["新能源与便携储能", "3C 消费电子", "汽车零配件"]);
const reservations = () => s.sql("SELECT id,status,reserved_nanos::text,charged_nanos::text FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [opening.account.budgets[0].id]);
const before = (await reservations()).rows, imports = [];
for (const sample of dataset.documents) {
  assert.equal(sample.datasetVersion, dataset.datasetVersion);
  const body = { enterpriseId, industry: sample.industry, theme: sample.theme, format: "text", documentCode: sample.documentCode,
    title: sample.title, content: sample.content, idempotencyKey: sample.documentCode };
  const batch = await http(base + "/batches", { method: "POST", body });
  assert.equal(batch.totalRows, 1); assert.equal(batch.invalidRows, 0); assert.equal(batch.rows.length, 1);
  const row = batch.rows[0]; assert.ok(["imported", "duplicate"].includes(row.status));
  const source = await http(base + "/sources/" + row.id + query);
  assert.equal(source.documentCode, sample.documentCode); assert.equal(source.title, sample.title); assert.equal(source.content, sample.content);
  assert.equal(source.revision, row.revision); assert.equal(source.checksum, row.checksum);
  assert.equal(source.checksum, createHash("sha256").update(sample.content).digest("hex"));
  const original = await http("/client/plugins/ai-itrade/enterprise-knowledge/documents/" + row.documentId + "/versions/" + row.revision + query);
  assert.equal(original.content, sample.content); assert.equal(original.title, sample.title);
  imports.push({ documentCode: sample.documentCode, industry: sample.industry, theme: sample.theme, batchId: batch.id, rowId: row.id,
    documentId: row.documentId, revision: row.revision, checksum: row.checksum, body });
}
const first = imports[0];
const replay = await http(base + "/batches", { method: "POST", body: first.body });
assert.equal(replay.id, first.batchId); assert.equal(replay.idempotentReplay, true);
for (const [industry, token] of [["sample-industry-1", "P500 512Wh"], ["sample-industry-2", "H30 30W"], ["sample-industry-3", "F12 600"]]) {
  const result = await http(base + "/query", { method: "POST", body: { enterpriseId, query: token } });
  for (const saved of imports.filter(i => i.industry === industry)) assert.ok(result.items.some(i => i.documentId === saved.documentId && i.revision === saved.revision && i.checksum === saved.checksum));
}
await http(base + "/batches" + query, { actor: "anonymous", status: 401 });
await http(base + "/sources/" + first.rowId + query, { actor: "clients.outsider", status: 403 });
await http(base + "/batches", { method: "POST", body: { ...first.body, memberId: s.fixture.clients.applicant.id }, status: 400 });
await http(base + "/batches", { method: "POST", body: { ...first.body, title: "changed input" }, status: 409 });
assert.deepEqual((await reservations()).rows, before, "Import/query/read must not consume model budget");
s.persist("B45-imported-samples.json", { datasetVersion: dataset.datasetVersion, imports });
writeFileSync(".artifacts/itrade-test/B45/catalog-http.json", JSON.stringify({ status: "PASS", datasetVersion: dataset.datasetVersion, enterpriseId,
  imports: imports.map(item => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "body"))), allNineExactOriginalVersions: true, allNineSearchable: true, sameRequestReplay: true,
  nativeRefusals: [401, 403, 400, 409], newModelRequests: 0, calls: s.calls }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", documents: imports.length, originalVersions: true, searchable: true, newModelRequests: 0 }));
