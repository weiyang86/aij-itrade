import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const scope = filename => `layout${createHash("sha256").update(filename).digest("hex").slice(0, 8)}`;
require.extensions[".css"] = (module, filename) => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : `${scope(filename)}_${String(key)}` }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createPlanGenerationComposition } = require("./composition.ts"), { MarketingPlanGenerationView } = require("./panel.tsx");
const { PLAN_GENERATION_DETAIL_SAMPLE: original } = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts");
const plan = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts").MARKETING_PLAN_DETAIL_SAMPLE;
const scenario = process.argv[3] ?? "queued", detail = structuredClone(original);
if (!["queued", "succeeded", "unknown", "plan", "publication"].includes(scenario)) throw new Error("Unknown layout scenario");
detail.generation.runId = "static-original-run";
if (scenario === "succeeded") {
  detail.generation.status = "succeeded"; detail.generation.resultRevision = 1;
  detail.versions = [{ revision: 1, text: "模块化设备，让生产配置更灵活\n\n面向欧洲市场，介绍模块化设备的产品特点与应用方向。具体配置、交付周期与适用条件，请联系团队确认。\n\n欢迎了解产品资料，与我们讨论您的生产需求。", origin: "generated",
    actorMemberId: plan.versions[0].actorMemberId, runId: detail.generation.runId, promptVersion: detail.generation.promptVersion, createdAt: detail.generation.updatedAt }];
}
if (scenario === "unknown") { detail.generation.status = "failed"; detail.generation.errorCode = "MODEL_FAILED"; detail.generation.outcomeUncertain = true; }
const page = { items: [{ ...detail.generation, planBinding: detail.planBinding }], total: 1, page: 1, pageSize: 20 };
const task = { id: detail.generation.recordId, enterpriseId: detail.generation.enterpriseId, ownerMemberId: plan.versions[0].actorMemberId,
  revision: detail.generation.sourceRevision, draft: { enterpriseId: detail.generation.enterpriseId, product: "合成模块化设备", markets: ["欧洲"],
    countries: ["德国"], languages: ["中文"], goal: "推广产品与品牌" }, step: 3, synthetic: true, createdAt: detail.generation.createdAt, updatedAt: detail.generation.updatedAt };
const unavailable = async () => { throw new Error("Static layout check cannot mutate or export"); };
const api = { list: async () => page, detail: async () => detail, submitFromPlan: unavailable, refresh: unavailable, save: unavailable, exportVersion: unavailable };
const props = { api, task, sessionKey: "static-contract-layout", enterprise: { id: task.enterpriseId, name: "合成企业", canEdit: true, canExport: false },
  selection: { plan: plan.plan, version: plan.versions[0] }, sourceDirty: false, sourceBusy: false, planDirty: false, planBusy: false };
const { controller } = createPlanGenerationComposition({ api, task, context: props, canOperate: true, canExport: false });
await controller.start();
let body = renderToStaticMarkup(React.createElement(MarketingPlanGenerationView, { props, state: controller.getSnapshot(), controller }));
const sheets = ["../marketing-workbench/marketing-workbench.module.css", "./panel.module.css", "../ai-progress/ai-progress.module.css"];
if (scenario === "plan") {
  const { MarketingPlanView } = require("../marketing-plan/panel.tsx"), { createMarketingPlanController } = require("../marketing-plan/state.ts");
  const samples = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts");
  const planProps = { ...props, rights: { canView: true, canOperate: true, canExport: false, canExecute: true, canReadRun: true },
    api: { list: async () => samples.MARKETING_PLAN_PAGE_SAMPLE, detail: async () => plan, sourceCandidates: async () => samples.MARKETING_PLAN_SOURCES_SAMPLE } };
  const planController = createMarketingPlanController(planProps); await planController.start();
  body = renderToStaticMarkup(React.createElement(MarketingPlanView, { props: planProps, state: planController.getSnapshot(), controller: planController }));
  sheets.push("../marketing-plan/plan.module.css");
}
if (scenario === "publication") {
  const { CampaignPublicationPanelView } = require("../campaign-publication/campaign-publication-panel.tsx"), { createPublicationController } = require("../campaign-publication/state.ts");
  const template = { heading: "了解模块化设备，为生产寻找新可能", body: "我们为有设备配置需求的团队提供产品资料与沟通支持。\n\n请留下您的联系方式，我们会根据您的需求介绍相关产品。具体配置与合作条件以双方确认为准。", ctaText: "留下需求，获取产品资料" };
  const review = { id: "static-review", enterpriseId: task.enterpriseId, campaignId: "static-campaign", campaignRevision: 1, template, synthetic: true, current: true, status: "approved" };
  const publicationApi = { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }), reviews: async () => ({ items: [review], total: 1, page: 1, pageSize: 20 }), publish: unavailable, withdraw: unavailable, detail: unavailable };
  const publication = createPublicationController({ api: publicationApi, enterpriseId: task.enterpriseId, canView: true, canOperate: true }); await publication.start(); publication.selectReview(review.id);
  body = renderToStaticMarkup(React.createElement(CampaignPublicationPanelView, { props: { api: publicationApi, enterprise: { id: task.enterpriseId, name: "合成企业", synthetic: true }, permissions: { view: true, operate: true }, sessionKey: "static-contract-layout" }, state: publication.getSnapshot(), controller: publication }));
  sheets.push("../campaign-publication/styles.module.css");
}
const css = sheets.map(path => {
  const filename = fileURLToPath(new URL(path, import.meta.url));
  return readFileSync(filename, "utf8").replace(/\.([A-Za-z_][A-Za-z0-9_-]*)/g, (_match, name) => `.${scope(filename)}_${name}`);
}).join("\n");
const workbenchClass = `${scope(fileURLToPath(new URL("../marketing-workbench/marketing-workbench.module.css", import.meta.url)))}_workbench`;
const output = process.argv[2];
if (!output?.startsWith("/")) throw new Error("Pass an absolute output HTML path for static layout evidence");
writeFileSync(output, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B34 marketing layout: ${scenario}</title><style>body{margin:0;background:#f4f7fb;font:14px system-ui,sans-serif}main{max-width:1360px;margin:auto;padding:24px}.fixtureNotice{padding:12px;background:#fff6dc;margin-bottom:16px;line-height:1.6}@media(max-width:640px){main{padding:12px}}${css}</style><body class="${workbenchClass}"><main><p class="fixtureNotice">B34 静态布局 · ${scenario} · 合成数据，不代表真实生成、审核或发布验收</p>${body}</main></body></html>`);
console.log(output);
