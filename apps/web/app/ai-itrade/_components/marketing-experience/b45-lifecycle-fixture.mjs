// Component-only lifecycle/layout evidence; no credentials, HTTP services, models or persistence.
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), { webpack } = require("next/dist/compiled/webpack/webpack");
const repository = fileURLToPath(new URL("../../../../../../", import.meta.url));
const output = mkdtempSync(resolve(tmpdir(), "it-067-c-lifecycle-"));
const component = path => JSON.stringify(resolve(repository, "apps/web/app/ai-itrade/_components", path));
writeFileSync(resolve(output, "entry.js"), `
const React = require('react'), {createRoot} = require('react-dom/client');
const {BusinessLocaleProvider} = require(${component("business-locale/context.tsx")});
const {MarketingTasksPanel} = require(${component("marketing-workbench/marketing-tasks-panel.tsx")});
const {TradeDocumentsPanel} = require(${component("trade-workbench/trade-documents-panel.tsx")});
const h = React.createElement, calls = [];
const time='2026-12-05T00:00:00Z', enterprise={id:'enterprise-A',name:'合成企业 · 组件验证',canEdit:true,canExport:true};
const draft={enterpriseId:enterprise.id,product:'未保存产品原文',markets:['东南亚'],countries:['越南'],languages:['中文'],goal:'获取潜在客户询盘',outputMode:'content'};
const task={id:'task-A',enterpriseId:enterprise.id,ownerMemberId:'member-A',revision:1,draft,step:1,synthetic:true,createdAt:time,updatedAt:time};
const tradeDraft={documentType:'contract',text:'未保存贸易原文',fields:[]};
const documentValue={id:'doc-A',enterpriseId:enterprise.id,ownerMemberId:'member-A',revision:1,sourceMode:'text',file:null,draft:tradeDraft,step:1,synthetic:true,createdAt:time,updatedAt:time};
const read=(name,value)=>async()=>{calls.push(name);return structuredClone(value)};
const reject=name=>async()=>{calls.push(name);throw Error('Component fixture forbids '+name)};
const tasks={list:read('task-list',{items:[task],total:1,page:1,pageSize:20}),detail:read('task-detail',task),versions:read('task-versions',[{revision:1,draft,step:1,createdAt:time,actorMemberId:'member-A'}]),create:reject('WRITE-task-create'),update:reject('WRITE-task-update'),export:reject('EXPORT-task')};
const documents={list:read('document-list',{items:[documentValue],total:1,page:1,pageSize:20}),read:read('document-read',documentValue),versions:read('document-versions',[]),create:reject('WRITE-document-create'),update:reject('WRITE-document-update'),download:reject('DOWNLOAD-document')};
window.fetch=reject('HTTP');
window.b45={calls,baseline(){this.marketing=document.querySelector('#marketing input[maxlength="70"]');this.trade=document.querySelector('#trade textarea');this.callBaseline=calls.length;return this.inspect()},inspect(){const a=document.querySelector('#marketing input[maxlength="70"]'),b=document.querySelector('#trade textarea');return {locale:document.querySelector('#locale').value,marketingValue:a?.value,tradeValue:b?.value,sameMarketingNode:a===this.marketing,sameTradeNode:b===this.trade,calls:[...calls],extraCalls:calls.slice(this.callBaseline),writes:calls.filter(x=>/WRITE|MODEL|UPLOAD|HTTP/.test(x)),scrollWidth:document.documentElement.scrollWidth,width:innerWidth}}};
function App(){const [locale,setLocale]=React.useState('zh');return h(React.Fragment,null,h('label',null,'Component test language ',h('select',{id:'locale',value:locale,onChange:e=>setLocale(e.target.value)},['zh','en','id','th','vi'].map(value=>h('option',{key:value,value},value)))),h(BusinessLocaleProvider,{locale},h('section',{id:'marketing'},h(MarketingTasksPanel,{api:tasks,sessionKey:'session-A',enterprise,initialTaskId:task.id})),h('section',{id:'trade'},h(TradeDocumentsPanel,{api:documents,sessionKey:'session-A',enterprise,initialRecordId:documentValue.id,permissions:{view:true,operate:true,export:true}}))));}
createRoot(document.getElementById('root')).render(h(App));
`);
await new Promise((yes, no) => webpack({ mode: "development", devtool: false, context: repository,
  entry: resolve(output, "entry.js"), output: { path: output, filename: "bundle.js" },
  resolve: { extensions: [".ts", ".tsx", ".mjs", ".js", ".json"], modules: [resolve(repository, "node_modules")] },
  plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
  module: { rules: [{ test: /\.(?:tsx?|css)$/, exclude: /node_modules/, use: resolve(repository, "apps/web/app/ai-itrade/_components/trade-workbench/workflow.test-loader.cjs") }] },
  stats: "errors-warnings" }, (error, stats) => error || stats.hasErrors() ? no(error ?? new Error(stats.toString("errors-warnings"))) : yes()));
writeFileSync(resolve(output, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IT-067-C component lifecycle check</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f7fb;font:14px system-ui,sans-serif}main{max-width:1260px;margin:auto;padding:16px}#marketing,#trade{margin-top:24px;min-width:0}aside.fixture{padding:12px;background:#fff3cf;color:#70521a}</style><main><aside class="fixture">Synthetic component test only. No real session, HTTP API, model, upload or persistence.</aside><div id="root"></div></main><script src="bundle.js"></script></html>`);
console.log(resolve(output, "index.html"));
