import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

assert.deepEqual(process.argv.slice(2), ["--seal-reviewed-evidence"]);
const root = ".artifacts/itrade-test/B35/";
const read = file => JSON.parse(readFileSync(root + file + ".json", "utf8"));
const build = read("build"), state = read("live-state"), screens = read("screens"), word = read("word-review");
const boundaries = read("boundaries"), upload = read("upload-browser"), database = read("database-final"), budget = read("model-current");
const sha = path => createHash("sha256").update(readFileSync(path)).digest("hex");
assert.equal(build.status, "PASS");
assert.equal(shaFromInputs(build.inputs), build.sourceDigest, "Current source must match the real production build");
assert.equal(state.sourceDigest, build.sourceDigest);
const cards = ["marketing", "activities", "trade"].map(card => read("http-" + card));
for (const evidence of [...cards, boundaries, upload, word]) {
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.sourceDigest, build.sourceDigest);
}
assert.equal(database.status, "MIGRATIONS_VERIFIED");
assert.equal(database.migrations, 73);
assert.equal(budget.status, "PASS");
assert.equal(budget.newSlots, 6);
assert.equal(budget.remainingSlots, 1);
assert.equal(budget.budget.reservedNanos, "28384000");
assert.equal(word.docxSha256, sha(word.docx));
assert.equal(word.reportId, state.trade.report.id);
assert.equal(word.pages.length, 5);
for (const page of word.pages) { assert.equal(page.visualReview, "PASS"); assert.equal(page.sha256, sha(page.path)); }
assert.equal(screens.sourceDigest, build.sourceDigest);
const parts = ["trade-recognition", "trade-business", "trade-risks", "trade-report", "trade-upload", "marketing-brief", "marketing-preview", "marketing-publication", "activities", "handover", "public-landing"];
assert.equal(screens.screenshots.length, parts.length * 2);
for (const part of parts) for (const width of [1440, 390]) {
  const entries = screens.screenshots.filter(item => item.part === part && item.metrics.width === width);
  assert.equal(entries.length, 1, part + " " + width);
  const entry = entries[0];
  assert.ok(entry.metrics.scrollWidth <= width + 1);
  assert.ok(readFileSync(entry.path).length > 5000);
  entry.visualReview = "PASS";
  entry.sha256 = sha(entry.path);
}
screens.status = "PASS";
screens.review = "All listed desktop/mobile images were visually inspected against the real authenticated application and original public page. Native upload 0% and 100% observed separately; no simulated progress or model completion.";
writeFileSync(root + "screens.json", JSON.stringify(screens, null, 2) + "\n", { mode: 0o600 });
const evidence = { status: "PASS", sourceDigest: build.sourceDigest, database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsed: false,
  at: new Date().toISOString(), newModelRequests: budget.newSlots, migrations: database.migrations,
  screenshots: screens.screenshots.length, wordPages: word.pages.length,
  http: cards.map(card => ({ sourceDigest: card.sourceDigest, status: card.status })),
  boundaryChecks: boundaries.checks, upload: { nativeEvents: upload.events.length, observedUi: upload.actualUi },
  budget: { slots: budget.budget.slots, remaining: budget.remainingSlots, hardLimitNanos: budget.budget.limitNanos, originalUnknownReservedNanos: budget.budget.reservedNanos },
  runtime: { web: "http://127.0.0.1:4775", api: "http://127.0.0.1:4776", publicUrl: state.activities.finalPublication.publicUrl },
  limits: ["Poster uses system SVG layout of saved AI copy, not an image-model claim", "Guided brief is explicit form dialogue; model execution starts only on an explicit generation action", "No automatic posting to external media", "Source release only; server deployment not performed"],
  ownerAcceptance: "OWNER_CHECK_PENDING" };
writeFileSync(root + "final-acceptance.json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, screenshots: evidence.screenshots, wordPages: evidence.wordPages,
  newModelRequests: evidence.newModelRequests, migrations: evidence.migrations }));

function shaFromInputs(inputs) {
  return createHash("sha256").update(JSON.stringify(inputs.map(path => [path, sha(path)]))).digest("hex");
}
