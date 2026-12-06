import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), dir = ".artifacts/itrade-test/B46/";
const require = createRequire(resolve("package.json")); require("ts-node").register({ project: "apps/api/tsconfig.json", transpileOnly: true });
const { portalText } = require(resolve("apps/web/app/ai-itrade/_components/personal-preferences/dictionary.ts"));
const { businessText } = require(resolve("apps/web/app/ai-itrade/_components/business-locale/text.ts"));
const { messages } = require(resolve("apps/web/app/ai-itrade/_components/analysis-reports/messages.ts"));
const before = JSON.parse(readFileSync(dir + "opening-ui.json", "utf8")), preferences = JSON.parse(readFileSync(dir + "preferences-opening.json", "utf8"));
const build = JSON.parse(readFileSync(dir + "build.json", "utf8")), screenshots = [], measures = [];
const go = path => b.cli(["goto", "--page", page, "--url", "http://127.0.0.1:4775/ai-itrade/" + path]);
const t = (locale, text) => businessText(locale, messages, text);
function setLocale(locale) {
  go("settings"); b.cli(["wait", "--page", page, "--selector", "section[lang] select:not(:disabled)"]);
  const current = b.evaluate("document.querySelector('[data-itrade-shell]').lang");
  if (current !== locale) {
    b.select(portalText(current, "preferences.uiLocale"), locale);
    b.activate(portalText(current, "preferences.save")); b.wait(portalText(locale, "preferences.saved"));
  }
  assert.equal(b.evaluate("document.querySelectorAll('section[lang] select')[1].value"), preferences.defaultBusinessLanguage);
  assert.equal(b.evaluate("document.querySelector('[data-itrade-shell]').lang"), locale);
}
function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const a = luminance(foreground), c = luminance(background); return (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
}
function capture(locale, part, heading, width) {
  b.cli(["viewport", "--page", page, "--width", String(width), "--height", width < 500 ? "844" : "1000", ...(width < 500 ? ["--mobile"] : [])]);
  const selector = heading ? "[id=" + JSON.stringify(b.evaluate(`Array.from(document.querySelectorAll('main h3')).find(e=>e.innerText===${JSON.stringify(heading)}).id`)) + "]" : "main";
  b.cli(["scrollintoview", "--page", page, "--selector", selector]);
  b.evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start'});window.scrollBy(0,-96);return true})()`);
  const value = b.evaluate(`(()=>{const h=Array.from(document.querySelectorAll('main h3')).find(e=>e.innerText===${JSON.stringify(t(locale, "报告摘要"))}),s=h.parentElement,p=s.querySelector('p'),title=document.querySelector('main h1');return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,background:getComputedStyle(document.querySelector('main')).backgroundColor,headingSize:getComputedStyle(title).fontSize,headingSpacing:getComputedStyle(title).letterSpacing,summaryText:p.innerText,summaryFont:getComputedStyle(p).fontSize,summaryLine:getComputedStyle(p).lineHeight,summaryWeight:getComputedStyle(p).fontWeight,summarySpacing:getComputedStyle(p).letterSpacing,ink:getComputedStyle(p).color,panel:getComputedStyle(s).backgroundColor}})()`);
  assert.equal(value.width, width); assert.ok(value.scrollWidth <= width + 1, JSON.stringify(value));
  assert.equal(value.background, "rgb(243, 246, 251)");
  assert.equal(value.summaryText, before.summary.at(-1).text); assert.equal(value.summaryWeight, "400");
  const ratio = contrast(value.ink, value.panel); assert.ok(ratio >= 4.5);
  const path = dir + part + "-" + locale + "-" + width + ".png";
  copyFileSync(b.cli(["screenshot", "--page", page]).path, path);
  const { summaryText, ...metrics } = value;
  measures.push({ locale, part, ...metrics, contrast: ratio, originalTextLength: summaryText.length });
  screenshots.push({ path, locale, part, width, scrollWidth: value.scrollWidth, visualReview: "PENDING", sha256: createHash("sha256").update(readFileSync(path)).digest("hex") });
  writeFileSync(dir + "ui.json", JSON.stringify({ status: "REVIEW_PENDING", sourceDigest: build.sourceDigest, screenshots, measures,
    originalReportTextPreserved: true, preferencesRestoredOriginal: false, newModelRequests: 0 }, null, 2), { mode: 0o600 });
}
try {
  for (const locale of ["zh", "en", "th"]) {
    setLocale(locale);
    go("analysis?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75");
    b.wait(t(locale, "报告历史")); b.activate(/51e182db-4534-4843-b11b-decca76131ef/); b.wait(t(locale, "报告摘要"));
    b.control("button", t(locale, "下载 Word 报告"));
    for (const width of [1440, 390]) {
      capture(locale, "overview", null, width);
      if (locale === "zh") {
        capture(locale, "summary", t(locale, "报告摘要"), width);
        capture(locale, "actions", t(locale, "AI 行动建议"), width);
      }
    }
    console.log(JSON.stringify({ locale, status: "PASS", originalTextPreserved: true }));
  }
} finally { setLocale(preferences.uiLocale); }
const ui = JSON.parse(readFileSync(dir + "ui.json", "utf8")); ui.preferencesRestoredOriginal = true;
writeFileSync(dir + "ui.json", JSON.stringify(ui, null, 2), { mode: 0o600 });
b.cli(["viewport", "--page", page, "--width", "1440", "--height", "1000"]);
console.log(JSON.stringify({ status: "REVIEW_PENDING", screenshots: screenshots.length, preferencesRestoredOriginal: true }));
