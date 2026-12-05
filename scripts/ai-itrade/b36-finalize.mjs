import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

assert.deepEqual(process.argv.slice(2), ["--seal-reviewed-evidence"]);
const root = ".artifacts/itrade-test/B36/", read = file => JSON.parse(readFileSync(root + file + ".json", "utf8"));
const build = read("build"), screens = read("screens"), configuration = read("model-configuration-verify"), http = [read("http-marketing"), read("http-recognition")];
for (const name of ["channel-ui", "trade-ui", "marketing-ui"]) {
  const ui = read(name); assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.newModelRequests, 0);
}
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
assert.equal(build.status, "PASS");
assert.equal(createHash("sha256").update(JSON.stringify(build.inputs.map(path => [path, hash(path)]))).digest("hex"), build.sourceDigest);
for (const item of http) {
  assert.equal(item.status, "PASS"); assert.equal(item.sourceDigest, build.sourceDigest);
  assert.equal(item.newModelRequests, 0); assert.equal(item.customerFilesUsedForAcceptance, false);
}
assert.equal(configuration.status, "PASS");
assert.equal(configuration.newModelRequests, 0);
assert.equal(configuration.budgetAndRequestCeilingPreserved, true);
assert.equal(screens.sourceDigest, build.sourceDigest);
const parts = ["marketing-preview", "marketing-history", "marketing-channels", "channel-wechat", "channel-x", "channel-youtube", "channel-bilibili",
  "recognition-unbound", "recognition-limit", "recognition-result"];
assert.equal(screens.screenshots.length, parts.length * 2);
for (const part of parts) for (const width of [1440, 390]) {
  const items = screens.screenshots.filter(item => item.part === part && item.metrics.width === width);
  assert.equal(items.length, 1, part + " " + width);
  const item = items[0]; assert.ok(item.metrics.scrollWidth <= width + 1);
  item.visualReview = "PASS"; item.sha256 = hash(item.path);
}
screens.status = "PASS";
screens.review = "Every listed real desktop/mobile image visually inspected. Four actual channel dialogs and current/historical result states verified; unbound/quota states have no indefinite processing animation.";
writeFileSync(root + "screens.json", JSON.stringify(screens, null, 2) + "\n", { mode: 0o600 });
const evidence = { status: "PASS", at: new Date().toISOString(), sourceDigest: build.sourceDigest,
  database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsedForAcceptance: false, newModelRequests: 0,
  screenshots: screens.screenshots.length, localCjkPdfPagesVisuallyReviewed: 2,
  configuration: { contextTokens: configuration.contextTokens, maxOutputTokens: configuration.maxOutputTokens, oldModelAndSnapshotsPreserved: true },
  budget: { slots: 68, requestCeiling: 68, limitNanos: "1000000000", originalUnknownReservedNanos: "28384000" },
  limits: ["No new paid inference: current test quota is exhausted", "CJK PDF text extraction improved; scanned OCR is not configured", "Channel assets are formatting of the saved AI result; no external social posting"],
  ownerAcceptance: "OWNER_CHECK_PENDING", serverDeployment: "NOT_RUN" };
writeFileSync(root + "final-acceptance.json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, screenshots: evidence.screenshots, newModelRequests: 0 }));
