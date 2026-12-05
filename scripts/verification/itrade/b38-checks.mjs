import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const [action, card] = process.argv.slice(2), baseline = "f562ee7004d562b8d2a069bd132eda5464d51508";
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) {
  const value = spawnSync(command, args, { stdio: "inherit", timeout: 240000 });
  assert.equal(value.status, 0, command + " " + args.join(" "));
}
if (action === "lint") {
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths.filter(path => /\.(?:tsx?|mjs)$/.test(path))]);
  run("git", ["diff", "--check", baseline]);
} else if (action === "targets") {
  const scopes = { marketing: /\/(?:marketing-experience|marketing-workbench|marketing-plan|marketing-plan-generation)\//,
    recognition: /\/trade-workbench\//, system: /\/system-knowledge\//,
    shared: /\/ai-center-(?:request-limit|managed-budget)\.test\.ts$|\/model-execution\/fixed-agent-errors\.test\.ts$|\/trade-recognition\/trade-recognition\.test\.ts$|\/b36-error-boundaries\.test\.ts$/ };
  assert.ok(Object.hasOwn(scopes, card));
  const tests = paths.filter(path => /\.test\.(?:ts|mjs)$/.test(path) && !/\.browser\.test\.mjs$/.test(path) && scopes[card].test(path));
  if (card === "marketing") tests.push("apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs", "apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs");
  if (card === "recognition") tests.push("apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs", "apps/web/app/ai-itrade/_components/trade-workbench/b35-workflow.test.mjs");
  if (card === "shared") tests.push("apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs", "apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.test.ts");
  if (card === "system") tests.push("apps/web/app/ai-itrade/_components/knowledge-portal/knowledge-portal.test.mjs", "apps/web/app/ai-itrade/_components/knowledge-portal/portal-render.test.mjs");
  const unique = [...new Set(tests)].sort(); assert.ok(unique.length);
  const api = unique.filter(path => path.startsWith("apps/api/")).map(path => path.slice(9));
  const web = unique.filter(path => path.startsWith("apps/web/"));
  if (api.length) run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...api]);
  if (web.length) run(process.execPath, ["--test", "--test-reporter=dot", ...web]);
} else if (action === "evidence") {
  const names = { marketing: "ui-marketing", recognition: "http-recognition", system: "http-system", final: "final-acceptance" };
  assert.ok(Object.hasOwn(names, card));
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B38/" + name + ".json", "utf8"));
  const build = read("build"), evidence = read(names[card]);
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(build.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(evidence.status, "PASS"); assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test"); assert.equal(evidence.customerFilesUsedForAcceptance, false);
  assert.ok(Number.isInteger(evidence.newModelRequests) && evidence.newModelRequests >= 0 && evidence.newModelRequests <= 2);
  if (evidence.newModelRequests > 0) assert.equal(read("model-authorization").explicitNumericQuotaReceived, true);
} else throw new Error("Unknown B38 check");
console.log(JSON.stringify({ status: "PASS", action, card, checkedDirectories: readdirSync(".artifacts/itrade-test/B38").length }));
