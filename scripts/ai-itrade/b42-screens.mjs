import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page, part, selector] = process.argv.slice(2), root = ".artifacts/itrade-test/B42/";
assert.match(page, /^[a-f0-9-]{36}$/); assert.match(part, /^[a-z][a-z0-9-]{2,50}$/); assert.ok(selector && selector.length < 200);
const b = browser(page), build = JSON.parse(readFileSync(root + "build.json", "utf8")), path = root + "screens.json";
const result = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { status: "REVIEW_PENDING", sourceDigest: build.sourceDigest, screenshots: [] };
assert.equal(result.sourceDigest, build.sourceDigest);
for (const width of [1440, 390]) {
  b.cli(["viewport", "--page", page, "--width", String(width), "--height", width === 390 ? "844" : "1000", ...(width === 390 ? ["--mobile"] : [])]);
  await b.evaluate("document.fonts.ready.then(()=>true)");
  b.cli(["scrollintoview", "--page", page, "--selector", selector]);
  b.evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'start'});window.scrollBy(0,-72);return true})()`);
  const metrics = b.evaluate("({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,url:location.href})");
  assert.match(metrics.url, /^http:\/\/127\.0\.0\.1:4775\/(?:ai-itrade\/|auth\/ai\/settings(?:\?|$))/); assert.equal(metrics.width, width); assert.ok(metrics.scrollWidth <= width + 1);
  const screenshot = root + part + "-" + width + ".png"; copyFileSync(b.cli(["screenshot", "--page", page]).path, screenshot);
  const consoleEntries = b.cli(["console", "--page", page, "--limit", "40"]).entries ?? [];
  assert.equal(consoleEntries.some(entry => /Uncaught|Minified React|Hydration failed|TypeError:|ReferenceError:/.test(JSON.stringify(entry))), false);
  result.screenshots = result.screenshots.filter(item => item.part !== part || item.metrics.width !== width);
  result.screenshots.push({ part, path: screenshot, metrics, consoleEntries, visualReview: "PENDING", source: "real-original-application" });
  writeFileSync(path, JSON.stringify(result, null, 2), { mode: 0o600 });
}
b.cli(["viewport", "--page", page, "--width", "1440", "--height", "1000"]);
console.log(JSON.stringify({ status: "REVIEW_PENDING", part }));
