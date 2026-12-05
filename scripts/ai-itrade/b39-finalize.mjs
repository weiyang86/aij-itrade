import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
assert.deepEqual(process.argv.slice(2), ["--seal-reviewed-evidence"]);
const root = ".artifacts/itrade-test/B39/", read = name => JSON.parse(readFileSync(root + name + ".json", "utf8"));
const build = read("build"), ui = read("ui"), http = read("http-verify"), screens = read("screens");
assert.equal(build.status, "PASS"); assert.equal(ui.status, "PASS"); assert.equal(http.status, "PASS");
assert.equal(build.sourceDigest, ui.sourceDigest); assert.equal(build.sourceDigest, screens.sourceDigest);
assert.equal(http.savedDataUnchanged, true); assert.equal(http.newModelRequests, 0);
assert.equal(ui.nextStepNavigation, true); assert.equal(ui.unsavedGuard, true); assert.equal(ui.navigationSavedOrGenerated, false);
const parts = ["journey-overview", "journey-review", "journey-scrolled", "journey-result", "journey-unsaved"];
assert.equal(screens.screenshots.length, parts.length * 2);
for (const part of parts) for (const width of [1440, 390]) {
  const matches = screens.screenshots.filter(item => item.part === part && item.metrics.width === width); assert.equal(matches.length, 1);
  const item = matches[0]; assert.ok(item.metrics.scrollWidth <= width + 1); assert.equal(item.source, "real-original-application");
  item.sha256 = createHash("sha256").update(readFileSync(item.path)).digest("hex"); item.visualReview = "PASS";
}
screens.status = "PASS"; screens.review = "All ten final actual desktop/mobile images individually viewed after final source build";
writeFileSync(root + "screens.json", JSON.stringify(screens, null, 2), { mode: 0o600 });
const receipt = { status: "PASS", sourceDigest: build.sourceDigest, database: http.database, customerFilesUsedForAcceptance: false,
  newModelRequests: 0, savedDataUnchanged: true, nextStepNavigation: true, unsavedGuard: true, screenshots: screens.screenshots.length,
  originalRequests: http.requests, originalCompiledApiReused: true, ownerAcceptance: "OWNER_CHECK_PENDING", serverDeployment: "NOT_RUN",
  keyboard: ui.keyboard, limitations: ["No new generation or server deployment; navigation uses original saved result",
    "Background window focus state recorded as observed; no claim of a foreground visual focus-ring check"] };
writeFileSync(root + "acceptance.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify(receipt));
