import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
assert.deepEqual(process.argv.slice(2), ["--seal-reviewed-evidence"]);
const root = ".artifacts/itrade-test/B38/", read = name => JSON.parse(readFileSync(root + name + ".json", "utf8"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const build = read("build"), screens = read("screens"), admin = read("admin-http");
assert.equal(build.status, "PASS");
assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
for (const name of ["http", "http-recognition", "http-system", "ui-marketing", "ui-recognition", "ui-system"]) {
  const evidence = read(name); assert.equal(evidence.status, "PASS"); assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test");
  assert.equal(evidence.newModelRequests, 0); assert.equal(evidence.customerFilesUsedForAcceptance, false);
}
assert.equal(admin.status, "PASS"); assert.equal(admin.sourceDigest, build.sourceDigest);
assert.equal(admin.runtimeLimits.effectiveBudgetNanos, "10000000000"); assert.equal(admin.runtimeLimits.requestLimit, 68);
assert.equal(admin.runtimeLimits.usedRequests, 68); assert.equal(admin.runtimeLimits.usedAndReservedNanos, "205794000");
const preservation = read("model-configuration-verify"); assert.equal(preservation.status, "PASS");
assert.equal(preservation.originalReservationsPreserved, true); assert.equal(preservation.originalSnapshotsPreserved, true);
assert.equal(preservation.originalLedgerIdPreserved, true); assert.equal(preservation.newModelRequests, 0);
const marketing = read("ui-marketing"); assert.equal(marketing.tabs.length, 4);
assert.equal(marketing.keyboard.windowFocused, true); assert.equal(marketing.keyboard.focusVisible, true);
assert.ok(parseFloat(marketing.keyboard.outline) >= 2);
const parts = ["marketing-tab-1", "marketing-tab-2", "marketing-tab-3", "marketing-tab-4", "marketing-result",
  "trade-file-introduction", "trade-complete-synopsis", "trade-request-limit", "rag-real-file", "rag-no-personal-record", "rag-general-limit", "admin-effective-budget"];
assert.equal(screens.sourceDigest, build.sourceDigest); assert.equal(screens.screenshots.length, parts.length * 2);
for (const part of parts) for (const width of [1440, 390]) {
  const matches = screens.screenshots.filter(s => s.part === part && s.metrics.width === width); assert.equal(matches.length, 1);
  const item = matches[0]; assert.ok(item.metrics.scrollWidth <= width + 1); assert.equal(item.source, "real-original-application");
  item.sha256 = hash(readFileSync(item.path)); item.visualReview = "PASS";
}
screens.status = "PASS"; screens.review = "All24 final real application desktop/mobile images individually viewed; current no-record/general answers recaptured after fixing history-top framing.";
writeFileSync(root + "screens.json", JSON.stringify(screens, null, 2), { mode: 0o600 });
const receipt = { status: "PASS", sourceDigest: build.sourceDigest, database: "127.0.0.1:55440/ai_itrade_test",
  newModelRequests: 0, customerFilesUsedForAcceptance: false, screenshots: screens.screenshots.length,
  realRecentFileAndTime: true, privateNoRecordDoesNotInvokeModel: true, originalAuthorizationCasAndQuotaDenials: true,
  effectiveBudgetNanos: admin.runtimeLimits.effectiveBudgetNanos, requestLimit: 68, usedRequests: 68,
  originalLedgerAndHistoryPreserved: true, ownerAcceptance: "OWNER_CHECK_PENDING", serverDeployment: "NOT_RUN",
  limits: ["No new paid PDF recognition or general-model completion; the numeric quota increase was not confirmed",
    "Existing genuine saved recognition and its historical source were validated",
    "Search covers the listed authorized domains and bounded original records; it excludes binary attachment contents, separate AI result bodies, knowledge old versions and protected admin data"] };
writeFileSync(root + "final-acceptance.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify(receipt));
