import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [action, card] = process.argv.slice(2);
const git = args => execFileSync("git", args, { encoding: "utf8" });
if (action === "lint") {
  assert.equal(card, undefined);
  const paths = [...new Set((git(["diff", "--name-only", "79047f0a6950f9b750f564483292d62f31ff12ba"])
    + "\n" + git(["ls-files", "--others", "--exclude-standard"])).split("\n")
    .filter(path => /\.(?:tsx?|mjs)$/.test(path) && !path.split("/").some(segment => segment.startsWith("._") || segment.startsWith(".next") || segment === "dist")))].sort();
  assert.ok(paths.length > 0);
  const result = spawnSync("pnpm", ["exec", "eslint", "--max-warnings=0", ...paths], { stdio: "inherit", timeout: 120000 });
  assert.equal(result.status, 0);
  execFileSync("git", ["diff", "--check"], { stdio: "inherit" });
  console.log(JSON.stringify({ status: "PASS", sourceFiles: paths.length }));
} else {
  assert.equal(action, "evidence");
  assert.ok(["mail", "marketing", "trade", "final"].includes(card));
  const build = JSON.parse(readFileSync(".artifacts/itrade-test/B34/build.json", "utf8"));
  assert.equal(build.status, "PASS");
  const hash = value => createHash("sha256").update(value).digest("hex");
  const digest = hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))])));
  assert.equal(digest, build.sourceDigest, "Actual compiled source has changed");
  const evidence = JSON.parse(readFileSync(".artifacts/itrade-test/B34/" + (card === "final" ? "final-acceptance" : "http-" + card) + ".json", "utf8"));
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.newModelRequests, 0);
  assert.equal(evidence.database, "127.0.0.1:55440/ai_itrade_test");
  console.log(JSON.stringify({ status: "PASS", card, sourceDigest: digest, newModelRequests: 0 }));
}
