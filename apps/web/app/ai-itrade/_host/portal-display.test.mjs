import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
const require=createRequire(import.meta.url);
require('ts-node').register({project:fileURLToPath(new URL('../_components/personal-preferences/tsconfig.json',import.meta.url)),transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node',jsx:'react-jsx'}});
require.extensions['.css']=module=>{module.exports=new Proxy({},{get:(_t,key)=>key==='__esModule'?false:String(key)});};
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const {ITradeShell}=require('../_components/shell/ITradeShell.tsx'),{shellState}=require('../_components/shell/model.ts');
const {portalText}=require('../_components/personal-preferences/dictionary.ts'),{hiddenPortalNavigationIds}=require('./portal-display.ts');
const data={audience:'client',identity:{id:'synthetic-member',displayName:'合成用户'},project:{id:'project-A',name:'原项目身份'},currentScope:{kind:'workspace',id:'workspace-A',name:'真实授权空间输入',role:'ai-itrade-user',permissions:['workspace.context.read']},
 permissions:['workspace.context.read'],navigationItems:[{id:'marketing',label:'营销任务',href:'/ai-itrade/marketing',permission:'workspace.context.read'},{id:'trade',label:'贸易文档',href:'/ai-itrade/trade-documents',permission:'workspace.context.read'},{id:'settings',label:'个人设置',href:'/ai-itrade/settings',permission:'workspace.context.read'}],plugin:{code:'ai-itrade',configured:true,enabled:true,installation:'enabled'},correlationId:null};
test('display hiding removes only existing navigation links and preserves original direct-route admission',()=>{
 const hidden=hiddenPortalNavigationIds({projectDisplayName:'合成门户',defaultBusinessLanguage:'zh',hiddenClientModules:['marketing-tasks','enterprise-knowledge']});
 const props={data,loading:false,error:null,activeHref:'/ai-itrade/marketing',hiddenNavigationIds:hidden};
 assert.equal(shellState(props).kind,'ready');const markup=renderToStaticMarkup(React.createElement(ITradeShell,props));
 assert.equal(markup.includes('href="/ai-itrade/marketing"'),false);assert.equal(markup.includes('href="/ai-itrade/settings"'),true);
 assert.equal(data.navigationItems.length,3);assert.deepEqual(data.permissions,['workspace.context.read']);
});
test('actual portal shell localizes five navigation/topbar languages and applies only a display override',()=>{
 for(const locale of ['zh','en','id','th','vi']){
  const markup=renderToStaticMarkup(React.createElement(ITradeShell,{data,loading:false,error:null,activeHref:'/ai-itrade/settings',locale,portalDisplayName:'合成门户覆盖'}));
  assert.ok(markup.includes(portalText(locale,'nav.settings')));assert.ok(markup.includes(portalText(locale,'shell.searchPlaceholder')));assert.ok(markup.includes('合成门户覆盖'));
 }
 assert.equal(data.project.name,'原项目身份');assert.equal(data.project.id,'project-A');
});

test('old system fixture branding is replaced while customer configuration and source identity stay intact',()=>{
 const markup=renderToStaticMarkup(React.createElement(ITradeShell,{data,loading:false,error:null,activeHref:'/ai-itrade/settings',portalDisplayName:'AI-iTrade 合成验收门户'}));
 assert.ok(!markup.includes('合成验收门户'));assert.ok(markup.includes('国际数字贸易智能平台'));
 const customer=renderToStaticMarkup(React.createElement(ITradeShell,{data,loading:false,error:null,activeHref:'/ai-itrade/settings',portalDisplayName:'青川国际贸易'}));
 assert.ok(customer.includes('青川国际贸易'));assert.equal(data.project.name,'原项目身份');
});

test("hiding the trade module also hides its PDF entry without changing authorization",()=>{
 const hidden=hiddenPortalNavigationIds({hiddenClientModules:["trade-documents"]});
 assert.deepEqual(hidden,["pdf-knowledge","trade","trade-pdf"]);assert.deepEqual(data.permissions,["workspace.context.read"]);
});

test("hiding the marketing menu also hides its website builder entry", () => {
 const hidden = hiddenPortalNavigationIds({ hiddenClientModules: ["marketing-tasks"] });
 assert.deepEqual(hidden, ["pdf-knowledge", "marketing", "website-builder"]);
});
