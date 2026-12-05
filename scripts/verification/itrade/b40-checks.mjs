import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
const baseline = "03553671db15b7cbbf9194a8f16013129d7b11a5", [mode] = process.argv.slice(2);
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) { const result = spawnSync(command, args, { stdio: "inherit", timeout: 240000 }); assert.equal(result.status, 0); }
if (mode === "api") {
  const files = ["test/ai-itrade-marketing-plan.test.ts", "src/plugins/ai-itrade/b36-error-boundaries.test.ts",
    "src/plugins/ai-itrade/model-execution/fixed-agent-errors.test.ts", "src/plugins/ai-itrade/model-execution/marketing-model.test.ts"];
  files.forEach(path => assert.ok(existsSync("apps/api/" + path)));
  run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...files]);
} else if (mode === "web") {
  const base = "apps/web/app/ai-itrade/_components/", files = ["marketing-plan/contract.test.mjs", "marketing-experience/journey.test.mjs",
    "marketing-experience/plan-tabs.test.mjs", "marketing-plan-generation/contract.test.mjs"].map(path => base + path);
  files.forEach(path => assert.ok(existsSync(path))); run(process.execPath, ["--test", "--test-reporter=dot", ...files]);
} else if (mode === "lint") {
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths.filter(path => /\.(?:tsx?|mjs)$/.test(path))]);
  run("git", ["diff", "--check", baseline]);
} else if (mode === "evidence") {
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B40/" + name + ".json", "utf8"));
  const build = read("build"), recovery = read("verify"), screens = read("screens"), ui = read("ui");
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(build.status, "PASS"); assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(recovery.status, "PASS"); assert.equal(recovery.planStatus, "succeeded"); assert.equal(recovery.savedVersions, 1);
  assert.equal(recovery.newModelRequests, 1); assert.equal(recovery.originalTaskAndSourcesPreserved, true); assert.equal(recovery.originalReservationsPreserved, true);
  assert.equal(recovery.runtimeLimits.requestLimit, 1168); assert.equal(recovery.runtimeLimits.effectiveBudgetNanos, "10000000000");
  assert.equal(screens.status, "PASS"); assert.equal(screens.sourceDigest, build.sourceDigest); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.status, "PASS");
  assert.equal(ui.newModelSubmissions, 0); assert.equal(ui.originalRecoveredPlanVisible, true); assert.equal(screens.screenshots.length, 2);
  for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
} else throw new Error("Unknown B40 check");
console.log(JSON.stringify({ status: "PASS", mode }));
