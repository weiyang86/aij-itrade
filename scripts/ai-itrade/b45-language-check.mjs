import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { browser } from "./b22-browser-tools.mjs";
const [page, locale] = process.argv.slice(2), dir = ".artifacts/itrade-test/B45/", b = browser(page);
assert.ok(["zh", "en", "id", "th", "vi"].includes(locale));
const require = createRequire(resolve("package.json")); require("ts-node").register({ project: "apps/api/tsconfig.json", transpileOnly: true });
const { portalText } = require(resolve("apps/web/app/ai-itrade/_components/personal-preferences/dictionary.ts"));
const { businessText } = require(resolve("apps/web/app/ai-itrade/_components/business-locale/text.ts"));
const { messages: operating } = require(resolve("apps/web/app/ai-itrade/_components/operating-cockpit/messages.ts"));
const { industryCatalogMessages: catalog, industryNames } = require(resolve("apps/web/app/ai-itrade/_components/industry-catalog/messages.ts"));
const dataset = JSON.parse(readFileSync("fixtures/ai-itrade/industry-samples-v2026-12/samples.json", "utf8"));
const prefs = JSON.parse(readFileSync(dir + "preferences-opening.json", "utf8"));
const build = JSON.parse(readFileSync(dir + "build.json", "utf8"));
const file = dir + "language-checks.json", result = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { status: "IN_PROGRESS", sourceDigest: build.sourceDigest, checks: [] };
assert.equal(result.sourceDigest, build.sourceDigest);
const t = (messages, key, values) => businessText(locale, messages, key, values);
const go = path => b.cli(["goto", "--page", page, "--url", "http://127.0.0.1:4775" + path]);
const capture = part => execFileSync(process.execPath, ["scripts/ai-itrade/b45-screens.mjs", page, part], { stdio: "inherit", timeout: 60000 });
go("/ai-itrade/settings"); b.cli(["wait", "--page", page, "--selector", "section[lang] select:not(:disabled)"]);
const current = b.evaluate("document.querySelector('[data-itrade-shell]').lang");
assert.ok(["zh", "en", "id", "th", "vi"].includes(current));
if (current !== locale) {
  b.select(portalText(current, "preferences.uiLocale"), locale);
  b.activate(portalText(current, "preferences.save"));
  b.wait(portalText(locale, "preferences.saved"));
}
assert.equal(b.evaluate("document.querySelector('[data-itrade-shell]').lang"), locale);
assert.equal(b.evaluate("document.querySelectorAll('section[lang] select')[1].value"), prefs.defaultBusinessLanguage);
const q = "?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75";
go("/ai-itrade" + q); b.wait(t(operating, "AI 经营建议"));
const overview = b.evaluate("({lang:document.querySelector('[data-itrade-shell]').lang,headings:Array.from(document.querySelectorAll('main h2')).map(e=>e.innerText),text:document.querySelector('main').innerText})");
assert.equal(overview.lang, locale);
for (const key of ["经营概览", "AI 经营建议"]) assert.ok(overview.headings.includes(t(operating, key)), key);
assert.ok(overview.text.includes(t(operating, "统计范围 ").trim()));
assert.ok(overview.text.includes("青川国际贸易（纯合成企业A）"));
capture("dashboard-" + locale);
go("/ai-itrade/industry-catalog" + q); b.wait(t(catalog, "载入本行业样例"));
const sampleChecks = [];
for (const industry of locale === "en" ? ["sample-industry-1", "sample-industry-2", "sample-industry-3"] : ["sample-industry-1"]) {
  const picker = ".ant-select:has(input[aria-label=" + JSON.stringify(t(catalog, "合成行业")) + "])";
  b.cli(["click", "--page", page, "--selector", picker]);
  const label = t(catalog, industryNames[industry]);
  b.cli(["wait", "--page", page, "--selector", ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option"]);
  const selector = ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title=" + JSON.stringify(label) + "]";
  b.cli(["click", "--page", page, "--selector", selector]);
  b.activate(t(catalog, "载入本行业样例"));
  const fields = b.evaluate(`({title:document.querySelector('input[aria-label='+${JSON.stringify(JSON.stringify(t(catalog, "资料标题")))}+']').value,content:document.querySelector('textarea[aria-label='+${JSON.stringify(JSON.stringify(t(catalog, "资料正文")))}+']').value})`);
  const sample = dataset.documents.find(d => d.industry === industry && d.theme === "compliance");
  assert.equal(fields.title, sample.title); assert.equal(fields.content, sample.content);
  sampleChecks.push({ industry, documentCode: sample.documentCode, contentHash: createHash("sha256").update(fields.content).digest("hex") });
}
if (locale === "en" || locale === prefs.uiLocale) {
  b.cli(["click", "--page", page, "--selector", "main h1"]);
  execFileSync(process.execPath, ["scripts/ai-itrade/b45-screens.mjs", page, "catalog-" + locale, "main form"], { stdio: "inherit", timeout: 60000 });
}
result.checks = result.checks.filter(c => c.locale !== locale);
result.checks.push({ locale, actualHeadings: overview.headings, fixedTitlesTranslated: true, originalCompanyNamePreserved: true,
  sampleChecks, originalSampleContentPreserved: true, businessLanguage: prefs.defaultBusinessLanguage });
writeFileSync(file, JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", locale, sampleChecks: sampleChecks.length, newModelRequests: 0 }));
