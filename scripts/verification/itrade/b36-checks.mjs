import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [action, card] = process.argv.slice(2), baseline = "739e8db4bec7899ea62029ee48a70af460bcb0ed";
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
const run = (command, args) => {
  const value = spawnSync(command, args, { stdio: "inherit", timeout: 240000 });
  assert.equal(value.status, 0, command + " " + args.join(" "));
};
if (action === "lint") {
  const files = paths.filter(path => /\.(?:tsx?|mjs)$/.test(path));
  assert.ok(files.length > 0);
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...files]);
  run("git", ["diff", "--check", baseline]);
  console.log(JSON.stringify({ status: "PASS", sourceFiles: files.length }));
} else if (action === "targets") {
  const scopes = { marketing: /\/(?:marketing-experience|marketing-output|marketing-workbench)\//,
    recognition: /\/(?:pdf-knowledge|trade-recognition|trade-workbench)\//,
    shared: /\/model-execution\/fixed-agent-errors\.test\.ts$|\/b36-error-boundaries\.test\.ts$/ };
  assert.ok(Object.hasOwn(scopes, card));
  const files = paths.filter(path => /\.test\.(?:ts|mjs)$/.test(path) && !/\.browser\.test\.mjs$/.test(path) && scopes[card].test(path));
  if (card === "shared") files.push("apps/api/src/plugins/aij-ai/ai-fixed-agent-input-policy.test.ts", "apps/api/src/plugins/aij-ai/ai-center-request-limit.test.ts",
    "apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs", "apps/web/app/ai-itrade/_host/marketing-output-controller.test.mjs", "apps/web/app/ai-itrade/_host/marketing-channel-delivery.test.mjs");
  if (card === "marketing") files.push("apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs", "apps/web/app/ai-itrade/_components/marketing-output/output.test.mjs");
  if (card === "recognition") files.push("apps/api/src/plugins/ai-itrade/pdf-knowledge/pdf-parser.test.ts");
  const tests = [...new Set(files)].sort();
  assert.ok(tests.length > 0);
  const api = tests.filter(path => path.startsWith("apps/api/")).map(path => path.slice(9)), web = tests.filter(path => path.startsWith("apps/web/"));
  if (api.length) run("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...api]);
  if (web.length) run(process.execPath, ["--test", "--test-reporter=dot", ...web]);
  console.log(JSON.stringify({ status: "PASS", card, testFiles: tests }));
} else {
  assert.equal(action, "evidence");
  assert.ok(["marketing", "recognition", "final"].includes(card));
  const root = ".artifacts/itrade-test/B36/", read = name => JSON.parse(readFileSync(root + name + ".json", "utf8"));
  const build = read("build"), evidence = read(card === "final" ? "final-acceptance" : "http-" + card);
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(build.status, "PASS");
  assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test");
  assert.equal(evidence.newModelRequests, 0);
  assert.equal(evidence.customerFilesUsedForAcceptance, false);
  console.log(JSON.stringify({ status: "PASS", card, sourceDigest: build.sourceDigest, newModelRequests: 0 }));
}
