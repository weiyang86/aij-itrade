import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { root, loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
assert.deepEqual(process.argv.slice(2), ["--execute"]);
await withTestDatabase(async () => {});
const baseline = "61bc282d2c6f76331ab73f2ead41a39b858b9457";
const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const changed = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
assert.equal(changed.some(path => path.startsWith("apps/api/") || path.startsWith("packages/")), false, "Reuse previous API/SDK evidence only with unchanged source");
const hash = value => createHash("sha256").update(value).digest("hex");
const inputs = changed.filter(path => path.startsWith("apps/web/") && /\.(?:tsx?|mjs|css|json)$/.test(path));
assert.ok(inputs.length);
const digest = () => hash(JSON.stringify(inputs.map(path => [path, hash(readFileSync(path))]))), sourceDigest = digest();
const apiDigest = hash(readFileSync("apps/api/dist/main.js"));
const originals = ["apps/web/tsconfig.json", "apps/web/next-env.d.ts"].map(path => [path, readFileSync(path)]);
const webDistDir = ".next-b37-acceptance", startedAt = new Date().toISOString();
let result;
try {
  result = spawnSync(process.execPath, ["scripts/run-app.mjs", "web", "build"], { cwd: root,
    env: { ...process.env, ...loadTestState().values, AIJ_NEXT_DIST_DIR: webDistDir }, stdio: "inherit", timeout: 600000 });
} finally { for (const [path, bytes] of originals) writeFileSync(path, bytes); }
assert.equal(digest(), sourceDigest, "No concurrent source writes during final build");
assert.equal(hash(readFileSync("apps/api/dist/main.js")), apiDigest);
const receipt = { status: result.status === 0 ? "PASS" : "FAIL", sourceDigest, inputs, webDistDir, startedAt, finishedAt: new Date().toISOString(),
  reusedCompiledApi: { sourceSha: baseline, mainSha256: apiDigest, sourceUnchanged: true },
  database: "127.0.0.1:55440/ai_itrade_test", newModelRequests: 0, serverDeployment: "NOT_RUN" };
writeFileSync(".artifacts/itrade-test/B37/build.json", JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: receipt.status, sourceDigest, webDistDir }));
assert.equal(result.status, 0);
