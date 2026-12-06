import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page, part, selector = "main"] = process.argv.slice(2), dir = ".artifacts/itrade-test/B45/";
assert.match(page, /^[a-f0-9-]{36}$/); assert.match(part, /^[a-z][a-z0-9-]{2,60}$/);
const b = browser(page), build = JSON.parse(readFileSync(dir + "build.json", "utf8")), file = dir + "screens.json";
const result = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { status: "REVIEW_PENDING", sourceDigest: build.sourceDigest, screenshots: [] };
assert.equal(result.sourceDigest, build.sourceDigest);
for (const width of [1440, 390]) {
  b.cli(["viewport", "--page", page, "--width", String(width), "--height", width === 390 ? "844" : "1000", ...(width === 390 ? ["--mobile"] : [])]);
  await b.evaluate("document.fonts.ready.then(()=>true)");
  b.cli(["scrollintoview", "--page", page, "--selector", selector]);
  b.evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'start'});window.scrollBy(0,-72);return true})()`);
  const metrics = b.evaluate("({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,url:location.href})");
  assert.ok(metrics.url.startsWith("http://127.0.0.1:4775/ai-itrade")); assert.equal(metrics.width, width); assert.ok(metrics.scrollWidth <= width + 1, JSON.stringify(metrics));
  const path = dir + part + "-" + width + ".png"; copyFileSync(b.cli(["screenshot", "--page", page]).path, path);
  const entries = b.cli(["console", "--page", page, "--limit", "80"]).entries ?? [];
  assert.equal(entries.some(e => /Uncaught|Minified React|Hydration failed|TypeError:|ReferenceError:/.test(JSON.stringify(e))), false);
  result.screenshots = result.screenshots.filter(s => s.part !== part || s.width !== width);
  result.screenshots.push({ part, path, ...metrics, sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
    visualReview: "PENDING", source: "real-original-application" });
  writeFileSync(file, JSON.stringify(result, null, 2), { mode: 0o600 });
}
b.cli(["viewport", "--page", page, "--width", "1440", "--height", "1000"]);
console.log(JSON.stringify({ status: "REVIEW_PENDING", part }));
