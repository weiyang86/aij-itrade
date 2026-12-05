import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const baseline = "f7c08d334ee0683e113983e400d72b624015b82e", [action] = process.argv.slice(2);
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", timeout: 240000 }); assert.equal(result.status, 0, command + " " + args.join(" "));
}
if (action === "targets") {
  const base = "apps/web/app/ai-itrade/_components/";
  run(process.execPath, ["--test", "--test-reporter=dot", ...[
    "marketing-experience/journey.test.mjs", "marketing-experience/plan-tabs.test.mjs",
    "marketing-workbench/marketing-workbench.test.mjs", "marketing-workbench/marketing-tasks.test.mjs",
    "marketing-workbench/marketing-generation.test.mjs", "marketing-plan/contract.test.mjs",
    "marketing-plan-generation/contract.test.mjs",
  ].map(path => base + path)]);
} else if (action === "lint") {
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths.filter(path => /\.(?:tsx?|mjs)$/.test(path))]);
  run("git", ["diff", "--check", baseline]);
} else if (action === "evidence") {
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B39/" + name + ".json", "utf8"));
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  const build = read("build"), evidence = read("acceptance"), screens = read("screens");
  assert.equal(build.status, "PASS"); assert.equal(evidence.status, "PASS"); assert.equal(screens.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(evidence.sourceDigest, build.sourceDigest); assert.equal(screens.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test"); assert.equal(evidence.customerFilesUsedForAcceptance, false);
  assert.equal(evidence.newModelRequests, 0); assert.equal(evidence.savedDataUnchanged, true);
  assert.equal(evidence.nextStepNavigation, true); assert.equal(evidence.unsavedGuard, true);
  assert.ok(screens.screenshots.length >= 6);
  for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
} else throw new Error("Unknown B39 check");
console.log(JSON.stringify({ status: "PASS", action }));
