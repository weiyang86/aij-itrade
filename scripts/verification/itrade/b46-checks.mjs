import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const [mode] = process.argv.slice(2), baseline = "da2e7a67133b1f2a0f9de57b352f92388d1959b2";
const git = args => execFileSync("git", args, { encoding: "utf8" });
const run = args => assert.equal(spawnSync(process.execPath, args, { stdio: "inherit", timeout: 60000 }).status, 0);
const inputs = ["analysis-cockpit/cockpit.module.css", "analysis-reports/reports.module.css", "shell/shell.module.css"].map(p => "apps/web/app/ai-itrade/_components/" + p);
if (mode === "source") {
  const require = createRequire(import.meta.url), postcss = require("postcss");
  assert.deepEqual(git(["diff", "--name-only", baseline, "--", "apps/"]).trim().split("\n").sort(),
    [...inputs, "apps/web/app/ai-itrade/_components/shell/shell.test.cjs"].sort());
  for (const p of inputs) postcss.parse(readFileSync(p, "utf8"), { from: p });
  run(["--import", "./scripts/verification/itrade/b45-test-runtime.mjs", "--test", "--test-reporter=spec",
    "apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs",
    "apps/web/app/ai-itrade/_components/analysis-reports/ssr.test.mjs",
    "apps/web/app/ai-itrade/_components/analysis-reports/fixed-titles.test.mjs",
    "apps/web/app/ai-itrade/_components/shell/shell.test.cjs"]);
} else if (mode === "lint") {
  const files = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
    .split("\n").filter(p => p.endsWith(".mjs") && !p.split("/").some(s => s.startsWith("._"))))];
  assert.equal(spawnSync("pnpm", ["exec", "eslint", "--max-warnings=0", ...files], { stdio: "inherit", timeout: 60000 }).status, 0);
  assert.equal(spawnSync("git", ["diff", "--check", baseline], { stdio: "inherit" }).status, 0);
} else if (mode === "evidence") {
  const read = n => JSON.parse(readFileSync(".artifacts/itrade-test/B46/" + n + ".json", "utf8"));
  const build = read("build"), ui = read("ui"), preserved = read("preservation"), hash = b => createHash("sha256").update(b).digest("hex");
  for (const r of [build, ui, preserved]) assert.equal(r.status, "PASS");
  assert.equal(hash(JSON.stringify(inputs.map(p => [p, hash(readFileSync(p))]))), build.sourceDigest);
  assert.equal(ui.sourceDigest, build.sourceDigest); assert.equal(preserved.newModelRequests, 0);
  assert.ok(ui.screenshots.length >= 6); assert.equal(ui.originalReportTextPreserved, true); assert.equal(ui.preferencesRestoredOriginal, true);
  for (const s of ui.screenshots) { assert.equal(s.visualReview, "PASS"); assert.ok(s.scrollWidth <= s.width + 1); assert.equal(s.sha256, hash(readFileSync(s.path))); }
} else assert.fail("Unknown B46 mode");
console.log(JSON.stringify({ status: "PASS", mode }));
