import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const orca = (...args) => {
  const receipt = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 30000 }));
  assert.equal(receipt.ok, true, JSON.stringify(receipt)); return receipt.result;
};

test("B45 actual original panels retain both dirty drafts and DOM identity across five locales with zero extra API calls", async () => {
  const html = execFileSync(process.execPath, [resolve(here, "b45-lifecycle-fixture.mjs")], { cwd: repository, encoding: "utf8", timeout: 60000 }).trim();
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).browserPageId;
  try {
    orca("snapshot", "--page", page, "--interactive");
    orca("wait", "--page", page, "--selector", '#marketing input[maxlength="70"]');
    orca("wait", "--page", page, "--selector", "#trade textarea");
    orca("fill", "--page", page, "--selector", '#marketing input[maxlength="70"]', "--value", "五语切换保留的营销草稿");
    orca("fill", "--page", page, "--selector", "#trade textarea", "--value", "五语切换保留的贸易草稿");
    const evaluate = expression => JSON.parse(orca("eval", "--page", page, "--expression", expression).result);
    const before = evaluate("window.b45.baseline()");
    assert.ok(before.calls.includes("task-detail") && before.calls.includes("document-read"));
    const observations = [];
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "960");
      for (const locale of ["en", "id", "th", "vi", "zh"]) {
        orca("select", "--page", page, "--selector", "#locale", "--value", locale);
        const after = evaluate("window.b45.inspect()");
        assert.equal(after.locale, locale);
        assert.equal(after.marketingValue, "五语切换保留的营销草稿");
        assert.equal(after.tradeValue, "五语切换保留的贸易草稿");
        assert.equal(after.sameMarketingNode, true); assert.equal(after.sameTradeNode, true);
        assert.deepEqual(after.calls, before.calls); assert.deepEqual(after.extraCalls, []); assert.deepEqual(after.writes, []);
        assert.ok(after.scrollWidth <= width, `${locale} ${width}px page overflow`);
        observations.push({ locale, width, extraCalls: after.extraCalls.length, writes: after.writes.length });
      }
    }
    console.log(JSON.stringify({ componentOnly: true, originalPanels: true, observations }));
  } finally { orca("tab", "close", "--page", page); }
});
