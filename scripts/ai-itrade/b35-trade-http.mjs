import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { b35Live } from "./b35-live-tools.mjs";
import { createB9TestHttp } from "./b9-test-http.mjs";
import { syntheticTradeTextPdf } from "./b35-pdf-fixture.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["--execute", "--new-report-with-source-name"].includes(action));
const live = await b35Live();
const { state, enterpriseId, query, json, key, save } = live;
const files = await createB9TestHttp();
const base = "/client/plugins/ai-itrade/trade-documents";
const trade = state.trade;
const lines = ["SYNTHETIC ACCEPTANCE SAMPLE - NO CUSTOMER INFORMATION",
  "Example Buyer plans to purchase 100 industrial machines from Example Seller.",
  "The stated transaction amount is USD 12000.", "The machines will be displayed as samples by a distributor.",
  "The parties plan sea freight. The delivery date remains to be confirmed.",
  "Payment milestones, departure port and destination port are not confirmed.",
  "Product specifications and certificate of origin are not provided."];
const source = lines.join("\n");
try {
  if (!trade.file) {
    const body = new FormData();
    body.append("file", new Blob([syntheticTradeTextPdf(lines)], { type: "application/pdf" }), "B35-合成贸易说明.pdf");
    trade.file = (await files.client(0, "b35_trade_upload", "/client/files", 201, { method: "POST", body })).data;
    save();
  }
  if (!trade.document) {
    const imported = await json("trade_pdf_import", "/client/ai-itrade/trade-pdf-imports", 201, { method: "POST", body: {
      enterpriseId, documentType: "other", fileAssetId: trade.file.id, expectedChecksum: trade.file.checksum, idempotencyKey: key("trade-import") } });
    assert.equal(imported.content, source);
    trade.document = await json("trade_document", base + "/" + imported.recordId + query);
    save();
  }
  const path = base + "/" + trade.document.id;
  if (!trade.recognitionId) {
    const existing = await json("recognition_resume_list", path + "/recognitions" + query + "&page=1&pageSize=20");
    const candidates = existing.items.filter(item => item.requestedByCurrentMember && item.sourceRevision === trade.document.revision);
    assert.ok(candidates.length <= 1, "Inspect multiple original requests rather than choosing an uncertain request");
    if (candidates.length) { trade.recognitionId = candidates[0].id; save(); }
  }
  if (!trade.recognitionId) {
    await live.paidAdmission();
    const recognition = await json("recognition_submit", path + "/recognitions", 201, { method: "POST", body: {
      enterpriseId, expectedRevision: trade.document.revision, idempotencyKey: key("recognition") } });
    trade.recognitionId = recognition.recognition.id;
    save();
  }
  trade.recognition = await live.settle("recognition", attempt => json("recognition_refresh_" + attempt, path + "/recognitions/" + trade.recognitionId + "/refresh", 201,
    { method: "POST", body: { enterpriseId } }), result => result.recognition.status);
  assert.equal(trade.recognition.recognition.promptVersion, "itrade-trade-recognition/v2");
  assert.equal(trade.recognition.recognition.parseErrorCode, null);
  assert.equal(trade.recognition.suggestion.documentType, "other");
  assert.ok(trade.recognition.suggestion.summary.length > 0 && trade.recognition.suggestion.fields.length > 0);
  save();
  if (!trade.recognition.recognition.reviewedRevision) {
    const suggestion = trade.recognition.suggestion;
    trade.recognition = await json("recognition_save", path + "/recognitions/" + trade.recognitionId + "/review", 201,
      { method: "POST", body: { enterpriseId, expectedRevision: trade.document.revision,
        review: { documentType: suggestion.documentType, summary: suggestion.summary,
          fields: suggestion.fields.map(({ id, label, value }) => ({ id, label, value })) } } });
    trade.document = await json("recognized_document", path + query);
    save();
  }
  if (!trade.analysisId) {
    await live.paidAdmission();
    const analysis = await json("analysis_submit", path + "/analyses", 201, { method: "POST", body: {
      enterpriseId, expectedRevision: trade.document.revision, idempotencyKey: key("analysis") } });
    trade.analysisId = analysis.analysis.id;
    save();
  }
  trade.analysis = await live.settle("business-and-risk-analysis", attempt => json("analysis_refresh_" + attempt, path + "/analyses/" + trade.analysisId + "/refresh", 201,
    { method: "POST", body: { enterpriseId } }), result => result.analysis.status);
  assert.equal(trade.analysis.analysis.promptVersion, "itrade-trade-analysis/v2");
  assert.equal(trade.analysis.analysis.parseErrorCode, null);
  assert.ok(trade.analysis.suggestion.items.some(item => item.kind === "business-background"));
  assert.ok(trade.analysis.suggestion.items.some(item => item.kind === "business-value"));
  assert.ok(trade.analysis.suggestion.items.some(item => ["data-gap", "logistics-check", "observation"].includes(item.kind)));
  for (const item of trade.analysis.suggestion.items) assert.equal(source.slice(item.start, item.end), item.quote);
  save();
  if (!trade.analysis.analysis.reviewRevision) {
    const suggestion = trade.analysis.suggestion;
    trade.analysis = await json("analysis_save", path + "/analyses/" + trade.analysisId + "/review", 201, { method: "POST", body: {
      enterpriseId, expectedReviewRevision: 0, review: { summary: suggestion.summary,
        items: suggestion.items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })) } } });
    save();
  }
  if (action === "--new-report-with-source-name" && !trade.reportMetadataUpgrade) {
    const suggestion = trade.analysis.suggestion;
    trade.analysis = await json("analysis_save_report_metadata_version", path + "/analyses/" + trade.analysisId + "/review", 201, { method: "POST", body: {
      enterpriseId, expectedReviewRevision: trade.analysis.analysis.reviewRevision, review: { summary: suggestion.summary,
        items: suggestion.items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })) } } });
    trade.legacyReport = trade.report;
    trade.report = null;
    trade.reportMetadataUpgrade = true;
    save();
  }
  if (!trade.report) {
    trade.report = await json("report_create", path + "/reports", 201, { method: "POST", body: { enterpriseId,
      sourceRevision: trade.document.revision, analysisId: trade.analysisId, analysisRevision: trade.analysis.analysis.reviewRevision } });
    save();
  }
  if (trade.reportMetadataUpgrade) assert.equal(trade.report.snapshot.source.filename, "B35-合成贸易说明.pdf");
  const word = await files.client(0, "b35_word", path + "/reports/" + trade.report.id + "/word" + query, 200, { bytes: true });
  assert.equal(word.response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(word.buffer.subarray(0, 4).toString("hex"), "504b0304");
  trade.wordPath = ".artifacts/itrade-test/B35/actual-trade-analysis.docx";
  writeFileSync(trade.wordPath, word.buffer, { mode: 0o600 });
  const snapshot = await json("report_read", path + "/reports/" + trade.report.id + query);
  assert.equal(snapshot.snapshot.analysis.id, trade.analysisId);
  assert.equal(snapshot.snapshot.source.sourceRevision, trade.document.revision);
  for (const [actor, expected] of [["anonymous", 401], ["clients.outsider", 403]]) {
    await json("trade_denied_" + expected, path + query, expected, { actor });
    await json("word_denied_" + expected, path + "/reports/" + trade.report.id + "/word" + query, expected, { actor });
  }
  await json("analysis_missing_source", path + "/analyses", 404, { method: "POST", body: {
    enterpriseId, expectedRevision: 2147483646, idempotencyKey: key("analysis-missing") } });
  const history = await json("analysis_original_history", path + "/analyses" + query + "&page=1&pageSize=20");
  const historical = history.items.filter(item => item.requestedByCurrentMember && item.sourceRevision === 1);
  assert.ok(historical.length <= 1);
  if (historical.length) {
    trade.historicalAnalysis = await live.settle("preserved-historical-source-analysis", attempt => json("historical_refresh_" + attempt,
      path + "/analyses/" + historical[0].id + "/refresh", 201, { method: "POST", body: { enterpriseId } }), result => result.analysis.status);
    save();
  }
  state.checks.push({ card: "trade", name: "Real other-type PDF upload/import, v2 recognition, reviewed fields, same-source business/risk and canonical report/Word" },
    { card: "trade", name: "Exact source quotes, original successful Run versions, anonymous401/cross-enterprise403 and missing-source404; legitimate saved historical analysis retained" });
  if (state.tradeFailure) state.tradeFailure.resolvedAt = new Date().toISOString();
  state.calls.push(...files.requests);
  save();
  const evidence = await live.finish("trade");
  console.log(JSON.stringify({ status: evidence.status, sourceDigest: evidence.sourceDigest, newModelRequests: evidence.newModelRequests,
    recordId: trade.document.id, recognitionId: trade.recognitionId, analysisId: trade.analysisId, reportId: trade.report.id, wordPath: trade.wordPath }));
} catch (error) {
  state.tradeFailure = { at: new Date().toISOString(), message: error.message };
  state.calls.push(...files.requests);
  save();
  throw error;
}
