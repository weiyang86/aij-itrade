import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";

const [page, part, selector] = process.argv.slice(2);
assert.match(page, /^[a-f0-9-]{36}$/);
assert.ok(["marketing-plan", "marketing-copy", "marketing-publication", "trade-pdf", "register", "mail-settings"].includes(part));
assert.ok(selector && selector.length < 200);
const view = browser(page);
const build = JSON.parse(readFileSync(".artifacts/itrade-test/B34/build.json", "utf8"));
const file = ".artifacts/itrade-test/B34/screens.json";
const result = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { status: "REVIEW_PENDING", sourceDigest: build.sourceDigest, screenshots: [] };
assert.equal(result.sourceDigest, build.sourceDigest);
for (const width of [1440, 390]) {
  view.cli(["viewport", "--page", page, "--width", String(width), "--height", width === 390 ? "844" : "1000", ...(width === 390 ? ["--mobile"] : [])]);
  await view.evaluate("document.fonts.ready.then(()=>true)");
  view.cli(["scrollintoview", "--page", page, "--selector", selector]);
  const metrics = view.evaluate("({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,url:location.href})");
  assert.equal(metrics.width, width);
  assert.ok(metrics.scrollWidth <= width + 1, part + " horizontal overflow");
  if (part.startsWith("marketing")) {
    const visible = view.evaluate("document.body.innerText");
    assert.equal(/\b(?:Run|Trace|Prompt)\b|生成请求与模型记录|查看固定来源与执行记录|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i.test(visible), false, "Raw technical metadata visible");
  }
  const path = ".artifacts/itrade-test/B34/" + part + "-" + width + ".png";
  copyFileSync(view.cli(["screenshot", "--page", page]).path, path);
  const png = readFileSync(path);
  const consoleEntries = view.cli(["console", "--page", page, "--limit", "40"]).entries ?? [];
  assert.equal(consoleEntries.some(entry => entry.level === "error" || entry.type === "error"), false);
  result.screenshots = result.screenshots.filter(item => item.part !== part || item.metrics.width !== width);
  result.screenshots.push({ part, path, metrics, pngWidth: png.readUInt32BE(16), pngHeight: png.readUInt32BE(20), consoleEntries, visualReview: "PENDING" });
  writeFileSync(file, JSON.stringify(result, null, 2), { mode: 0o600 });
}
view.cli(["viewport", "--page", page, "--width", "1440", "--height", "1000"]);
console.log(JSON.stringify({ status: "REVIEW_PENDING", part, screenshots: result.screenshots.filter(item => item.part === part).map(item => item.path) }));
