import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { root, directory, privateJson } from "./test-config.mjs";
const [mode] = process.argv.slice(2); assert.ok(["diagnostic", "save", "verify", "word"].includes(mode));
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const documentId = "8e25f848-c737-4883-95fa-a3727ca9bced", analysisId = "02c427c5-784d-49dd-b62c-b0920a16a9db";
const base = "/client/plugins/ai-itrade/trade-documents/" + documentId, query = "?enterpriseId=" + enterpriseId;
const artifact = ".artifacts/itrade-test/B42/", beforePath = resolve(directory, "B42-report-opening.json");
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let sequence = 0;
async function request(path, { method = "GET", body, actor = "clients.author", status = method === "POST" ? 201 : 200 } = {}) {
  const r = await scoped.http({ actor, name: "b42_report_" + (++sequence), path, method, ...(body ? { body } : {}) });
  assert.equal(r.status, status, JSON.stringify({ status: r.status, code: r.envelope.error?.code })); return r.envelope.data;
}
const document = await request(base + query), versions = await request(base + "/versions" + query);
const detail = await request(base + "/analyses/" + analysisId + query);
assert.equal(document.revision, 1); assert.equal(detail.analysis.sourceRevision, 1); assert.ok(detail.suggestion && detail.review);
const selected = versions.find(v => v.revision === detail.analysis.sourceRevision); assert.ok(selected);
const { rows: reservationRows } = await scoped.sql("SELECT id,status,reserved_nanos::text,charged_nanos::text FROM ai_evaluation_budget_reservation ORDER BY id");
if (mode === "diagnostic") {
  privateJson(beforePath, { instanceId: scoped.binding.instanceId, documentHash: hash(document), reviewHash: hash(detail.review), reservations: reservationRows }, true);
  const evidence = { status: "PASS", documentId, analysisId, sourceRevision: 1, successfulAnalysisAndReviewExist: true,
    sameDraftValues: isDeepStrictEqual(detail.source.draft, selected.draft),
    oldStringComparisonMatches: JSON.stringify(detail.source.draft) === JSON.stringify(selected.draft),
    analysisKeys: Object.keys(detail.source.draft), versionKeys: Object.keys(selected.draft), newModelRequests: 0 };
  assert.equal(evidence.sameDraftValues, true);
  writeFileSync(artifact + "report-diagnostic.json", JSON.stringify(evidence, null, 2), { mode: 0o600 }); console.log(JSON.stringify(evidence));
} else {
  const before = JSON.parse(readFileSync(beforePath, "utf8")); assert.equal(before.instanceId, scoped.binding.instanceId);
  assert.equal(hash(document), before.documentHash); assert.equal(hash(detail.review), before.reviewHash);
  for (const row of before.reservations) assert.deepEqual(reservationRows.find(r => r.id === row.id), row);
  const require = createRequire(resolve(root, "apps/web/package.json"));
  require("ts-node").register({ project: resolve(root, "apps/web/tsconfig.json"), transpileOnly: true,
    compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
  const { TradeReportsSession } = require(resolve(root, "apps/web/app/ai-itrade/_components/trade-workbench/reports-state.ts"));
  let creates = 0, reviewWrites = 0;
  const reports = {
    list: (_e, _d, page, size) => request(base + "/reports" + query + `&page=${page}&pageSize=${size}`),
    read: (_e, _d, id) => request(base + "/reports/" + id + query),
    create: (_id, body) => { creates++; assert.equal(mode, "save"); return request(base + "/reports", { method: "POST", body }); },
  };
  const analyses = {
    list: (_e, _d, page, size) => request(base + "/analyses" + query + `&page=${page}&pageSize=${size}`),
    detail: (_e, _d, id) => request(base + "/analyses/" + id + query),
    review: () => { reviewWrites++; throw new Error("Existing human draft must be reused"); },
  };
  const session = new TradeReportsSession(reports, { versions: () => request(base + "/versions" + query) }, enterpriseId, documentId, undefined, analyses);
  await session.load(); assert.equal(session.snapshot().error, "");
  if (mode === "save") await session.save();
  const state = session.snapshot(); assert.equal(state.error, ""); assert.ok(state.active);
  const report = state.active; assert.equal(report.formatVersion, 3); assert.equal(report.sourceRevision, 1);
  assert.equal(report.snapshot.analysis.id, analysisId); assert.deepEqual(report.snapshot.analysis.review, detail.review);
  assert.deepEqual(report.snapshot.source.draft, detail.source.draft); assert.equal(reviewWrites, 0);
  for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) {
    await request(base + "/reports/" + report.id + query, { actor, status });
  }
  assert.equal(hash(await request(base + query)), before.documentHash);
  assert.equal(hash((await request(base + "/analyses/" + analysisId + query)).review), before.reviewHash);
  if (mode === "word") {
    const { createB9TestHttp } = await import("./b9-test-http.mjs");
    const files = await createB9TestHttp(); await files.login(0);
    const word = await files.client(0, "b42_word", base + "/reports/" + report.id + "/word" + query, 200, { bytes: true });
    assert.equal(word.response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    assert.equal(word.buffer.subarray(0, 4).toString("hex"), "504b0304");
    const path = artifact + "actual-trade-analysis.docx"; writeFileSync(path, word.buffer, { mode: 0o600 });
    for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) {
      await request(base + "/reports/" + report.id + "/word" + query, { actor, status });
    }
    writeFileSync(artifact + "word-download.json", JSON.stringify({ status: "PASS", reportId: report.id, docx: path,
      docxSha256: createHash("sha256").update(word.buffer).digest("hex"), bytes: word.buffer.length,
      originalAuthenticatedExport: true, calls: files.requests }, null, 2), { mode: 0o600 });
  }
  const receipt = { status: "PASS", documentId, analysisId, reportId: report.id, sourceRevision: 1,
    reportSourceAndReviewExact: true, originalDocumentAndReviewPreserved: true, originalReservationsPreserved: true,
    newReviewWrites: reviewWrites, reportCreates: creates, newAnalysisRequests: 0,
    reportReady: true, calls: scoped.calls };
  writeFileSync(artifact + "report-" + mode + ".json", JSON.stringify(receipt, null, 2), { mode: 0o600 }); console.log(JSON.stringify(receipt));
}
