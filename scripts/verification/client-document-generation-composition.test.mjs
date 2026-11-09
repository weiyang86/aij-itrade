// Actual composition/controllers/SDK with synthetic transport; not browser or PG evidence.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import * as sdk from '../../packages/sdk/dist/index.mjs';
function load(path) {
 const out={},local=createRequire(resolve(path));const source=ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 new Function('require','exports',source)(name=>name==='@aij/sdk'?sdk:name==='@aij/ui'?{PageHeading:()=>null}:name==='./admin-api'?{adminTheme:{}}:
  name.endsWith('-panel')?{ClientDocumentExportPanel:()=>null,ClientDocumentVersionRestorePanel:()=>null,ClientDocumentSectionsPanel:()=>null,ClientDocumentGenerationPanel:()=>null,ClientDocumentGenerationApplicationPanel:()=>null,browserDocumentDownloads:{createObjectURL:()=> 'owned-unit-url',revokeObjectURL:()=>{},download:()=>{}}}:
  ['./client-document-generation-access','./client-document-generation-browser'].includes(name)?load('apps/web/app/components/'+name.slice(2)+'.ts'):local(name),out);return out;
}
const {createDocumentComposition}=load('apps/web/app/components/client-document-manager.tsx');
const id='12345678-1234-4234-8234-123456789abc',agentId='22345678-1234-4234-8234-123456789abc',at='2026-11-08T00:00:00.000Z';
const hash=text=>createHash('sha256').update(text).digest('hex');
const permissions=['workspace.documents.read','workspace.documents.manage','workspace.documents.export','workspace.ai.read','workspace.ai.assets.read','workspace.ai.execute'].sort();
const scope={memberId:'member-a',workspaceId:'space-a',roleId:'role-a',roleCode:'OWNER',sessionKey:'a'.repeat(64),permissions,validationKey:JSON.stringify(['role-a','OWNER',permissions])};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await tick();}assert.fail('composition condition not reached');}
function fixture(t,body='# One\r\nOld source.\r\n## Two\r\nTail.\r\n'){
 let head={id,code:'document-a',name:'PRIVATE_DOCUMENT_NAME',body,revision:2,createdAt:at,updatedAt:at},lost=false,held=null;
 let currentScope=scope,serverPermissions=permissions,runOrigin=null,runKey=null,completed=false,heldRun=null;
 const output='# One\r\nGENERATED_SECTION\r\n',expiresAt=new Date(Date.now()+600000).toISOString();
 const run=()=>({origin:runOrigin,run:{id:'composition-run',agentCode:'personal:'+agentId,status:completed?'succeeded':'queued',output:completed?output:null,
  failureCode:null,estimatedCostNanos:'123',budgetStatus:completed?'settled':'reserved',imageAssetId:null,createdAt:at,expiresAt}});
 const calls=[],data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const index=()=>{const end=head.body.indexOf('## Two');return {format:'aij-plain-sections-v1',documentId:id,revision:head.revision,bodySha256:hash(head.body),bodyLength:head.body.length,bodyByteLength:Buffer.byteLength(head.body),sections:(end<0?[{id:'section-0',index:0,title:'One',level:1,start:0,end:head.body.length}]:[{id:'section-0',index:0,title:'One',level:1,start:0,end},{id:'section-1',index:1,title:'Two',level:2,start:end,end:head.body.length}])};};
 const request=async(path,options={})=>{
  calls.push({path,method:options.method??'GET'});
  if(path==='/client/auth/me')return {id:scope.memberId,email:null,nickname:'Synthetic'};
  if(path==='/client/workspaces/context')return {workspaceId:currentScope.workspaceId,workspaceCode:'synthetic',workspaceName:'Synthetic',roleId:currentScope.roleId,roleCode:currentScope.roleCode,sessionGeneration:currentScope.sessionKey,permissions:serverPermissions};
  if(path.includes('/document-exports/capability'))return {configured:true,canExport:true,reason:'ready'};
  if(path==='/client/document-exports'&&options.method==='POST')throw new sdk.ClientRequestFailure(503);
  if(path.includes('/sections?'))return index();
  if(path.endsWith('/versions?limit=10'))return {items:[{documentId:id,revision:1,name:head.name,createdAt:at}],nextCursor:null};
  if(path.endsWith('/versions/1'))return {documentId:id,revision:1,name:head.name,body:'# One\r\nOld historical.\r\n',createdAt:at};
  if(path==='/client/documents/'+id){if(options.method==='PATCH'){const input=JSON.parse(options.body);head={...head,name:input.name,body:input.body,revision:head.revision+1};if(lost)throw new sdk.ClientRequestFailure(503);}return {...head};}
  if(path.startsWith('/client/ai/personal-agents?'))return {items:[{id:agentId,revision:1,name:'Unit Agent'}],nextCursor:null};
  if(path==='/client/ai/personal-agents/'+agentId+'/versions?limit=1')return {items:[{id:'version-1',agentId,revision:1,modelCode:'text-model',modelRevision:1,catalogVersion:1}],nextCursor:null};
  if(path.endsWith('/publication'))return {agentId,revision:1,publishedRevision:1,publicationVersion:1,published:true,dependencyReadiness:{ready:true,reason:'ready'}};
  if(path.endsWith('/model-options'))return {catalogVersion:1,items:[{code:'text-model',revision:1,name:'Text',capability:'text'}]};
  if(path.includes('/run-preview?'))return {personalAgentId:agentId,revision:1,capability:'text',outputFormat:'text',modelCode:'text-model',modelRevision:1,catalogVersion:1,inputFields:['source','instruction']};
  if(path==='/client/ai/personal-agents/'+agentId)return {id:agentId,revision:1,name:'Unit Agent',enabled:true,outputFormat:'text',inputFields:['source','instruction'],modelCode:'text-model',modelRevision:1,catalogVersion:1};
  if(path==='/client/ai/document-generations/preview'){
   if(held)await held.promise;
   const input=JSON.parse(options.body),section=index().sections.find(s=>s.id===input.sectionId);
   const result={origin:{format:'aij-document-generation-v1',document:{format:'aij-document-section-source-v1',indexFormat:'aij-plain-sections-v1',documentId:id,revision:head.revision,bodySha256:hash(head.body),sectionId:section.id,start:section.start,end:section.end,sectionSha256:hash(head.body.slice(section.start,section.end))},agentId,agentVersionId:'version-1',agentRevision:1,agentPublicationEpoch:1,catalogVersion:1,modelCode:'text-model',modelRevision:1,instructionSha256:hash(input.instruction),inputSha256:'e'.repeat(64),maximumEstimatedCostNanos:'123'},inputFields:['source','instruction'],modelExecutionConfigured:true};
   runOrigin=result.origin;return result;
  }
  if(path==='/client/ai/document-generations'&&options.method==='POST'){const input=JSON.parse(options.body);assert.deepEqual(input.origin,runOrigin);runKey=input.idempotencyKey;return run();}
  if(path==='/client/ai/document-generation-requests/'+runKey){const value=run().run;return {origin:runOrigin,documentCurrent:head.revision===runOrigin.document.revision,
   request:{id:value.id,agentCode:value.agentCode,status:value.status,budgetStatus:value.budgetStatus,createdAt:value.createdAt,expiresAt:value.expiresAt,contentAvailable:completed}};}
  if(path==='/client/ai/document-generation-runs/composition-run'){if(heldRun)await heldRun;return run();}
  assert.fail('Unexpected unit transport '+path);
 };
 const composition=createDocumentComposition({api:sdk.createPersonalDocumentsClient(request),request,isActive:()=>true,journalStorage:()=>storage,withRecoveryLock:(name,fn)=>navigator.locks.request(name,{mode:'exclusive'},fn)});
 const open=async()=>{composition.manager.setScope(currentScope);await composition.manager.open(id);composition.manager.viewSaved();await composition.sections.load();await composition.sections.select('section-0');};
 t.after(()=>composition.dispose());
 return {...composition,calls,open,output,head:()=>({...head}),journalValues:()=>[...data.values()],complete:()=>{completed=true;},
  permissions(next){serverPermissions=[...next].sort();currentScope={...scope,permissions:serverPermissions,validationKey:JSON.stringify([scope.roleId,scope.roleCode,serverPermissions])};composition.manager.setScope(currentScope);},
  revokeOnServer(permission){serverPermissions=serverPermissions.filter(p=>p!==permission);},
  holdRun(){let release;heldRun=new Promise(resolve=>{release=resolve;});return()=>{heldRun=null;release();};},
  lost:()=>{lost=true;},hold:()=>{let release;const promise=new Promise(resolve=>{release=resolve;});held={promise};return release;},source:()=>composition.generation.getSnapshot().source};
}
async function generated(f){
 await f.open();await until(f.source);await f.generation.loadAgents(false);await f.generation.selectAgent(agentId);f.generation.setInstruction('Keep complete source.');
 await f.generation.preview();await f.generation.requestConfirmation();f.generation.setAcknowledged(true);await f.generation.confirmSubmit();
 f.complete();await f.generation.recover();await f.generation.readResult();assert.equal(f.generation.getSnapshot().run?.run.output,f.output);
}
test('one stable composition prepares a full saved source locally with zero generation network and fences late hashing after conceal',async t=>{
 const f=fixture(t);await f.open();await until(f.source);assert.equal(f.source().text,'# One\r\nOld source.\r\n');assert.equal(f.calls.some(c=>c.path.includes('/document-generation')),false);
 const generation=f.generation,exportStore=f.exportStore;f.conceal();await tick();assert.equal(f.source(),null);assert.equal(f.generation,generation);assert.equal(f.exportStore,exportStore);assert.equal(f.manager.getSnapshot().body,'');
 await f.open();f.conceal();await tick();assert.equal(f.generation.getSnapshot().contextKey,null);assert.equal(f.source(),null);
});
test('manual section draft and full document editing remove generation scope without overwriting either draft',async t=>{
 const f=fixture(t);await f.open();await until(f.source);f.sections.draft('# One\r\nPRIVATE_MANUAL_SECTION\r\n');assert.equal(f.source(),null);assert.equal(f.sections.getSnapshot().replacement,'# One\r\nPRIVATE_MANUAL_SECTION\r\n');
 f.manager.editAgain();f.manager.draft('body','PRIVATE_FULL_DRAFT');assert.equal(f.source(),null);assert.equal(f.manager.getSnapshot().body,'PRIVATE_FULL_DRAFT');
});
test('original save unknown and restore unknown remain authoritative and cannot be bypassed through new generation',async t=>{
 const f=fixture(t);await f.open();await until(f.source);f.manager.editAgain();f.manager.draft('body','# One\r\nNEW\r\n');f.lost();await f.manager.save();assert.ok(f.manager.getSnapshot().recovery);assert.equal(f.source(),null);f.conceal();f.manager.setScope(scope);assert.ok(f.manager.getSnapshot().recovery);assert.equal(f.source(),null);
 const g=fixture(t);await g.open();await g.restore.loadHistory();await g.restore.selectVersion(1);await g.restore.requestConfirmation();g.lost();await g.restore.confirmRestore();assert.equal(g.restore.getSnapshot().locked,true);assert.equal(g.source(),null);g.conceal();g.manager.setScope(scope);assert.equal(g.restore.getSnapshot().locked,true);assert.equal(g.source(),null);
});
test('the same original export store unknown lock survives conceal and reopen and blocks generation source',async t=>{
 const f=fixture(t);await f.open();await f.exportStore.capability();await until(f.source);const original=f.exportStore;await original.create('pdf');assert.equal(original.getSnapshot().unknown,true);assert.equal(f.source(),null);
 f.conceal();await f.open();assert.equal(f.exportStore,original);assert.equal(original.getSnapshot().unknown,true);assert.equal(f.source(),null);
});
test('generation busy does not invalidate its own pin and blocks original draft/restore/export mutations',async t=>{
 const f=fixture(t);await f.open();await f.exportStore.capability();await until(f.source);await f.generation.loadAgents(false);await f.generation.selectAgent(agentId);f.generation.setInstruction('Keep complete source.');
 const release=f.hold(),operation=f.generation.preview();await until(()=>f.calls.some(c=>c.path==='/client/ai/document-generations/preview'));
 assert.equal(f.generation.getSnapshot().busy,true);assert.ok(f.source());const draft=f.sections.getSnapshot().replacement,calls=f.calls.length;
 f.manager.editAgain();f.sections.draft('MUST_NOT_REPLACE');await f.restore.loadHistory();await f.exportStore.create('pdf');
 assert.equal(f.manager.getSnapshot().editing,false);assert.equal(f.sections.getSnapshot().replacement,draft);assert.equal(f.calls.length,calls);assert.equal(f.exportStore.canCreate(),false);
 release();await operation;assert.equal(f.generation.getSnapshot().issue,'');assert.ok(f.generation.getSnapshot().preview);assert.ok(f.source());
});
test('an oversized complete section never gets a generation pin or truncated source',async t=>{
 const f=fixture(t,'# One\n'+'x'.repeat(2000));await f.open();for(let i=0;i<5;i++)await tick();assert.equal(f.source(),null);assert.equal(f.generation.getSnapshot().allowed.includes('preview'),false);assert.equal(f.calls.some(c=>c.path.includes('/document-generation')),false);
});
test('generated comparison uses the original composition and only explicit parent save sends one PATCH',async t=>{
 const f=fixture(t);await generated(f);const original=f.head(),oldStore=f.exportStore;
 await f.generation.compareResult();assert.equal(f.generation.getSnapshot().application.comparison.body,f.output+'## Two\r\nTail.\r\n');
 await f.generation.requestApplyConfirmation();f.generation.cancelApplyConfirmation();await f.generation.applyComparedResult();
 assert.equal(f.manager.getSnapshot().editing,false);assert.equal(f.head().body,original.body);
 await f.generation.requestApplyConfirmation();const app=f.generation.getSnapshot().application;
 const forged={...app.comparison,memberId:scope.memberId,workspaceId:scope.workspaceId,roleId:scope.roleId,roleCode:scope.roleCode,
  sessionGeneration:scope.sessionKey,permissions,validationKey:scope.validationKey,runId:app.runId,origin:app.origin,outputSha256:app.outputSha256,expiresAt:app.expiresAt};
 assert.equal(f.manager.applyGeneratedDraft(forged),false,'a public store call cannot open the private synchronous receiving window');
 await f.generation.applyComparedResult();assert.equal(f.manager.getSnapshot().body,f.output+'## Two\r\nTail.\r\n');assert.equal(f.manager.getSnapshot().editing,true);
 assert.equal(f.generation.getSnapshot().application,null);assert.deepEqual(f.head(),original);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);
 await f.manager.save();await f.manager.save();assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);assert.equal(f.head().revision,3);
 assert.equal(f.exportStore,oldStore);assert.equal(f.calls.filter(c=>c.method==='POST'&&c.path==='/client/ai/document-generations').length,1);
 assert.equal(f.journalValues().some(value=>value.includes('GENERATED_SECTION')||value.includes('Keep complete source.')),false);
});
test('existing successful results can be compared read-only and applied with manage without ai.execute',async t=>{
 const f=fixture(t);await generated(f);const readOnly=['workspace.documents.read','workspace.ai.read','workspace.ai.assets.read'];
 f.permissions(readOnly);await f.open();await until(f.source);await f.generation.recover();await f.generation.readResult();await f.generation.compareResult();
 assert.ok(f.generation.getSnapshot().application);await f.generation.requestApplyConfirmation();await f.generation.applyComparedResult();assert.equal(f.manager.getSnapshot().editing,false);
 f.permissions([...readOnly,'workspace.documents.manage']);await f.open();await until(f.source);await f.generation.recover();await f.generation.readResult();
 await f.generation.compareResult();await f.generation.requestApplyConfirmation();await f.generation.applyComparedResult();assert.equal(f.manager.getSnapshot().editing,true);
 assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);assert.equal(f.calls.filter(c=>c.method==='POST'&&c.path==='/client/ai/document-generations').length,1);
});
test('original export unknown blocks generated application and original manual mutation across conceal',async t=>{
 const f=fixture(t);await generated(f);await f.generation.compareResult();await f.exportStore.capability();await f.exportStore.create('pdf');
 assert.equal(f.exportStore.getSnapshot().unknown,true);assert.equal(f.generation.getSnapshot().application,null);f.manager.editAgain();assert.equal(f.manager.getSnapshot().editing,false);
 await f.generation.applyComparedResult();assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);const store=f.exportStore;f.conceal();await f.open();
 assert.equal(f.exportStore,store);assert.equal(store.getSnapshot().unknown,true);assert.equal(f.source(),null);
});
test('late generated application read cannot revive after original conceal or current server grant revocation',async t=>{
 for(const mutation of ['conceal','revoke']){
  const f=fixture(t);await generated(f);await f.generation.compareResult();const before=f.calls.filter(c=>c.path.includes('/document-generation-runs/')).length,release=f.holdRun();
  const operation=f.generation.requestApplyConfirmation();await until(()=>f.calls.filter(c=>c.path.includes('/document-generation-runs/')).length>before);
  if(mutation==='conceal')f.conceal();else f.revokeOnServer('workspace.documents.manage');release();await operation;
  assert.equal(f.generation.getSnapshot().application,null);assert.equal(f.manager.getSnapshot().body,'');assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);
 }
});
