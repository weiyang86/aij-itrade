import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
const [mode] = process.argv.slice(2), baseline = "586927b0b7a3da54ac526461aa2fb37fec000679";
function run(command, args, env = process.env) { assert.equal(spawnSync(command, args, { stdio: "inherit", timeout: 240000, env }).status, 0); }
function tests(path) { return readdirSync(path, { withFileTypes: true }).filter(e => !e.name.startsWith("._")).flatMap(e => e.isDirectory() ? tests(path + "/" + e.name) : e.name.endsWith(".test.mjs") ? [path + "/" + e.name] : []); }
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
if (mode === "api") {
  run(process.execPath, ["--test", "--test-reporter=dot", "-r", "ts-node/register",
    "apps/api/test/ai-itrade-marketing-plan.test.ts", "apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts",
    "apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts"], { ...process.env, TS_NODE_PROJECT: "apps/api/tsconfig.test.json" });
} else if (mode === "web") {
  const files = ["marketing-plan", "marketing-plan-generation", "marketing-workbench", "marketing-experience"].flatMap(p => tests("apps/web/app/ai-itrade/_components/" + p));
  run(process.execPath, ["--test", "--test-reporter=dot", ...files]);
} else if (mode === "lint") {
  const git = args => execFileSync("git", args, { encoding: "utf8" });
  const files = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
    .split("\n").filter(p => /\.(?:tsx?|mjs)$/.test(p) && !p.split("/").some(s => s.startsWith("._") || s.startsWith(".next") || s === "dist")))];
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...files]); run("git", ["diff", "--check", baseline]);
} else {
  assert.ok(["http-evidence", "ui-evidence", "integration-evidence"].includes(mode));
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B43/" + name + ".json", "utf8"));
  const build = read("build"); assert.equal(build.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(p => [p, hash(readFileSync(p))]))), build.sourceDigest);
  const http = read("http"); assert.equal(http.status, "PASS"); assert.equal(http.taskRevision, 14); assert.equal(http.planSourceRevision, 12);
  assert.deepEqual(http.compatibility, { currentRevision: 14, contentUnchanged: true });
  const database = read("database"); assert.equal(database.status, "PASS");
  assert.equal(database.allFixtureRowsRolledBack, true); assert.ok(database.cases.length >= 7);
  assert.equal(hash(readFileSync(database.migration)), database.migrationSha256);
  for (const key of ["originalReservationsPreserved", "originalTaskPlanVersionsPreserved", "originalRunSnapshotsPreservedOrExpired"]) assert.equal(http[key], true);
  assert.equal(http.newModelRequests, 0);
  if (mode !== "http-evidence") {
    const ui = read("ui"), screens = read("screens");
    assert.equal(ui.status, "PASS"); assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(ui.taskPatches, 0); assert.equal(ui.nextStepWorked, true);
    assert.equal(screens.status, "PASS"); assert.equal(screens.sourceDigest, build.sourceDigest); assert.ok(screens.screenshots.length >= 4);
    for (const item of screens.screenshots) { assert.equal(item.visualReview, "PASS"); assert.ok(existsSync(item.path)); assert.ok(item.metrics.scrollWidth <= item.metrics.width + 1); }
  }
  if (mode === "integration-evidence") {
    const result = read("result"); assert.equal(result.status, "PASS"); assert.equal(result.sourceRevision, 14); assert.equal(result.planSourceRevision, 12);
    for (const key of ["originalPlanDigestPreserved", "originalReservationsPreserved", "originalTaskPlanVersionsPreserved", "originalRunSnapshotsPreservedOrExpired"]) assert.equal(result[key], true);
    assert.equal(result.newPlanModelRequests, 0); assert.equal(result.newModelRequests, 1); assert.ok(result.textLength > 30);
  }
}
console.log(JSON.stringify({ status: "PASS", mode }));
