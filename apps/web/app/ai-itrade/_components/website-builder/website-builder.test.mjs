import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({
  project: fileURLToPath(new URL("../system-knowledge/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
});
const { renderWebsite, websiteFilename, websiteReady } = require("./render.ts");
const { capWebsiteInput } = require("./input.ts");
const draft = { name: "海岚贸易", headline: "面向全球的家居纺织品", intro: "面向经销商", about: "设计与供应",
  products: [{ title: "棉麻窗帘", text: "面向家居渠道" }], news: [{ title: "样品开放", text: "新样已备" }], contact: "业务联络部门", theme: "ocean" };

test("the responsive preview and download artifact contain the approved company sections and local fragment links", () => {
  const page = renderWebsite(draft, "zh");
  assert.match(page, /^<!doctype html>/);
  assert.match(page, /lang="zh-CN"/);
  for (const id of ["about", "products", "news", "contact"]) {
    assert.match(page, new RegExp(`href="#${id}"`));
    assert.match(page, new RegExp(`id="${id}"`));
  }
  for (const text of ["海岚贸易", "棉麻窗帘", "样品开放", "业务联络部门"]) assert.ok(page.includes(text));
  assert.doesNotMatch(page, /<script|<link\s|<form\s|https?:\/\//i);
  assert.match(renderWebsite(draft, "en"), /Products and services/);
  assert.equal(websiteReady(draft), true);
  assert.equal(websiteReady({ ...draft, about: "", products: [], news: [] }), false);
  assert.equal(websiteFilename("../海岚\u0000贸易"), "海岚-贸易-website.html");
});

test("model and user text is escaped in both markup and attributes, and empty sections have no dead links", () => {
  const entry = '</title><script>alert("test")</script>';
  const output = renderWebsite({ ...draft, name: entry, intro: '" onload="test"', products: [], news: [] }, "zh");
  assert.doesNotMatch(output, /<script|href="#news"|href="#products"/i);
  assert.match(output, /&lt;script&gt;/);
  assert.match(output, /content="&quot; onload=&quot;test&quot;"/);
  assert.match(output, /default-src 'none'/);
});

test("oversized editor input can be rendered without rejecting the draft or splitting pasted characters", () => {
  const headline = capWebsiteInput("中".repeat(149) + "🌐官网", 150);
  assert.equal(headline, "中".repeat(149));
  const intro = capWebsiteInput("企业\n介绍 ".repeat(200), 800);
  assert.equal(intro.length, 800);
  assert.equal(capWebsiteInput("跨境贸易 ", 150), "跨境贸易 ");
  assert.match(renderWebsite({ ...draft, headline, intro }, "zh"), /<h1>中+<\/h1>/);
});
