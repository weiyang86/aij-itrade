/** Static SSR layout evidence using actual production producer data, never native runtime acceptance. */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createPlanGenerationComposition } = require("./composition.ts"), { MarketingPlanGenerationView } = require("./panel.tsx");
const { PLAN_GENERATION_DETAIL_SAMPLE: detail, PLAN_GENERATION_PAGE_SAMPLE: page } = require("../../../../../api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts");
const plan = require("../../../../../api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts").MARKETING_PLAN_DETAIL_SAMPLE;
const task = { id: detail.generation.recordId, enterpriseId: detail.generation.enterpriseId, ownerMemberId: plan.versions[0].actorMemberId,
  revision: detail.generation.sourceRevision, draft: { enterpriseId: detail.generation.enterpriseId, product: "合成模块化设备", markets: ["欧洲"],
    countries: ["德国"], languages: ["中文"], goal: "推广产品与品牌" }, step: 3, synthetic: true, createdAt: detail.generation.createdAt, updatedAt: detail.generation.updatedAt };
const unavailable = async () => { throw new Error("Static layout check cannot mutate or export"); };
const api = { list: async () => page, detail: async () => detail, submitFromPlan: unavailable, refresh: unavailable, save: unavailable, exportVersion: unavailable };
const props = { api, task, sessionKey: "static-contract-layout", enterprise: { id: task.enterpriseId, name: "合成企业", canEdit: true, canExport: false },
  selection: { plan: plan.plan, version: plan.versions[0] }, sourceDirty: false, sourceBusy: false, planDirty: false, planBusy: false };
const { controller } = createPlanGenerationComposition({ api, task, context: props, canOperate: true, canExport: false });
await controller.start();
const body = renderToStaticMarkup(React.createElement(MarketingPlanGenerationView, { props, state: controller.getSnapshot(), controller }));
const css = ["../marketing-workbench/marketing-workbench.module.css", "./panel.module.css"].map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
const output = process.argv[2];
if (!output?.startsWith("/")) throw new Error("Pass an absolute output HTML path for static layout evidence");
writeFileSync(output, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B21-B static contract layout</title><style>body{margin:0;background:#f4f7fb;font:14px system-ui,sans-serif}main{max-width:1360px;margin:auto;padding:24px}.fixtureNotice{padding:12px;background:#fff6dc;margin-bottom:16px;line-height:1.6}@media(max-width:640px){main{padding:12px}}${css}</style><body class="workbench"><main><p class="fixtureNotice">B21-B 静态契约布局检查 · 合成排队请求 · 不代表真实生成或产品验收</p>${body}</main></body></html>`);
console.log(output);
