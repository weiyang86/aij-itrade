import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const [mode] = process.argv.slice(2), baseline = "aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69";
const root = "apps/web/app/ai-itrade/_components/";
const groups = {
  a: ["industry-catalog", "catalog-corrections"],
  b: ["operating-cockpit", "operating-recent", "operating-workspace", "analysis-cockpit", "analysis-reports", "analysis-question-workspace", "analysis-decision", "business-overview", "business-overview-extension", "business-questions", "knowledge-portal", "enterprise-knowledge", "unified-knowledge", "system-knowledge", "knowledge-index", "indexed-knowledge-questions", "knowledge-sharing", "shared-knowledge-questions", "lakehouse-cockpit", "cross-border-communication", "communication-center", "business-search", "business-review-center", "trade-news", "trade-news-feed", "pdf-knowledge", "trade-pdf-evidence", "enterprise-workspace", "personal-files"],
  c: ["marketing-experience", "marketing-plan", "marketing-plan-generation", "marketing-workbench", "marketing-output", "marketing-result-compare", "marketing-collaboration", "campaign-workbench", "campaign-publication", "campaign-review", "leads", "trade-workbench", "trade-pdf-import", "trade-version-compare", "trade-collaboration", "ai-progress"],
};
function run(cmd, args, env = process.env) { assert.equal(spawnSync(cmd, args, { env, stdio: "inherit", timeout: 240000 }).status, 0); }
function tests(path) { return readdirSync(path, { withFileTypes: true }).filter(e => !e.name.startsWith("._")).flatMap(e => e.isDirectory() ? tests(path + "/" + e.name) : e.name.endsWith(".test.mjs") && !/browser/.test(e.name) ? [path + "/" + e.name] : []); }
if (Object.hasOwn(groups, mode)) {
  if (mode === "a") run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", "src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts", "src/plugins/ai-itrade/catalog-corrections/catalog-corrections.test.ts"]);
  const files = groups[mode].flatMap(p => tests(root + p)); assert.ok(files.length > 0);
  const env = { ...process.env };
  if (mode === "b") for (const [key, file] of [["B23_PRODUCER_SAMPLE", "B23-producer-samples.json"], ["B25_PRODUCER_SAMPLES", "B25-producer-samples.json"], ["B26_PRODUCER_SAMPLES", "B26-producer-samples.json"]]) {
    const path = resolve(".artifacts/itrade-test", file); assert.ok(existsSync(path)); env[key] = path;
  }
  const native = mode === "b" ? [root + "analysis-cockpit/charts.test.mjs", root + "lakehouse-cockpit/cockpit.test.mjs"] : [];
  for (const path of native) assert.ok(files.includes(path));
  run(process.execPath, ["--import", "./scripts/verification/itrade/b45-test-runtime.mjs", "--test", "--test-reporter=spec", "--test-concurrency=4", ...files.filter(p => !native.includes(p))], env);
  if (native.length) run(process.execPath, ["--import", "./apps/web/app/ai-itrade/_components/analysis-cockpit/native-loader.mjs", "--test", "--test-reporter=spec", ...native], env);
} else if (mode === "shared") {
  run(process.execPath, ["--import", "./scripts/verification/itrade/b45-test-runtime.mjs", "--test", "--test-reporter=dot", root + "business-locale/locale.test.mjs",
    root + "personal-preferences/preferences.test.mjs", "apps/web/app/ai-itrade/_host/portal-display.test.mjs", "apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs"]);
} else if (mode === "lint") {
  const git = args => execFileSync("git", args, { encoding: "utf8" });
  const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
    .split("\n").filter(p => /\.(?:tsx?|mjs)$/.test(p) && !p.split("/").some(s => s.startsWith("._") || s.startsWith(".next") || s === "dist")))];
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths]); run("git", ["diff", "--check", baseline]);
} else if (mode === "evidence") {
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B45/" + name + ".json", "utf8")), hash = bytes => createHash("sha256").update(bytes).digest("hex");
  const build = read("build"), http = read("catalog-http"), ui = read("ui"), screens = read("screens"), preserved = read("preservation");
  for (const item of [build, http, ui, screens, preserved]) assert.equal(item.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(p => [p, hash(readFileSync(p))]))), build.sourceDigest);
  assert.ok(build.inputs.includes("fixtures/ai-itrade/industry-samples-v2026-12/samples.json"));
  assert.equal(http.imports.length, 9); assert.equal(http.allNineExactOriginalVersions, true); assert.equal(http.allNineSearchable, true); assert.equal(http.newModelRequests, 0);
  assert.equal(ui.sourceDigest, build.sourceDigest); assert.deepEqual(ui.locales, ["zh", "en", "id", "th", "vi"]); assert.equal(ui.newModelRequests, 0);
  assert.equal(screens.sourceDigest, build.sourceDigest); assert.ok(screens.screenshots.length >= 10);
  for (const s of screens.screenshots) { assert.equal(s.visualReview, "PASS"); assert.ok(s.scrollWidth <= s.width + 1); assert.equal(s.sha256, hash(readFileSync(s.path))); }
  for (const key of ["originalRowsPreserved", "originalReservationsPreserved", "originalRunSnapshotsPreservedOrExpired", "periodPreserved"]) assert.equal(preserved[key], true);
  assert.equal(preserved.newModelRequests, 0); assert.equal(preserved.requestLimit, 1168); assert.equal(preserved.budgetNanos, "10000000000");
} else assert.fail("Unknown B45 mode");
console.log(JSON.stringify({ status: "PASS", mode }));
