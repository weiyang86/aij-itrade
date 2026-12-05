import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
const baseline = "0acedbf616e698588abaccb319a775bca60d5312", [mode] = process.argv.slice(2);
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) { const result = spawnSync(command, args, { stdio: "inherit", timeout: 240000 }); assert.equal(result.status, 0); }
function tests(directory, ending) {
  return readdirSync(directory, { withFileTypes: true }).filter(entry => !entry.name.startsWith("._")).flatMap(entry => entry.isDirectory() ? tests(directory + "/" + entry.name, ending)
    : entry.name.endsWith(ending) ? [directory + "/" + entry.name] : []);
}
const web = "apps/web/app/ai-itrade/_components/", api = "src/plugins/ai-itrade/";
if (mode === "trade-api") {
  run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register",
    api + "trade-analysis/trade-analysis.test.ts", api + "trade-reports/trade-reports.test.ts"]);
} else if (mode === "trade-web") {
  const files = [...new Set([web + "trade-workbench/trade-reports.test.mjs", web + "trade-workbench/trade-documents.test.mjs",
    web + "trade-workbench/b35-workflow.test.mjs", ...paths.filter(p => p.startsWith(web + "trade-workbench/") && p.endsWith(".test.mjs"))])];
  files.forEach(path => assert.ok(existsSync(path))); run(process.execPath, ["--test", "--test-reporter=dot", ...files]);
} else if (mode === "knowledge-api") {
  const files = [...tests("apps/api/" + api + "system-knowledge", ".test.ts").map(path => path.slice("apps/api/".length)),
    api + "model-execution/knowledge-chat-input-policy.test.ts"];
  assert.ok(files.length); run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...files]);
} else if (mode === "knowledge-web") {
  const files = [...tests(web + "system-knowledge", ".test.mjs"), ...tests(web + "knowledge-portal", ".test.mjs"),
    "apps/web/app/ai-itrade/_host/portal-display.test.mjs"];
  assert.ok(files.length); run(process.execPath, ["--test", "--test-reporter=dot", ...files]);
} else if (mode === "lint") {
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths.filter(path => /\.(?:tsx?|mjs)$/.test(path))]); run("git", ["diff", "--check", baseline]);
} else if (mode.endsWith("evidence")) {
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B42/" + name + ".json", "utf8"));
  const build = read("build"), screens = read("screens");
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(build.status, "PASS"); assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(screens.status, "PASS"); assert.equal(screens.sourceDigest, build.sourceDigest);
  assert.ok(screens.screenshots.length >= 4);
  for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
  if (["trade-evidence", "integration-evidence"].includes(mode)) {
    const report = read("report-save"), word = read("word-review"), ui = read("trade-ui");
    for (const key of ["reportReady", "reportSourceAndReviewExact", "originalDocumentAndReviewPreserved", "originalReservationsPreserved"]) assert.equal(report[key], true);
    assert.equal(report.newAnalysisRequests, 0); assert.equal(report.newReviewWrites, 0); assert.equal(report.reportCreates, 1);
    assert.equal(word.status, "PASS"); assert.equal(word.reportId, report.reportId); assert.ok(word.pages.length);
    assert.equal(word.docxSha256, hash(readFileSync(word.docx)));
    for (const page of word.pages) { assert.equal(page.visualReview, "PASS"); assert.equal(page.sha256, hash(readFileSync(page.path))); }
    assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.newModelSubmissions, 0);
  }
  if (["knowledge-evidence", "integration-evidence"].includes(mode)) {
    const knowledge = read("knowledge"), model = read("model-verify"), ui = read("knowledge-ui");
    const metadata = read("knowledge-metadata");
    assert.equal(metadata.status, "PASS"); assert.equal(metadata.realKnowledgeOwnerQueried, true);
    assert.equal(metadata.missingFileNaturallyReported, true); assert.equal(metadata.newModelRequests, 0);
    assert.equal(knowledge.status, "PASS"); assert.equal(knowledge.newModelRequests, 2); assert.equal(knowledge.followupGrounded, true);
    assert.equal(knowledge.originalReservationsPreserved, true); assert.equal(knowledge.originalSnapshotsUnchangedOrExpiredByOwner, true);
    assert.equal(model.status, "PASS"); assert.equal(model.newModelRequests, 2); assert.equal(model.requestLimit, 1168); assert.equal(model.budgetNanos, "10000000000");
    assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.duplicatePdfNavigationHidden, true);
  }
} else throw new Error("Unknown B42 check");
console.log(JSON.stringify({ status: "PASS", mode }));
