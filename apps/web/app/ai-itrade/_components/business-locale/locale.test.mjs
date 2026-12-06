import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../personal-preferences/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { businessText } = require("./text.ts"), { useBusinessText } = require("./context.tsx");
const { ITradeShell } = require("../shell/ITradeShell.tsx");
const { hostMessages, moduleIntroductions } = require("../../_host/messages.ts");
const { portalText } = require("../personal-preferences/dictionary.ts");
const { BusinessLocaleProvider } = require("./context.tsx");
const { KnowledgeCitationDetails } = require("./citation.tsx");
const { CampaignSourcesView } = require("../../_host/b8-client-modules/campaign-workspace-contents.tsx");
const { createCampaignSourcesController } = require("../../_host/b8-client-modules/campaign-sources-state.ts");
const languages = ["zh", "en", "id", "th", "vi"];
const placeholders = text => [...text.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(m => m[1]).sort();
test("all host instructions have four distinct translations with exact interpolation names", () => {
  for (const [source, translations] of Object.entries(hostMessages)) {
    assert.equal(translations.length, 4, source);
    for (const text of translations) {
      assert.ok(text.trim() && !/\p{Script=Han}/u.test(text), source);
      assert.deepEqual(placeholders(text), placeholders(source), source);
    }
  }
  for (const text of Object.values(moduleIntroductions)) assert.ok(hostMessages[text]);
});
test("language comes from the actual Shell and affects marked UI without translating matching business text", () => {
  const data = { audience: "client", identity: { id: "member-A", displayName: "原用户" }, project: { id: "project-A", name: "原项目" },
    currentScope: { kind: "workspace", id: "workspace-A", name: "原空间", role: "member", permissions: ["workspace.context.read"] },
    permissions: ["workspace.context.read"], navigationItems: [{ id: "marketing", label: "营销任务", href: "/ai-itrade/marketing", permission: "workspace.context.read" }],
    plugin: { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" }, correlationId: null };
  function Detail() {
    const t = useBusinessText(hostMessages);
    return React.createElement("section", null, React.createElement("h2", null, t("任务交接")),
      React.createElement("p", null, t("第 {page} 页 · 当前授权范围共 {total} 条", { page: 2, total: 9 })),
      React.createElement("input", { value: "任务交接", readOnly: true }), React.createElement("pre", null, "任务交接：保存的模型结果与引用"));
  }
  const saved = JSON.stringify(data);
  for (const locale of languages) {
    const html = renderToStaticMarkup(React.createElement(ITradeShell, { data, loading: false, error: null, activeHref: "/ai-itrade/marketing", locale }, React.createElement(Detail)));
    const title = renderToStaticMarkup(React.createElement("h2", null, businessText(locale, hostMessages, "任务交接")));
    assert.ok(html.includes(title)); assert.ok(html.includes('value="任务交接"')); assert.ok(html.includes("任务交接：保存的模型结果与引用"));
    assert.ok(html.includes('lang="' + locale + '"')); assert.equal(JSON.stringify(data), saved);
  }
});
test("preference help describes business pages in every language and unknown source values remain untouched", () => {
  for (const locale of languages) {
    assert.ok(portalText(locale, "preferences.scope").length > 30);
    assert.equal(businessText(locale, hostMessages, "用户文件P500.pdf"), "用户文件P500.pdf");
    const value = "原业务名称{total}";
    const text = businessText(locale, { "企业 {name}": ["Company {name}", "Perusahaan {name}", "บริษัท {name}", "Doanh nghiệp {name}"] }, "企业 {name}", { name: value });
    assert.ok(text.endsWith(value));
  }
});
test("shared citation uses the original renderer and keeps matching source text unchanged in five languages", () => {
  const source = { title: "标题", documentCode: "b45-source", updatedAt: "2026-12-06T00:00:00Z", checksum: "a".repeat(64),
    excerpt: "回答中的引用摘录", content: "当前保存文本", questionId: "question-A", documentId: "document-A", workspaceId: "workspace-A" };
  for (const locale of languages) {
    const html = renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(KnowledgeCitationDetails, { source, immutableHistoryAvailable: true })));
    assert.ok(html.includes('>标题</dd>')); assert.ok(html.includes('>回答中的引用摘录</p>')); assert.ok(html.includes('>当前保存文本</pre>'));
    if (locale !== "zh") { assert.ok(!html.includes('>当前保存文本</h3>')); assert.ok(!html.includes('>标题</dt>')); }
  }
});
test("campaign source steps use the same locale without loading or changing sources", () => {
  let calls = 0;
  const props = { enterprise: { id: "enterprise-A", name: "原企业名称", synthetic: true }, permissions: { view: true, operate: true },
    tasksApi: { list: async () => { calls++; throw Error("Unexpected read"); } }, generationApi: {} };
  const controller = createCampaignSourcesController({ ...props, canView: true });
  const state = controller.getSnapshot();
  for (const locale of languages) {
    const html = renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(CampaignSourcesView, { props, state, controller })));
    assert.ok(html.includes("原企业名称"));
    if (locale !== "zh") assert.ok(!/\p{Script=Han}/u.test(html.replaceAll("原企业名称", "")), locale);
    assert.equal(controller.getSnapshot(), state); assert.equal(calls, 0);
  }
});
