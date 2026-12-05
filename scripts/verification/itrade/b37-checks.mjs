import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const [action, card] = process.argv.slice(2), baseline = "61bc282d2c6f76331ab73f2ead41a39b858b9457";
const git = args => execFileSync("git", args, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(part => part.startsWith("._") || part.startsWith(".next") || part === "dist")))].sort();
function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", timeout: 180000 });
  assert.equal(result.status, 0, command + " " + args.join(" "));
}
if (action === "lint") {
  const files = paths.filter(path => /\.(?:tsx?|mjs)$/.test(path)); assert.ok(files.length);
  run("pnpm", ["exec", "eslint", "--max-warnings=0", ...files]); run("git", ["diff", "--check", baseline]);
} else if (action === "targets") {
  const scopes = { marketing: /\/(?:marketing-experience|marketing-workbench|marketing-plan|marketing-plan-generation|marketing-output)\//,
    upload: /\/(?:ai-progress|trade-workbench)\// };
  assert.ok(Object.hasOwn(scopes, card));
  const files = paths.filter(path => /\.test\.mjs$/.test(path) && !/\.browser\.test\.mjs$/.test(path) && scopes[card].test(path));
  files.push(...(card === "marketing" ? ["apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs",
    "apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs", "apps/web/app/ai-itrade/_components/marketing-output/output.test.mjs"]
    : ["apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs", "apps/web/app/ai-itrade/_components/trade-workbench/b35-workflow.test.mjs"]));
  run(process.execPath, ["--test", "--test-reporter=dot", ...new Set(files)]);
} else {
  assert.equal(action, "evidence"); assert.ok(["marketing", "upload", "final"].includes(card));
  const read = name => JSON.parse(readFileSync(".artifacts/itrade-test/B37/" + name + ".json", "utf8"));
  const build = read("build"), evidence = read(card === "final" ? "final-acceptance" : "ui-" + card);
  const hash = value => createHash("sha256").update(value).digest("hex");
  assert.equal(build.status, "PASS"); assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
  assert.equal(evidence.status, "PASS"); assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test"); assert.equal(evidence.newModelRequests, 0);
  assert.equal(evidence.customerFilesUsedForAcceptance, false);
}
console.log(JSON.stringify({ status: "PASS", action, card }));
