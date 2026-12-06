import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const [mode] = process.argv.slice(2), baseline = "afcacf9f28d9f83be8bf5c658f85e2d22cc624df";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
function run(cmd, args, env = process.env) { assert.equal(spawnSync(cmd, args, { env, stdio: "inherit", timeout: 240000 }).status, 0); }
function tests(path, suffix) { return readdirSync(path, { withFileTypes: true }).filter(e => !e.name.startsWith("._")).flatMap(e => e.isDirectory() ? tests(path + "/" + e.name, suffix) : e.name.endsWith(suffix) ? [path + "/" + e.name] : []); }
if (mode === "api") {
  const root = "apps/api/src/plugins/ai-itrade/";
  const files = ["analysis-decisions", "business-questions", "business-overview-extension", "business-overview", "question-runtime"].flatMap(p => tests(root + p, ".test.ts"));
  files.push(root + "model-execution/analysis-decision-model.test.ts", root + "model-execution/business-question-model.test.ts");
  run(process.execPath, ["--test", "--test-reporter=dot", "-r", "ts-node/register", ...files], { ...process.env, TS_NODE_PROJECT: "apps/api/tsconfig.test.json" });
} else if (mode === "web") {
  const root = "apps/web/app/ai-itrade/";
  run(process.execPath, ["--test", "--test-reporter=dot", ...tests(root + "_components/analysis-reports", ".test.mjs"),
    root + "_components/analysis-cockpit/ssr.test.mjs", root + "_components/analysis-question-workspace/ssr.test.mjs",
    root + "_components/business-overview-extension/business-overview-v2.test.mjs", root + "_components/operating-cockpit/workspace.test.mjs",
    root + "_host/analysis-decisions-api.test.mjs"]);
} else if (mode === "lint") {
  const git = args => execFileSync("git", args, { encoding: "utf8" });
  const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
    .split("\n").filter(p => /\.(?:tsx?|mjs)$/.test(p) && !p.split("/").some(s => s.startsWith("._") || s.startsWith(".next") || s === "dist")))];
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths]); run("git", ["diff", "--check", baseline]);
} else {
  assert.ok(["api-evidence", "ui-evidence", "integration-evidence"].includes(mode));
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B44/" + name + ".json", "utf8"));
  const build = read("build"); assert.equal(build.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(p => [p, hash(readFileSync(p))]))), build.sourceDigest);
  const result = read("result"), empty = read("empty"), diagnostic = read("diagnostic"), database = read("database");
  for (const r of [result, empty, diagnostic, database]) assert.equal(r.status, "PASS");
  assert.equal(result.exactObservations, 8); assert.equal(result.newModelRequests, 1); assert.equal(result.legacyHistoryIsolated, true);
  assert.equal(empty.noModelRun, true); assert.equal(empty.newModelRequests, 0); assert.equal(diagnostic.leadTotalExact, true);
  assert.equal(database.allFixtureRowsRolledBack, true); assert.ok(database.cases.length >= 7); assert.equal(hash(readFileSync(database.migration)), database.migrationSha256);
  const word = read("word-review"), download = read("word-download");
  assert.equal(word.status, "PASS"); assert.equal(word.reportId, result.reportId); assert.ok(word.pages.length >= 2);
  assert.equal(download.reportId, result.reportId); assert.equal(word.docxSha256, hash(readFileSync(download.docx)));
  for (const page of word.pages) { assert.equal(page.visualReview, "PASS"); assert.equal(page.sha256, hash(readFileSync(page.path))); }
  if (mode !== "api-evidence") {
    const ui = read("ui"), screens = read("screens"); assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest);
    assert.equal(ui.newReportSubmissions, 1); assert.equal(ui.wordDownloadObserved, true); assert.equal(ui.reportId, result.reportId);
    assert.equal(screens.status, "PASS"); assert.equal(screens.sourceDigest, build.sourceDigest); assert.ok(screens.screenshots.length >= 4);
    for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
  }
  if (mode === "integration-evidence") {
    const preserve = read("preservation"), config = read("model-configuration"); assert.equal(preserve.status, "PASS"); assert.equal(config.status, "PASS");
    for (const key of ["originalRowsPreserved", "originalReservationsPreserved", "originalRunSnapshotsPreservedOrExpired", "periodPreserved"]) assert.equal(preserve[key], true);
    assert.equal(preserve.newModelRequests, 1); assert.equal(preserve.requestLimit, 1168); assert.equal(preserve.budgetNanos, "10000000000");
    assert.equal(config.originalCatalogPreserved, true); assert.equal(config.originalPinsPreserved, true);
  }
}
console.log(JSON.stringify({ status: "PASS", mode }));
