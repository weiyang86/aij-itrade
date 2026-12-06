import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { root, loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { assertPortAvailable } from "../port-availability.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
await withTestDatabase(async () => {});
await assertPortAvailable(4775); await assertPortAvailable(4776);
const inputs = ["analysis-cockpit/cockpit.module.css", "analysis-reports/reports.module.css", "shell/shell.module.css"]
  .map(p => "apps/web/app/ai-itrade/_components/" + p);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sourceDigest = hash(JSON.stringify(inputs.map(p => [p, hash(readFileSync(p))])));
assert.equal(execFileSync("git", ["diff", "da2e7a67133b1f2a0f9de57b352f92388d1959b2", "--", "apps/api"], { encoding: "utf8" }), "");
const apiHash = hash(readFileSync("apps/api/dist/main.js"));
const original = ["apps/web/tsconfig.json", "apps/web/next-env.d.ts"].map(p => [p, readFileSync(p)]);
const webDistDir = ".next-b46-acceptance", startedAt = new Date().toISOString();
let result;
try {
  result = spawnSync(process.execPath, ["scripts/run-app.mjs", "web", "build"], {
    cwd: root, env: { ...process.env, ...loadTestState().values, AIJ_NEXT_DIST_DIR: webDistDir }, stdio: "inherit", timeout: 600000 });
} finally { for (const [p, bytes] of original) writeFileSync(p, bytes); }
assert.equal(hash(readFileSync("apps/api/dist/main.js")), apiHash);
assert.equal(hash(JSON.stringify(inputs.map(p => [p, hash(readFileSync(p))]))), sourceDigest);
const receipt = { status: result.status === 0 ? "PASS" : "FAIL", exitCode: result.status, inputs, sourceDigest,
  startedAt, finishedAt: new Date().toISOString(), webDistDir, unchangedOriginalApiArtifact: apiHash,
  newModelRequests: 0, serverDeployment: "NOT_RUN" };
mkdirSync(".artifacts/itrade-test/B46", { recursive: true });
writeFileSync(".artifacts/itrade-test/B46/build.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify(receipt)); if (result.status !== 0) process.exitCode = 1;
