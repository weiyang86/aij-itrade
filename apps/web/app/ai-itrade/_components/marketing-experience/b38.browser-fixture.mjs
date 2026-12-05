// Focused synthetic browser evidence. No credentials, HTTP API, model or real persistence.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), webpack = require("webpack");
const root = fileURLToPath(new URL("../../../../../../", import.meta.url));
require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node" } });
// Serialize the producer fixture in Node; its serializer depends on server-only packages.
const copySample = require(resolve(root, "apps/api/src/plugins/ai-itrade/marketing-plan-generation/contract-sample.ts")).PLAN_GENERATION_DETAIL_SAMPLE;
const output = resolve(root, ".artifacts/b38-marketing-tabs");
mkdirSync(output, { recursive: true });
writeFileSync(resolve(output, "loader.cjs"), `const ts = require(${JSON.stringify(require.resolve("typescript"))});
module.exports = function(source) {
  if (this.resourcePath.endsWith('.css')) {
    const prefix = 'fixture_' + require('node:crypto').createHash('sha256').update(this.resourcePath).digest('hex').slice(0, 8) + '_';
    const css = source.replace(/\\.([A-Za-z_][A-Za-z0-9_-]*)/g, (_, name) => '.' + prefix + name);
    return 'const style=document.createElement("style");style.textContent=' + JSON.stringify(css) + ';document.head.append(style);module.exports=new Proxy({},{get:(_,key)=>key==="__esModule"?false:' + JSON.stringify(prefix) + '+String(key)});';
  }
  return ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
};`);
const component = path => JSON.stringify(resolve(root, "apps/web/app/ai-itrade/_components", path));
writeFileSync(resolve(output, "entry.js"), `
const React = require('react'), {createRoot} = require('react-dom/client');
const {MarketingPlanTabs} = require(${component("marketing-experience/plan-tabs.tsx")});
const {MarketingConversation} = require(${component("marketing-experience/conversation.tsx")});
const {MarketingPlanPanel} = require(${component("marketing-plan/panel.tsx")});
const {MarketingWorkbench} = require(${component("marketing-workbench/marketing-workbench.tsx")});
const {MarketingPlanGenerationView} = require(${component("marketing-plan-generation/panel.tsx")});
const samples = require(${JSON.stringify(resolve(root, "apps/api/src/plugins/ai-itrade/marketing-plan/contract-sample.ts"))});
const copy = ${JSON.stringify(copySample)};
const h = React.createElement, detail = samples.MARKETING_PLAN_DETAIL_SAMPLE;
const calls = []; window.b38 = { calls };
const draft = {enterpriseId:detail.plan.enterpriseId, product:'合成模块化生产设备', markets:['欧洲'], countries:['德国'], languages:['中文'], goal:'获取潜在客户询盘', outputMode:'content',
  brief:{version:'marketing-brief/v1', audience:'欧洲设备经销商', sellingPoints:'模块化配置，具体条件待核实。', channels:['wechat'], conversation:[]}};
const task = {id:detail.plan.recordId, enterpriseId:draft.enterpriseId, revision:detail.plan.sourceRevision, draft, step:2, versions:[]};
const enterprise = {id:draft.enterpriseId, name:'合成企业 · 无真实服务', canEdit:true, canExport:true};
const api = {list:async()=>{calls.push('list');return structuredClone(samples.MARKETING_PLAN_PAGE_SAMPLE)},
  sourceCandidates:async()=>{calls.push('sources');return structuredClone(samples.MARKETING_PLAN_SOURCES_SAMPLE)},
  detail:async()=>{calls.push('detail');return structuredClone(detail)}};
const reject = name => () => {calls.push(name);throw new Error('Synthetic fixture forbids '+name)};
Object.assign(api, {submit:reject('generate'), save:reject('save-plan'), refresh:reject('refresh-run'), exportVersion:reject('export')});
function App() {
  const [active,setActive] = React.useState('answers'), [input,setInput] = React.useState(draft), [step,setStep] = React.useState(new URLSearchParams(location.search).get('scenario')==='results'?3:2);
  const selection = React.useCallback((value, interaction)=>{window.b38.selection=value;window.b38.interaction=interaction},[]);
  const navigation = {id:'synthetic-plan', active, onChange:setActive};
  const dirty = JSON.stringify(input)!==JSON.stringify(draft);
  Object.assign(window.b38,{active,input,step});
  const stage = h(React.Fragment,null,h(MarketingPlanTabs,{navigation}),
    h(MarketingConversation,{draft:input,disabled:false,saved:!dirty,saving:false,onChange:setInput,onSave:reject('save-brief'),onEditBasics:()=>setStep(1),navigation}),
    h(MarketingPlanPanel,{api,sessionKey:'synthetic-session',enterprise,task,rights:{canView:true,canOperate:true,canExecute:true,canExport:true,canReadRun:true},
      sourceDirty:dirty,navigation,onSelectionChange:selection}));
  const generation = {...copy.generation,status:'succeeded',resultRevision:1,runId:'synthetic-run'};
  const version = {revision:1,text:'模块化配置，为生产带来更多可能。\\n\\n与团队讨论适合您的产品配置，具体条件请核实后确认。',origin:'generated',createdAt:generation.updatedAt,
    runId:generation.runId,promptVersion:generation.promptVersion,actorMemberId:detail.versions[0].actorMemberId};
  const state = {page:{items:[generation],total:1,page:1,pageSize:20},detail:{...copy,generation,versions:[version]},selectedRevision:1,editor:version.text,
    language:'中文',dirty:false,pending:null,pendingSelection:null,listStatus:'ready',error:null,notice:null,uncertainRequest:false,conflict:false};
  const contentStage = h(MarketingPlanGenerationView,{props:{api:{},task,enterprise,sessionKey:'synthetic-session',selection:null,sourceDirty:false,planDirty:false},
    state,controller:new Proxy({},{get:(_,name)=>reject(String(name))})});
  return h(MarketingWorkbench,{enterprises:[enterprise],status:'ready',draft:input,step,task,selectedVersionId:null,
    onDraftChange:setInput,onStepChange:setStep,planStage:stage,contentStage,planReviewActive:active==='review',onOpenPlan:()=>setStep(2),persistence:{saving:false,revision:task.revision,onSave:reject('save-task')}});
}
createRoot(document.getElementById('root')).render(h(App));
`);
await new Promise((yes, no) => webpack({ mode: "development", devtool: false, entry: resolve(output, "entry.js"),
  plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
  output: { path: output, filename: "bundle.js" }, resolve: { extensions: [".ts", ".tsx", ".js", ".json"] },
  module: { rules: [{ test: /\.(?:tsx?|css)$/, use: resolve(output, "loader.cjs") }] },
  stats: "errors-warnings" }, (error, result) => {
  if (error || result.hasErrors()) no(error ?? new Error(result.toString("errors-warnings"))); else yes();
}));
writeFileSync(resolve(output, "index.html"), `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B38 synthetic marketing tabs</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f4f7fb;font:14px system-ui,sans-serif}main{max-width:1260px;margin:auto;padding:24px}.fixtureNotice{background:#fff6dc;color:#725e25;padding:12px 16px;font-size:12px;border-radius:8px;line-height:1.7}@media(max-width:640px){main{padding:16px}}</style>
<main><p class="fixtureNotice">B38 合成布局与交互证据 · 使用原组件，非真实会话、模型、保存、导出或发布验收。</p><div id="root"></div></main><script>window.addEventListener('error',event=>{document.getElementById('root').textContent=event.message})</script><script src="bundle.js"></script></html>`);
console.log(resolve(output, "index.html"));
