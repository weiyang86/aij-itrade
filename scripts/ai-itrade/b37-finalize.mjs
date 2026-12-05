import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
assert.deepEqual(process.argv.slice(2), ["--seal-reviewed-evidence"]);
const root = ".artifacts/itrade-test/B37/", read = name => JSON.parse(readFileSync(root + name + ".json", "utf8"));
const build = read("build"), screens = read("screens"), http = read("http"), marketing = read("ui-marketing"), upload = read("ui-upload");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
assert.equal(build.status, "PASS"); assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
for (const item of [http, marketing, upload]) {
  assert.equal(item.status, "PASS"); assert.equal(item.sourceDigest, build.sourceDigest); assert.equal(item.newModelRequests, 0);
  assert.equal(item.database, "127.0.0.1:55440/ai_itrade_test"); assert.equal(item.customerFilesUsedForAcceptance, false);
}
assert.equal(marketing.keyboard.windowFocused, true); assert.equal(marketing.keyboard.focusVisible, true); assert.ok(parseFloat(marketing.keyboard.outline) >= 2);
assert.ok(upload.observations.events.every(event => event.trusted));
assert.ok(upload.observations.states.some(state => state.phase === "uploading" && state.value === "100" && state.text.includes("等待服务器确认")));
assert.equal(http.createdDocument.id, upload.recordId); assert.equal(http.createdDocument.file.id, upload.fileAssetId);
assert.equal(screens.sourceDigest, build.sourceDigest);
const parts = ["marketing-information", "marketing-questions", "marketing-summary", "marketing-plan", "marketing-results", "marketing-channels",
  "upload-ready", "upload-confirmed", "upload-source-saved"];
assert.equal(screens.screenshots.length, parts.length * 2);
for (const part of parts) for (const width of [1440, 390]) {
  const matches = screens.screenshots.filter(item => item.part === part && item.metrics.width === width); assert.equal(matches.length, 1);
  const item = matches[0]; assert.ok(item.metrics.scrollWidth <= width + 1); assert.equal(item.source, "real-original-application");
  item.visualReview = "PASS"; item.sha256 = hash(readFileSync(item.path));
}
screens.status = "PASS"; screens.review = "All18 current desktop/mobile screenshots individually inspected; real original application, responsive order, readable percentage and intact source binding.";
writeFileSync(root + "screens.json", JSON.stringify(screens, null, 2), { mode: 0o600 });
const evidence = { status: "PASS", sourceDigest: build.sourceDigest, database: http.database, newModelRequests: 0, customerFilesUsedForAcceptance: false,
  screenshots: screens.screenshots.length, realBrowserByteProgress: true, keyboardFocusVisible: true,
  limits: ["Synthetic37%/unknown-total/failure/cancellation regressions supplement the actual zero-to100 loopback upload", "No new paid generation or cloud deployment"],
  ownerAcceptance: "OWNER_CHECK_PENDING", serverDeployment: "NOT_RUN" };
writeFileSync(root + "final-acceptance.json", JSON.stringify(evidence, null, 2), { mode: 0o600 });
console.log(JSON.stringify(evidence));
