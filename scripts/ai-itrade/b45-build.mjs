import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { root, loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { assertPortAvailable } from "../port-availability.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
await withTestDatabase(async () => {});
await assertPortAvailable(4775);
await assertPortAvailable(4776);
const baseline = "aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69";
const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const hash = value => createHash("sha256").update(value).digest("hex");
const inputs = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => (path.startsWith("apps/") || path.startsWith("packages/") || path.startsWith("fixtures/ai-itrade/industry-samples-v2026-12/")) && /\.(?:tsx?|mjs|css|json)$/.test(path)
    && !/\.test\.|\.browser-fixture\./.test(path)
    && !path.split("/").some(segment => segment.startsWith("._") || segment.startsWith(".next") || segment === "dist")))].sort();
const digest = () => hash(JSON.stringify(inputs.map(path => [path, hash(readFileSync(path))])));
const sourceDigest = digest();
const originals = ["apps/web/tsconfig.json", "apps/web/next-env.d.ts"].map(path => [path, readFileSync(path)]);
const webDistDir = ".next-b45-acceptance";
const environment = { ...process.env, ...loadTestState().values, AIJ_NEXT_DIST_DIR: webDistDir };
const startedAt = new Date().toISOString();
const api = spawnSync(process.execPath, ["scripts/run-app.mjs", "api", "build"], { cwd: root, env: environment, stdio: "inherit", timeout: 180000 });
assert.equal(api.status, 0, "Original API build");
let web;
try {
  web = spawnSync(process.execPath, ["scripts/run-app.mjs", "web", "build"], { cwd: root, env: environment, stdio: "inherit", timeout: 600000 });
} finally {
  for (const [path, bytes] of originals) writeFileSync(path, bytes);
}
assert.equal(digest(), sourceDigest, "Build inputs changed during compilation");
const receipt = { status: web.status === 0 ? "PASS" : "FAIL", startedAt, finishedAt: new Date().toISOString(),
  exitCode: web.status, sourceDigest, inputs, compiledOriginalApi: true, webDistDir,
  database: "127.0.0.1:55440/ai_itrade_test", newModelRequests: 0, serverDeployment: "NOT_RUN" };
writeFileSync(".artifacts/itrade-test/B45/build.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify(receipt));
if (web.status !== 0) process.exitCode = 1;
