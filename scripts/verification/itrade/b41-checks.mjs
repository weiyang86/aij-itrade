import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
const baseline = "f3221e86242f99f96719df7572be9a427546b202", [mode] = process.argv.slice(2);
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) { const result = spawnSync(command, args, { stdio: "inherit", timeout: 240000 }); assert.equal(result.status, 0); }
if (mode === "api") {
  const files = ["src/plugins/ai-itrade/trade-analysis/analysis-quote.test.ts", "src/plugins/ai-itrade/trade-analysis/trade-analysis.test.ts",
    "src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts", "src/plugins/ai-itrade/trade-reports/trade-reports.test.ts"];
  files.forEach(path => assert.ok(existsSync("apps/api/" + path)));
  run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...files]);
} else if (mode === "web") {
  const base = "apps/web/app/ai-itrade/_components/trade-workbench/", files = ["trade-analysis/analysis.test.mjs", "recognition.test.mjs", "b35-workflow.test.mjs", "trade-reports.test.mjs"].map(path => base + path);
  files.forEach(path => assert.ok(existsSync(path))); run(process.execPath, ["--test", "--test-reporter=dot", ...files]);
} else if (mode === "lint") {
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths.filter(path => /\.(?:tsx?|mjs)$/.test(path))]); run("git", ["diff", "--check", baseline]);
} else if (mode === "evidence") {
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B41/" + name + ".json", "utf8"));
  const build = read("build"), result = read("verify"), screens = read("screens"), ui = read("ui"), diagnostic = read("quote-validation");
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(build.status, "PASS"); assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(result.status, "PASS"); assert.equal(result.newModelRequests, 1); assert.equal(result.traceBound, true);
  for (const key of ["originalFailuresAndRunsPreserved", "originalReservationsPreserved", "originalDocumentPreserved"]) assert.equal(result[key], true);
  assert.equal(result.humanReviewCreated, false); assert.equal(result.requestLimit, 1168); assert.equal(result.budgetNanos, "10000000000");
  assert.equal(diagnostic.status, "PASS"); assert.equal(diagnostic.cases.length, 2); diagnostic.cases.forEach(item => assert.equal(item.allQuotesExact, true));
  assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.successVisible, true); assert.equal(ui.oldFailureStopped, true); assert.equal(ui.newModelSubmissions, 0);
  assert.equal(screens.status, "PASS"); assert.equal(screens.sourceDigest, build.sourceDigest); assert.equal(screens.screenshots.length, 4);
  for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
} else throw new Error("Unknown B41 check");
console.log(JSON.stringify({ status: "PASS", mode }));
