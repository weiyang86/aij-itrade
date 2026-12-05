import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const scope = filename => `layout${createHash("sha256").update(filename).digest("hex").slice(0, 8)}`;
require.extensions[".css"] = (module, filename) => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : `${scope(filename)}_${String(key)}` }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { MarketingConversation } = require("../marketing-experience/conversation.tsx");
const { MarketingChannelSuggestions } = require("../marketing-experience/channels.tsx");
const { MarketingChannelDialogBody } = require("../marketing-experience/channel-workspace.tsx");
const { MarketingGenerationView } = require("../marketing-workbench/marketing-generation-panel.tsx");
const { MarketingOutputPreview } = require("./preview.tsx");
const { marketingLandingTemplate, renderMarketingHtml, renderMarketingPoster } = require("./render.ts");
const scenario = process.argv[3] ?? "landing";
if (!["brief", "content", "landing", "channels", "step3", "historical", "channel-wechat", "channel-x", "channel-youtube", "channel-bilibili"].includes(scenario)) throw new Error("Unknown layout scenario");
const draft = { enterpriseId: "synthetic-enterprise", product: "模块化生产设备", markets: ["东南亚"], countries: ["越南"], languages: ["中文"], goal: "获取经销合作线索",
  outputMode: scenario === "content" || scenario === "step3" ? "content" : "landing-page", brief: { version: "marketing-brief/v1", audience: "越南的设备经销商，希望为客户提供更灵活的生产配置。",
    sellingPoints: "模块化设计，可按需求讨论配置。具体参数、交付周期和合作条件请与团队确认。", channels: ["wechat", "x"],
    conversation: [{ field: "audience", text: "越南的设备经销商，希望为客户提供更灵活的生产配置。" },
      { field: "sellingPoints", text: "模块化设计，可按需求讨论配置。具体参数、交付周期和合作条件请与团队确认。" }, { field: "channels", text: "微信朋友圈、X" }] } };
const task = { id: "synthetic-task", enterpriseId: draft.enterpriseId, ownerMemberId: "synthetic-member", revision: scenario === "historical" ? 5 : 3, draft, step: 3,
  synthetic: true, createdAt: "2026-12-05T00:00:00Z", updatedAt: "2026-12-05T00:00:00Z" };
const generation = { id: "synthetic-generation", recordId: task.id, enterpriseId: task.enterpriseId, sourceRevision: scenario === "historical" ? 1 : 3, sourceIsCurrent: scenario !== "historical",
  language: "中文", status: "succeeded", resultRevision: 1, requestedByCurrentMember: true, runId: "synthetic-run", promptVersion: "itrade-marketing-copy/v1", errorCode: null,
  createdAt: task.createdAt, updatedAt: task.updatedAt };
const version = { revision: 1, text: "让生产配置，多一种可能。\n\n面向越南设备经销商，探索模块化设备的合作机会。\n\n从不同生产需求出发，一起讨论适合的设备配置与应用方式。具体参数、交付周期与合作条件，以双方确认为准。\n\n想为客户找到更多选择？欢迎联系团队，获取产品资料并交流需求。",
  origin: "generated", actorMemberId: task.ownerMemberId, runId: generation.runId, promptVersion: generation.promptVersion, createdAt: task.createdAt };
const unavailable = () => { throw new Error("Static layout evidence cannot mutate, generate, export or publish"); };
const state = { page: { items: [generation], total: 1, page: 1, pageSize: 20 }, detail: { generation, versions: [version] }, language: "中文",
  selectedRevision: 1, editor: version.text, dirty: false, pendingSelection: null, pending: null, listStatus: "ready", error: null, notice: null, uncertainRequest: false, conflict: false };
const body = scenario === "brief" ? React.createElement(MarketingConversation, { draft, disabled: false, saved: false, saving: false, onChange: unavailable, onSave: unavailable, onEditBasics: unavailable })
  : scenario === "channels" ? React.createElement(MarketingChannelSuggestions, { draft, onOpen: unavailable })
    : scenario.startsWith("channel-") ? React.createElement(MarketingChannelDialogBody, { channel: scenario.slice(8), task, state, blocked: false,
      canExport: true, exportAvailable: true, copyAvailable: true, onSelect: unavailable, onExport: unavailable, onReload: unavailable, onGoToResults: unavailable })
      : ["step3", "historical"].includes(scenario) ? React.createElement("div", { className: require("../marketing-workbench/marketing-workbench.module.css").workbench },
        React.createElement(MarketingGenerationView, { task, enterprise: { id: task.enterpriseId, name: "合成企业", canEdit: true, canExport: true },
          sourceDirty: false, exportAvailable: true, outputExportAvailable: true, state, controller: new Proxy({}, { get: () => unavailable }) }))
    : React.createElement(MarketingOutputPreview, { task, generation, version, blocked: false, dirty: false, downloadAvailable: true,
      onDownload: unavailable, output: { canPublish: true, onPublish: unavailable } });
const sheets = ["../marketing-experience/experience.module.css", "./preview.module.css", "../marketing-workbench/marketing-workbench.module.css"];
const css = sheets.map(path => { const filename = fileURLToPath(new URL(path, import.meta.url));
  return readFileSync(filename, "utf8").replace(/\.([A-Za-z_][A-Za-z0-9_-]*)/g, (_match, name) => `.${scope(filename)}_${name}`); }).join("\n");
const output = process.argv[2];
if (!output?.startsWith("/")) throw new Error("Pass an absolute output HTML path");
writeFileSync(output, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B36 ${scenario} layout evidence</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f7fb;font:14px system-ui,sans-serif}main{max-width:${scenario.startsWith("channel-") ? "1120" : "1260"}px;margin:auto;padding:28px}.fixtureNotice{background:#fff6dc;color:#725e25;padding:12px 16px;font-size:12px;border-radius:8px;margin-bottom:24px;line-height:1.7}@media(max-width:640px){main{padding:16px}}${css}</style><body><main><p class="fixtureNotice">B36 静态布局证据 · 合成文案，不代表真实模型、会话、下载或公开发布验收。</p>${renderToStaticMarkup(body)}</main></body></html>`);
const template = marketingLandingTemplate(version, generation.language);
if (scenario === "landing") writeFileSync(output.replace(/\.html$/, "-output.html"), renderMarketingHtml(template));
if (scenario === "content") writeFileSync(output.replace(/\.html$/, "-poster.svg"), renderMarketingPoster(template));
console.log(output);
