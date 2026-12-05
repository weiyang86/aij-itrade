import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [action, card] = process.argv.slice(2);
const baseline = "db24d08285462be4e281662c16978fc4bd1af0f9";
const git = argumentsList => execFileSync("git", argumentsList, { encoding: "utf8" });
const paths = [...new Set((git(["diff", "--name-only", baseline]) + "\n" + git(["ls-files", "--others", "--exclude-standard"]))
  .split("\n").filter(path => path && !path.split("/").some(segment => segment.startsWith("._") || segment.startsWith(".next") || segment === "dist")))].sort();
const execute = (command, argumentsList, timeout = 180000) => {
  const result = spawnSync(command, argumentsList, { stdio: "inherit", timeout });
  assert.equal(result.status, 0, command + " " + argumentsList.join(" ") + (result.error ? ": " + result.error.message : ""));
};
if (action === "lint") {
  assert.equal(card, undefined);
  const sources = paths.filter(path => /\.(?:tsx?|mjs)$/.test(path));
  assert.ok(sources.length > 0);
  execute("pnpm", ["exec", "eslint", "--max-warnings=0", ...sources]);
  const whitespace = spawnSync("git", ["diff", "--check", baseline], { encoding: "utf8" });
  if (whitespace.status !== 0) {
    assert.equal(whitespace.status, 2);
    assert.equal(whitespace.stderr, "");
    const frozen = [
      ["apps/api/prisma/migrations/20261205030000_ai_itrade_marketing_activity_handover/migration.sql", 137, "07ec6743e512a0315242721c326293dc95583ebcd95267c55c84fa992e82fe03"],
      ["apps/api/prisma/migrations/20261205050000_ai_itrade_trade_v2_run_bindings/migration.sql", 79, "dbf6f22b1b9ed58c74cd952a3a79d751fb2b9d7306e8f96949549c55b4485e6c"],
    ];
    const warnings = whitespace.stdout.trim().split("\n");
    assert.ok(warnings.length > 0 && warnings.length <= frozen.length);
    for (const warning of warnings) {
      const entry = frozen.find(([path, line]) => warning === path + ":" + line + ": new blank line at EOF.");
      assert.ok(entry, "No other whitespace exceptions are allowed: " + warning);
      assert.equal(createHash("sha256").update(readFileSync(entry[0])).digest("hex"), entry[2],
        "Preserve the exact already-applied migration and its verified database checksum");
    }
    console.log(JSON.stringify({ immutableMigrations: warnings, onlyWhitespaceException: "one final empty line per checksum-pinned applied migration" }));
  }
  console.log(JSON.stringify({ status: "PASS", sourceFiles: sources.length }));
} else if (action === "targets") {
  const scopes = {
    marketing: /\/(?:marketing-tasks|marketing-plan|marketing-plan-generation|marketing-generation|marketing-workbench|marketing-result-compare|marketing-experience|marketing-output)\/|\/model-execution\/marketing/,
    activities: /\/(?:campaigns|campaign-publication|campaign-public-access|campaign-workbench|leads|marketing-collaboration|b8-client-modules|marketing-handover|activity-handover)\//,
    trade: /\/(?:trade-recognition|trade-analysis|trade-reports|trade-documents|trade-pdf-import|trade-pdf-evidence|trade-workbench|trade-insights|ai-progress)\/|\/model-execution\/trade/,
    shared: /\/(?:aij-ai|business-access|personal-preferences|admin-campaign-leads)\/|\/(?:side-effect-fence|marketing-output-controller)\./,
  };
  assert.ok(Object.hasOwn(scopes, card));
  const focused = paths.filter(path => /\.test\.(?:ts|mjs|cjs)$/.test(path) && !/\.browser\.test\.mjs$/.test(path) && scopes[card].test(path));
  if (card === "shared") focused.push("apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs",
    "apps/web/app/ai-itrade/_components/personal-preferences/preferences.test.mjs",
    "apps/api/src/plugins/aij-ai/ai-fixed-agent-input-policy.test.ts",
    "apps/api/src/plugins/aij-ai/ai-center-request-limit.test.ts");
  if (card === "trade") focused.push("apps/api/src/plugins/ai-itrade/model-execution/trade-model.test.ts",
    "apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts");
  if (card === "marketing") focused.push("apps/api/src/plugins/ai-itrade/model-execution/marketing-model.test.ts",
    "apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts",
    "apps/api/test/ai-itrade-marketing-plan.test.ts",
    "apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs",
    "apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs");
  if (card === "activities") focused.push("apps/api/src/plugins/ai-itrade/campaign-public-access.test.ts",
    "apps/api/src/plugins/ai-itrade/marketing-collaboration/collaboration.test.ts",
    "apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs",
    "apps/web/app/ai-itrade/_components/marketing-collaboration/collaboration.test.mjs",
    "apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs");
  const tests = [...new Set(focused)].sort();
  assert.ok(tests.length > 0, "Candidate tests must exist before its formal verification");
  const api = tests.filter(path => path.startsWith("apps/api/")).map(path => path.slice("apps/api/".length));
  const web = tests.filter(path => path.startsWith("apps/web/"));
  if (api.length) execute("pnpm", ["--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...api], 240000);
  if (web.length) execute(process.execPath, ["--test", "--test-reporter=dot", ...web], 240000);
  console.log(JSON.stringify({ status: "PASS", card, testFiles: tests }));
} else {
  assert.equal(action, "evidence");
  assert.ok(["marketing", "activities", "trade", "final"].includes(card));
  const base = ".artifacts/itrade-test/B35/";
  const build = JSON.parse(readFileSync(base + "build.json", "utf8"));
  assert.equal(build.status, "PASS");
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest, "Current application changed after build");
  const evidence = JSON.parse(readFileSync(base + (card === "final" ? "final-acceptance" : "http-" + card) + ".json", "utf8"));
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test");
  assert.equal(evidence.customerFilesUsed, false);
  assert.ok(evidence.newModelRequests >= 0 && evidence.newModelRequests <= 6);
  console.log(JSON.stringify({ status: "PASS", card, sourceDigest: build.sourceDigest, newModelRequests: evidence.newModelRequests }));
}
