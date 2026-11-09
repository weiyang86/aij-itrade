// Root-only real API/Auth/PG/SDK/runtime and original composition. No browser/native claim.
// Only the counted model provider is synthetic loopback; no vendor or paid execution.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import ts from 'typescript';
import * as sdk from '../../packages/sdk/dist/index.mjs';
import { createWorkflowRuntimeFixture, workflowDeferred, waitForWorkflowGate } from './personal-workflow-runtime-fixture.mjs';

function load(path) {
 const out={},local=createRequire(resolve(path));
 const code=ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 new Function('require','exports',code)(name=>name==='@aij/sdk'?sdk:name==='@aij/ui'?{PageHeading:()=>null}:name==='./admin-api'?{adminTheme:{}}:
  name.endsWith('-panel')?{ClientDocumentExportPanel:()=>null,ClientDocumentVersionRestorePanel:()=>null,ClientDocumentSectionsPanel:()=>null,ClientDocumentGenerationPanel:()=>null,
   browserDocumentDownloads:{createObjectURL:()=> 'root-live-url',revokeObjectURL:()=>{},download:()=>{}}}:
  ['./client-document-generation-access','./client-document-generation-browser'].includes(name)?load('apps/web/app/components/'+name.slice(2)+'.ts'):local(name),out);
 return out;
}
const {createDocumentComposition}=load('apps/web/app/components/client-document-manager.tsx');
const {createDocumentAccess}=load('apps/web/app/components/client-document-access.ts');
const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const signal=()=>new AbortController().signal;
async function until(fn){const end=Date.now()+12000;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('AF235 original composition did not reach its expected state');}

test('AF235 actual generation result current-read comparison, narrow original draft admission and one original save', {timeout:540000}, async()=>{
 assert.equal(process.env.AIJ_AF235_ROOT_ACCEPTANCE,'true');
 const parent='.artifacts/auto-ai-program-20261105/W26';mkdirSync(parent,{recursive:true});
 const artifact=mkdtempSync(join(parent,'AF235-live-'));const proof={task:'AF-235',status:'RUNNING',cases:[],ownerAcceptance:'PENDING',browserNative:'NOT_RUN_AF236_AF237'};
 let f,relay,composition,access,cookie,held,failure,phase='SETUP',denials=0;
 const traffic=[],storageData=new Map(),storage={getItem:k=>storageData.get(k)??null,setItem:(k,v)=>storageData.set(k,v)};
 const save=()=>writeFileSync(join(artifact,'proof.json'),JSON.stringify({...proof,phase,traffic},null,2)+'\n');
 const step=async(name,fn)=>{phase=name;save();await fn();proof.cases.push(name);save();};
 try{
  f=await createWorkflowRuntimeFixture('AF-235');assert.equal(f.lease.task,'AF-235');assert.match(f.lease.database,/af235/i);cookie=f.cookies[0];
  await f.request('PATCH','client/ai/personal-agents/'+f.agent.id,{body:{...f.content,expectedRevision:1,inputFields:['source','instruction']}});await f.mutateAgent('publish');
  relay=createServer(async(req,res)=>{
   try{
    const url=new URL(req.url,'http://127.0.0.1');assert.ok(url.pathname.startsWith('/api/client/'));
    assert.ok(['GET','POST','PATCH'].includes(req.method));
    if(req.method==='PATCH')assert.match(url.pathname,/^\/api\/client\/documents\/[A-Za-z0-9_-]+$/);
    const chunks=[];for await(const bytes of req)chunks.push(bytes);const body=Buffer.concat(chunks);
    const response=await fetch(f.baseUrl+url.pathname.slice(4)+url.search,{method:req.method,
     headers:{cookie,origin:process.env.WEB_URL,'x-aij-workspace-id':f.workspace,connection:'close',...(body.length?{'content-type':'application/json'}:{})},
     body:body.length?body:undefined,signal:AbortSignal.timeout(20000)});
    const bytes=Buffer.from(await response.arrayBuffer());traffic.push({method:req.method,path:url.pathname,status:response.status});
    const barrier=held&&url.pathname.startsWith('/api/client/ai/document-generation-runs/')?held:null;
    if(barrier){held=null;barrier.entered.resolve();await barrier.release.promise;}
    if(res.destroyed)return;
    res.writeHead(response.status,{'content-type':'application/json','cache-control':response.headers.get('cache-control')??'private, no-store'});res.end(bytes);
   }catch{if(!res.headersSent)res.writeHead(500);res.end();}
  });
  await new Promise(resolve=>relay.listen(0,'127.0.0.1',resolve));
  const raw=sdk.createClientApi(()=>'http://127.0.0.1:'+relay.address().port+'/api');access=createDocumentAccess(raw);
  const readScope=async(workspaceId,s)=>{
   const principal=await raw('/client/auth/me',{signal:s}),context=await raw('/client/workspaces/context',{workspaceId,signal:s});
   await raw('/client/documents?limit=1',{workspaceId,signal:s});const permissions=[...context.permissions].sort();
   return {workspaceId,memberId:principal.id,roleId:context.roleId,roleCode:context.roleCode,sessionKey:context.sessionGeneration,
    validationKey:JSON.stringify([context.roleId,context.roleCode,permissions]),permissions};
  };
  const deny=()=>{denials++;access.clear();composition?.conceal();};access.setHandlers(readScope,deny);
  const request=access.request,documents=sdk.createPersonalDocumentsClient(request);
  composition=createDocumentComposition({api:documents,request,isActive:()=>true,onAccessFailure:deny,journalStorage:()=>storage,
   withRecoveryLock:(name,fn)=>navigator.locks.request(name,{mode:'exclusive'},fn)});
  const refresh=async(document)=>{
   composition.conceal();const scope=await readScope(f.workspace,signal());access.setScope(scope);composition.manager.setScope(scope);
   await composition.manager.open(document.id);composition.manager.viewSaved();await composition.sections.load();
   const index=composition.sections.getSnapshot().index;assert.ok(index);
   await composition.sections.select(index.sections.at(-1).id);await until(()=>composition.generation.getSnapshot().source);
  };
  const counts=async()=>({runs:await f.prisma.aiAgentRun.count(),jobs:await f.prisma.runtimeJob.count(),reservations:await f.prisma.aiEvaluationBudgetReservation.count(),
   traces:await f.prisma.aiExecutionTrace.count(),calls:f.state.calls,patches:traffic.filter(x=>x.method==='PATCH').length,
   admissions:traffic.filter(x=>x.method==='POST'&&x.path==='/api/client/ai/document-generations').length});
  const makeDocument=()=>f.request('POST','client/documents',{status:201,body:{code:'af235-'+randomUUID(),name:'AF235 saved source',body:'# Keep\r\nUntouched prefix.\r\n## Rewrite\r\nSaved target.\r\n'}});
  const generate=async document=>{
   await refresh(document);const g=composition.generation;await g.loadAgents(false);await g.selectAgent(f.agent.id);g.setInstruction('Rewrite the selected complete saved chapter.');
   await g.preview();assert.equal(g.getSnapshot().preview?.modelExecutionConfigured,true);
   await g.requestConfirmation();g.setAcknowledged(true);await g.confirmSubmit();assert.ok(g.getSnapshot().recoveryPending);
   await f.execute();await g.recover();await g.readResult();assert.equal(g.getSnapshot().run?.run.output,'WORKFLOW_SYNTHETIC_OUTPUT');
  };
  const g=composition.generation,initial=await counts();let first,second;
  await step('real-current-comparison-cancel-apply-no-write-then-original-save-one-version-and-audit',async()=>{
   first=await makeDocument();await generate(first);const admitted=await counts();assert.equal(admitted.admissions,initial.admissions+1);
   const oldVersion=await documents.getVersion(f.workspace,first.id,1),before=await counts();
   const versions=await f.prisma.personalDocumentVersion.count({where:{documentId:first.id}});
   const audits=await f.prisma.auditLog.count({where:{module:'personal_documents',action:'personal_document_saved',userId:f.member,workspaceId:f.workspace}});
   await g.compareResult();const app=g.getSnapshot().application;assert.ok(app);assert.equal(app.comparison.body,'# Keep\r\nUntouched prefix.\r\nWORKFLOW_SYNTHETIC_OUTPUT');
   await g.requestApplyConfirmation();g.cancelApplyConfirmation();await g.applyComparedResult();assert.equal(composition.manager.getSnapshot().editing,false);
   assert.deepEqual(await counts(),before);await g.requestApplyConfirmation();await g.applyComparedResult();
   const staged=composition.manager.getSnapshot();assert.equal(staged.body,app.comparison.body);assert.equal(staged.editing,true);assert.equal(staged.detail.revision,1);
   assert.equal(g.getSnapshot().application,null);assert.equal(g.getSnapshot().run,null);assert.deepEqual(await counts(),before);
   await composition.manager.save();await composition.manager.save();const after=await counts();
   assert.deepEqual(after,{...before,patches:before.patches+1});assert.equal(composition.manager.getSnapshot().detail.revision,2);
   assert.equal(await f.prisma.personalDocumentVersion.count({where:{documentId:first.id}}),versions+1);
   assert.equal(await f.prisma.auditLog.count({where:{module:'personal_documents',action:'personal_document_saved',userId:f.member,workspaceId:f.workspace}}),audits+1);
   assert.equal(digest(await documents.getVersion(f.workspace,first.id,1)),digest(oldVersion));
   const head=await documents.get(f.workspace,first.id);assert.equal(head.body,app.comparison.body);
   await g.recover();assert.equal(g.getSnapshot().recovery.documentCurrent,false);await g.acknowledgeRecovery();
  });
  await step('real-read-only-comparison-and-default-off-manage-application-without-ai-execute',async()=>{
   second=await makeDocument();await generate(second);const baseline=await counts();
   await f.setGrant('workspace.ai.execute',false);await f.setGrant('workspace.documents.manage',false);
   await refresh(second);await g.recover();await g.readResult();await g.compareResult();assert.ok(g.getSnapshot().application);
   await g.requestApplyConfirmation();await g.applyComparedResult();assert.equal(composition.manager.getSnapshot().editing,false);assert.deepEqual(await counts(),baseline);
   await f.setGrant('workspace.documents.manage',true);process.env.AI_CENTER_CLIENT_EXECUTION_ENABLED='false';
   await refresh(second);await g.recover();await g.readResult();await g.compareResult();await g.requestApplyConfirmation();
   assert.equal(g.getSnapshot().application.confirmation,true);await g.applyComparedResult();assert.equal(composition.manager.getSnapshot().editing,true);
   assert.deepEqual(await counts(),baseline);assert.equal((await documents.get(f.workspace,second.id)).revision,1);
   composition.conceal();assert.equal(composition.manager.getSnapshot().body,'');process.env.AI_CENTER_CLIENT_EXECUTION_ENABLED='true';
  });
  await step('real-held-application-response-and-current-grant-revocation-clear-parent-and-private-result',async()=>{
   await refresh(second);await g.recover();await g.readResult();await g.compareResult();const before=await counts();
   held={entered:workflowDeferred(),release:workflowDeferred()};const barrier=held,operation=g.requestApplyConfirmation();
   await waitForWorkflowGate(barrier.entered.promise);await f.setGrant('workspace.ai.assets.read',false);barrier.release.resolve();await operation;
   assert.ok(denials>0);assert.equal(g.getSnapshot().application,null);assert.equal(g.getSnapshot().run,null);assert.equal(composition.manager.getSnapshot().body,'');
   assert.deepEqual(await counts(),before);assert.equal((await f.request('GET','client/documents/'+second.id)).revision,1);
  });
  for(const value of storageData.values())for(const secret of ['WORKFLOW_SYNTHETIC_OUTPUT','Untouched prefix.','Rewrite the selected'])assert.ok(!value.includes(secret));
  proof.status='PASS';proof.acceptanceId=f.lease.id;proof.actualNarrowParentAndOriginalSave=true;proof.onlySyntheticProvider=true;save();
 }catch(error){failure=error;proof.status='FAIL';writeFileSync(join(artifact,'failure.json'),JSON.stringify({phase,name:error.name,message:error.message,status:error.status},null,2)+'\n');save();}
 finally{
  held?.release.resolve();composition?.dispose();access?.clear();
  if(relay){relay.closeAllConnections();await new Promise(resolve=>relay.close(resolve));}
  if(f){const closed=await f.close();assert.equal(closed.applicationPools,0);assert.equal(closed.ownedSockets,0);assert.equal(closed.providerClosed,true);assert.equal(closed.environmentRestored,true);
   writeFileSync(join(artifact,'closed.json'),JSON.stringify({status:'CLOSED',applicationPools:0,ownedSockets:0,providerClosed:true,environmentRestored:true})+'\n');}
 }
 if(failure)throw Error('AF235_REAL_FAILED_AT_'+phase+': '+artifact);
});
