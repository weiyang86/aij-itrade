import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createB9TestHttp } from "./b9-test-http.mjs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { createB34Evidence, createB34Http } from "./b34-http-tools.mjs";
import { syntheticTradePdf } from "./b34-pdf-fixture.mjs";
import { temporaryAuditFault } from "./b11-publication-acceptance/temporary.mjs";
import { withTestDatabase } from "./test-database.mjs";

const action = process.argv[2];
assert.equal(process.argv.length, 3);
assert.ok(["--execute", "--verify-existing"].includes(action));
if (action === "--verify-existing") {
  const path = ".artifacts/itrade-test/B34/http-trade.json";
  const previous = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(previous.status, "PASS");
  const fault = previous.calls.find(call => call.name === "b34_delete_audit_fault");
  assert.equal(fault.status, 503);
  const inspection = await withTestDatabase(async database => {
    await database.query("BEGIN READ ONLY");
    try {
      const functions = await database.query(`SELECT count(*)::int AS count FROM pg_proc procedure
        JOIN pg_namespace namespace ON namespace.oid=procedure.pronamespace
        WHERE namespace.nspname='public' AND procedure.proname LIKE 'b11v_audit_%'
        AND position($1 IN pg_get_functiondef(procedure.oid))>0`, [fault.correlationId]);
      const records = await database.query("SELECT id,status FROM public.ai_itrade_scoped_record WHERE id=ANY($1::text[]) AND synthetic=true", [[previous.imported.recordId, previous.reimportedRecordId]]);
      await database.query("COMMIT");
      return { temporaryFaults: functions.rows[0].count, records: records.rows };
    } catch (error) {
      await database.query("ROLLBACK");
      throw error;
    }
  });
  assert.equal(inspection.temporaryFaults, 0);
  assert.equal(inspection.records.find(record => record.id === previous.imported.recordId).status, "archived");
  assert.equal(inspection.records.find(record => record.id === previous.reimportedRecordId).status, "active");
  previous.cleanupVerification = { at: new Date().toISOString(), status: "PASS", ...inspection };
  writeFileSync(path, JSON.stringify(previous, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ status: "PASS", readOnly: true, cleanupVerified: true, repeatedMutations: 0 }));
  process.exit(0);
}
assert.equal(existsSync(".artifacts/itrade-test/B34/http-trade.json"), false, "Inspect original checkpoint before repeating mutations");
const { output, save } = createB34Evidence("trade");
const request = createB34Http(output.calls);
const files = await createB9TestHttp();
const scoped = await createB16RootHttp();
const enterpriseId = scoped.fixture.enterprises.a.id;
const documents = "/client/plugins/ai-itrade/trade-documents";
const imports = "/client/ai-itrade/trade-pdf-imports";
const cleanup = [];
const removers = [];
const originalText = "合".repeat(60000);
const descriptor = { enterpriseId, documentType: "contract" };
const client = async (name, path, expected, options = {}) => {
  const response = await files.client(0, name, path, expected, options);
  save();
  return response.data;
};
save();
try {
  await files.login(0);
  const upload = async (name, pages) => {
    const body = new FormData();
    body.append("file", new Blob([syntheticTradePdf(pages)], { type: "application/pdf" }), name + ".pdf");
    return client("upload_" + name.replace(/[^A-Za-z0-9_-]/g, ""), "/client/files", 201, { method: "POST", body });
  };
  const file = await upload("B34-60000-合成贸易合同", [originalText]);
  output.fileId = file.id;
  save();
  const preview = await client("long_preview", imports + "/preview", 201, { method: "POST", body: { ...descriptor, fileAssetId: file.id } });
  assert.equal(preview.content, originalText);
  assert.equal(Buffer.byteLength(preview.content), 180000);
  assert.equal(preview.pageCount, 1);
  assert.deepEqual(preview.pages, [{ page: 1, start: 0, end: 60000 }]);
  const create = { ...descriptor, fileAssetId: file.id, expectedChecksum: file.checksum, idempotencyKey: "b34-long-" + file.id };
  const imported = await client("long_import", imports, 201, { method: "POST", body: create });
  output.imported = { id: imported.id, recordId: imported.recordId, sourceRevision: imported.sourceRevision };
  save();
  assert.equal(imported.content, originalText);
  const replay = await client("long_import_replay", imports, 201, { method: "POST", body: create });
  assert.equal(replay.id, imported.id);
  const source = await client("long_source", imports + "/" + imported.id + "/source?enterpriseId=" + enterpriseId, 200);
  assert.equal(source.content, originalText);
  const document = await client("long_document", documents + "/" + imported.recordId + "?enterpriseId=" + enterpriseId, 200);
  assert.equal(document.draft.text, originalText);
  const escapedBody = JSON.stringify({ enterpriseId, expectedRevision: document.revision, draft: document.draft, step: 1 })
    .replace(/[\u0080-\uFFFF]/g, character => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
  assert.ok(Buffer.byteLength(escapedBody) > 360000);
  const cookiePath = files.directory + "/B9-http-sessions.json";
  const cookies = JSON.parse(readFileSync(cookiePath, "utf8")).cookies;
  const cookie = cookies[files.actor(0).id];
  assert.ok(cookie);
  const updated = (await request("escaped_wire_update", documents + "/" + imported.recordId, 200, { method: "PATCH", cookie, body: escapedBody })).data;
  assert.equal(updated.revision, document.revision + 1);
  assert.equal(updated.draft.text, originalText);
  output.checks.push("Actual 60000 Chinese/180000-byte PDF extraction, original immutable source and pages, import/save/read/replay; escaped JSON beyond100kb accepted only on trade prefix");
  const over = await upload("B34-60001-超限合成合同", ["合".repeat(60001)]);
  const overResponse = await files.client(0, "over_limit", imports + "/preview", 400, { method: "POST", body: { ...descriptor, fileAssetId: over.id } });
  assert.ok(overResponse.data === null);
  const multibyte = await upload("B34-跨页合成合同", ["合🚀同".repeat(2000), "同合🚀".repeat(2000)]);
  const multibytePreview = await client("astral_pages", imports + "/preview", 201, { method: "POST", body: { ...descriptor, fileAssetId: multibyte.id } });
  assert.equal(multibytePreview.content, "合🚀同".repeat(2000) + "\n\n" + "同合🚀".repeat(2000));
  assert.deepEqual(multibytePreview.pages.map(range => multibytePreview.content.slice(range.start, range.end)), ["合🚀同".repeat(2000), "同合🚀".repeat(2000)]);
  output.checks.push("Actual 60001-character refusal and surrogate-aware cross-page source offsets without truncation");
  const before = await withTestDatabase(async database => (await database.query(`SELECT r.status,
    (SELECT count(*)::int FROM public.ai_itrade_trade_document_version v WHERE v.record_id=r.id) AS versions,
    (SELECT count(*)::int FROM public.ai_itrade_trade_pdf_import p WHERE p.record_id=r.id) AS mappings,
    f.status AS "fileStatus",f.checksum FROM public.ai_itrade_scoped_record r
    JOIN public.ai_itrade_trade_document d ON d.record_id=r.id JOIN public.file_asset f ON f.id=d.file_asset_id
    WHERE r.id=$1 AND r.synthetic=true`, [imported.recordId])).rows[0]);
  assert.equal(before.status, "active");
  const deletion = { enterpriseId, expectedRevision: updated.revision };
  for (const [actor, expected] of [["anonymous", 401], ["clients.outsider", 403]]) {
    const denied = await scoped.http({ actor, name: "b34_delete_" + actor.replaceAll(".", "_"), method: "DELETE", path: documents + "/" + imported.recordId, body: deletion });
    assert.equal(denied.status, expected);
  }
  await client("stale_delete", documents + "/" + imported.recordId, 409, { method: "DELETE", body: { ...deletion, expectedRevision: document.revision } });
  const faultName = "b34_delete_audit_fault";
  const fault = temporaryAuditFault(withTestDatabase, [files.invocation + "_" + faultName], cleanup, { module: "ai-itrade-business" });
  removers.push(() => fault.remove());
  await fault.install();
  try {
    await client(faultName, documents + "/" + imported.recordId, 503, { method: "DELETE", body: deletion });
  } finally { await fault.remove(); }
  const afterFault = await client("after_audit_fault", documents + "/" + imported.recordId + "?enterpriseId=" + enterpriseId, 200);
  assert.equal(afterFault.revision, updated.revision);
  const deleted = await client("delete", documents + "/" + imported.recordId, 200, { method: "DELETE", body: deletion });
  assert.deepEqual(deleted, { id: imported.recordId, enterpriseId, revision: updated.revision, status: "archived" });
  const after = await withTestDatabase(async database => (await database.query(`SELECT r.status,
    (SELECT count(*)::int FROM public.ai_itrade_trade_document_version v WHERE v.record_id=r.id) AS versions,
    (SELECT count(*)::int FROM public.ai_itrade_trade_pdf_import p WHERE p.record_id=r.id) AS mappings,
    f.status AS "fileStatus",f.checksum FROM public.ai_itrade_scoped_record r
    JOIN public.ai_itrade_trade_document d ON d.record_id=r.id JOIN public.file_asset f ON f.id=d.file_asset_id
    WHERE r.id=$1 AND r.synthetic=true`, [imported.recordId])).rows[0]);
  assert.deepEqual(after, { ...before, status: "archived" });
  await client("archived_document_hidden", documents + "/" + imported.recordId + "?enterpriseId=" + enterpriseId, 403);
  await client("archived_pdf_hidden", imports + "/" + imported.id + "/source?enterpriseId=" + enterpriseId, 404);
  const pdfList = await client("active_pdf_list", imports + "?enterpriseId=" + enterpriseId + "&page=1&pageSize=100", 200);
  assert.equal(pdfList.items.some(item => item.id === imported.id), false);
  const newImport = await client("same_file_new_key", imports, 201, { method: "POST", body: { ...create, idempotencyKey: "b34-reimport-" + file.id } });
  assert.notEqual(newImport.recordId, imported.recordId);
  assert.equal(newImport.content, originalText);
  output.reimportedRecordId = newImport.recordId;
  output.checks.push("Actual archive,401/403/CAS409/audit503 rollback, original file/version/mapping retention, hidden old source, same bytes reimport with new key");
  output.calls.push(...files.requests, ...scoped.calls);
  output.status = "PASS";
  save();
  console.log(JSON.stringify({ status: output.status, checks: output.checks, recordId: newImport.recordId, calls: output.calls.length, newModelRequests: 0 }));
} catch (error) {
  output.calls.push(...files.requests, ...scoped.calls);
  output.status = "FAIL";
  output.error = error.message;
  save();
  throw error;
} finally {
  for (const remove of removers.reverse()) await remove();
  output.cleanup = cleanup;
  assert.ok(cleanup.every(item => item.status === "REMOVED_EXACT"));
  save();
}
