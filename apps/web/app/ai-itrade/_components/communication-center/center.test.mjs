import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
const require=createRequire(import.meta.url);
require('ts-node').register({project:fileURLToPath(new URL('../cross-border-communication/tsconfig.json',import.meta.url)),transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node',jsx:'react-jsx'}});
require.extensions['.css']=module=>{module.exports=new Proxy({},{get:(_t,k)=>k==='__esModule'?false:String(k)});};
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const {CommunicationCenterView}=require('./panel.tsx'),{createCommunicationSettingsStore,replyLanguage}=require('./state.ts');
const {createCommunicationSettingsApi}=require('./api.ts'),{SideEffectFence}=require('../../_host/side-effect-fence.ts');
const {defaultCommunicationSettings,clientCommunicationSettings}=require('./contract.ts');
const {createCommunicationAdminStore}=require('../../../admin/plugins/ai-itrade/_components/communication-settings/state.ts');
const {createCommunicationController}=require('../cross-border-communication/state.ts');
const snapshot=()=>({settings:defaultCommunicationSettings(),version:0,source:'default',updatedAt:null,auditLogId:null,canEdit:true,capabilities:{mode:'local-inquiry',externalSend:false,automaticTranslation:false,modelReply:false,unread:false,following:false}});
const client=()=>clientCommunicationSettings(snapshot(),'zh');
test('late configuration response and denial cannot restore old enterprise or invalidate newer fence',async()=>{
 let resolve,denied=0;const api={read:()=>new Promise(r=>{resolve=r;})},store=createCommunicationSettingsStore(api,'A');const pending=store.read();store.dispose();resolve(client());await pending;assert.equal(store.getSnapshot().value,null);
 const fence=new SideEffectFence();fence.activate();let reject;const adapter=createCommunicationSettingsApi(()=>new Promise((_r,j)=>{reject=j;}),fence,()=>denied++);const call=adapter.read('A');const rejected=assert.rejects(call);fence.invalidate();reject({status:403});await rejected;assert.equal(denied,0);
});
test('production client projection determines defaults while operator language choice remains explicit',()=>{const c=client();assert.equal(replyLanguage(c,'th'),'th');c.replyMode='project-default';assert.equal(replyLanguage(c,'vi'),'zh');});
test('actual Admin store keeps CAS conflict input, requires reread and explicit acknowledgement',async()=>{
 let current=snapshot(),conflict=true;const store=createCommunicationAdminStore({read:async()=>current,save:async input=>{if(conflict)throw {status:409};return current={...current,settings:input.settings,version:2,source:'saved',updatedAt:'2026-12-02T12:00:00.000Z',auditLogId:'audit-2'};}},true);
 await store.read();store.edit({...current.settings,templates:{...current.settings.templates,zh:'人工配置合成回复'}});await store.save();assert.equal(store.getSnapshot().draft.templates.zh,'人工配置合成回复');store.acceptLatest();assert.equal(store.getSnapshot().conflict,true);
 current={...current,version:1,source:'saved',updatedAt:'2026-12-02T11:00:00.000Z',auditLogId:'audit-1'};await store.read();store.acceptLatest();conflict=false;await store.save();assert.equal(store.getSnapshot().snapshot.version,2);assert.equal(store.getSnapshot().dirty,false);
});
test('Admin Strict Mode lifecycle resumes the same identity while a disposed late read stays cancelled',async()=>{
 const resolvers=[];const store=createCommunicationAdminStore({read:()=>new Promise(r=>resolvers.push(r)),save:async()=>snapshot()},true);
 const old=store.read();store.dispose();store.resume();const fresh=store.read();resolvers[1](snapshot());await fresh;
 resolvers[0]({...snapshot(),version:1,source:'saved',updatedAt:'2026-12-02T12:00:00.000Z',auditLogId:'old-audit'});await old;
 assert.equal(store.getSnapshot().snapshot.version,0);assert.equal(store.getSnapshot().loading,false);
});
test('real React three-pane composition consumes original Lead owner and template producer without fake sent/unread state',async()=>{
 const at='2026-12-02T11:00:00.000Z',lead={id:'lead-A',enterpriseId:'A',publicationId:'pub-A',campaignId:'campaign-A',sourceRecordId:'task-A',contactName:'合成联系人',email:'synthetic@example.invalid',company:'合成公司',phone:'',message:'真实原询盘 & 内容',consent:true,consentAt:at,status:'new',note:'',revision:1,synthetic:true,createdAt:at,updatedAt:at};
 const api={list:async()=>({items:[lead],total:25,page:1,pageSize:20}),detail:async()=>({lead,changes:[]}),update:async()=>{throw {status:409};},export:async()=>{throw Error('original route only');}};
 const controller=createCommunicationController({api,enterpriseId:'A',permissions:{view:true,operate:true,export:false}});await controller.start();const settingsStore=createCommunicationSettingsStore({read:async()=>client()},'A');await settingsStore.read();
 const props={api,settingsApi:{read:async()=>client()},enterprise:{id:'A',name:'合成企业',synthetic:true},sessionKey:'s',permissions:{view:true,operate:true,export:false}};
 const render=patch=>renderToStaticMarkup(React.createElement(CommunicationCenterView,{props:{...props,...patch},state:controller.getSnapshot(),controller,configuration:settingsStore.getSnapshot(),settingsStore}));
  const html=render();for(const text of ['询盘收件箱','询盘与回复工作区','联系人与来源','后台预设模板','真实原询盘 &amp; 内容','Telegram','WhatsApp','企业微信','未接入','保存草稿与跟进'])assert.ok(html.includes(text),text);assert.doesNotMatch(html,/已发送|已读|未读数|dangerouslySetInnerHTML|待收发接入|渠道对接配置/);
  controller.edit('note','保留人工输入');await controller.save();assert.match(render(),/保留人工输入/);assert.match(render(),/版本需确认/);
  const readonly=render({permissions:{view:true,operate:false,export:false}});assert.match(readonly,/textarea[^>]*disabled=""/);
  const denied=render({permissions:{view:false,operate:false,export:false}});assert.doesNotMatch(denied,/synthetic@example.invalid|真实原询盘/);
  const withConnections=render({channelConnectionsApi:{read:async()=>{throw new Error('dialog only');},save:async()=>{throw new Error('dialog only');}}});
  assert.match(withConnections,/>配置</);assert.doesNotMatch(withConnections,/渠道对接配置|Bot Token|待收发接入/);
});
