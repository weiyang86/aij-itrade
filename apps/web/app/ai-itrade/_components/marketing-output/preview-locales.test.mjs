import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { parseDocument } = require("htmlparser2");
const { MarketingOutputPreview } = require("./preview.tsx");
const { messages } = require("./messages.ts");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { marketingLandingTemplate, renderMarketingHtml, renderMarketingPoster } = require("./render.ts");
const locales = ["zh", "en", "id", "th", "vi"];
const heading = "下载完整文案"; // Deliberately matches a UI key: model copy must still remain original.
const copy = `${heading}\n\n模型原文保持中文 <b>不应变更</b> & digest-原值`;
const time = "2026-12-05T00:00:00Z";
const draft = { enterpriseId: "enterprise-A", product: "企业产品原名", markets: ["东南亚"], countries: ["越南"], languages: ["中文"], goal: "获取潜在客户询盘", outputMode: "landing-page" };
const task = { id: "task-A", enterpriseId: draft.enterpriseId, ownerMemberId: "member-A", revision: 3, draft, step: 3, synthetic: true, createdAt: time, updatedAt: time };
const generation = { id: "generation-A", recordId: task.id, enterpriseId: task.enterpriseId, sourceRevision: 3, sourceIsCurrent: true,
  language: "中文", status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "run-A", promptVersion: "itrade-marketing-copy/v1", errorCode: null, createdAt: time, updatedAt: time };
const version = { revision: 1, text: copy, origin: "generated", actorMemberId: "member-A", runId: generation.runId, promptVersion: generation.promptVersion, createdAt: time };
const publication = { enterpriseId: task.enterpriseId, taskId: task.id, sourceRevision: 3, generationId: generation.id, resultRevision: 1,
  status: "published", publicUrl: "/campaigns/original-link?version=1&digest=exact-value" };
function props(patch = {}) { return { task, generation, version, blocked: false, dirty: false, downloadAvailable: true, onDownload() {},
  output: { canPublish: true, onPublish() {} }, ...patch }; }
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(value => nodes(value, predicate, result)); return result; }
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
function capture(locale, value) {
  let tree;
  function Capture() { tree = MarketingOutputPreview(value); return null; }
  renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(Capture)));
  return tree;
}
function render(locale, value) { return renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(MarketingOutputPreview, value))); }
function uiText(html) {
  const document = parseDocument(html);
  const read = node => node.type === "text" ? node.data : (node.children ?? []).map(read).join("");
  return read(document).replaceAll(copy, "");
}
const buttons = tree => nodes(tree, node => node.type === "button");

test("preview messages provide all four translations with unchanged named parameters and Chinese source", () => {
  const parameters = text => [...text.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(value => value[1]).sort();
  for (const [source, tuple] of Object.entries(messages)) {
    assert.equal(tuple.length, 4); assert.equal(businessText("zh", messages, source), source);
    for (const text of tuple) { assert.ok(text.trim()); assert.doesNotMatch(text, /[\u3400-\u9fff]/); assert.deepEqual(parameters(text), parameters(source)); }
  }
});

for (const locale of locales) {
  test(`${locale} 3.1/3.2 SSR covers poster, HTML, historical, dirty, publishing, withdrawn and rejection states`, () => {
    const variants = [props(), props({ task: { ...task, draft: { ...draft, outputMode: "content" } } }),
      props({ dirty: true }), props({ downloadAvailable: false }), props({ output: undefined }),
      props({ output: { canPublish: true, publishing: true, onPublish() {} } }),
      props({ output: { canPublish: true, onPublish() {}, publication } }),
      props({ output: { canPublish: true, onPublish() {}, publication: { ...publication, status: "withdrawn" } } }),
      props({ generation: { ...generation, sourceRevision: 2, sourceIsCurrent: false }, output: { canPublish: true, onPublish() {}, publication: { ...publication, sourceRevision: 2 } } }),
      props({ generation: { ...generation, recordId: "foreign-task" } }), props({ version: { ...version, text: "\u0001\u0002" } })];
    for (const value of variants) {
      const before = JSON.stringify(value), html = render(locale, value);
      if (locale !== "zh") assert.doesNotMatch(uiText(html), /[\u3400-\u9fff]/);
      assert.equal(JSON.stringify(value), before, "rendering does not mutate saved input or publication identity");
    }
    const html = render(locale, props());
    assert.ok(html.includes("3.1") && html.includes("3.2"));
    assert.ok(html.includes(businessText(locale, messages, "核对 HTML 落地页")));
    assert.ok(html.includes(businessText(locale, messages, "下载或发布成果")));
  });
  test(`${locale} iframe HTML and SVG bytes, model heading alt parameter and raw link stay identical`, () => {
    const template = marketingLandingTemplate(version, generation.language);
    const frame = nodes(capture(locale, props()), node => node.type === "iframe")[0];
    assert.equal(frame.props.srcDoc, renderMarketingHtml(template, generation.language));
    assert.equal(frame.props.sandbox, ""); assert.equal(frame.props.referrerPolicy, "no-referrer");
    assert.equal(frame.props.title, businessText(locale, messages, "HTML 落地页实际预览"));
    const contentProps = props({ task: { ...task, draft: { ...draft, outputMode: "content" } } });
    const tree = capture(locale, contentProps), image = nodes(tree, node => typeof node.props?.src === "string")[0];
    assert.equal(image.props.src, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderMarketingPoster(template, generation.language))}`);
    assert.equal(image.props.alt, businessText(locale, messages, "营销海报：{heading}", { heading }));
    assert.ok(image.props.alt.endsWith(heading), "a heading matching a UI key is still untranslated business data");
    assert.ok(nodes(tree, node => node.props?.children === copy).length);
    const link = nodes(capture(locale, props({ output: { canPublish: true, onPublish() {}, publication } })), node => node.type === "a")[0];
    assert.equal(link.props.href, publication.publicUrl);
  });
  test(`${locale} permissions, download representations and explicit publication payloads retain the original contract`, () => {
    const calls = [], value = props({ onDownload: representation => calls.push(representation), output: { canPublish: true, onPublish: request => calls.push(request) } });
    const tree = capture(locale, value); assert.equal(calls.length, 0);
    const controls = buttons(tree); controls[0].props.onClick(); controls[1].props.onClick(); controls[2].props.onClick();
    assert.deepEqual(calls.slice(0, 2), ["html", { kind: "channel", channel: "wechat", representation: "text", action: "download" }]);
    assert.deepEqual(calls[2], { enterpriseId: task.enterpriseId, taskId: task.id, sourceRevision: generation.sourceRevision,
      generationId: generation.id, resultRevision: version.revision, language: generation.language, outputMode: "landing-page", template: marketingLandingTemplate(version, generation.language) });
    for (const patch of [{ blocked: true }, { dirty: true }, { generation: { ...generation, sourceIsCurrent: false } },
      { output: { canPublish: false, onPublish() {} } }, { output: { canPublish: true, publishing: true, onPublish() {} } }]) {
      assert.equal(buttons(capture(locale, props(patch)))[2].props.disabled, true);
    }
    for (const patch of [{ blocked: true }, { dirty: true }, { downloadAvailable: false }]) assert.ok(buttons(capture(locale, props(patch))).slice(0, 2).every(button => button.props.disabled));
  });
}
