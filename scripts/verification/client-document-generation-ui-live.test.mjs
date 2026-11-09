// Real production Next/original API/PG/runtime, actual UI controls and owned native Chrome.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createWorkflowRuntimeFixture} from './personal-workflow-runtime-fixture.mjs';
import {prepareW21UiHost} from './w21-ui-host.mjs';
import {w21NativeBrowser} from './w21-native-browser.mjs';
import {startNativeChrome} from './w22-native-chrome.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const gate=async promise=>{let timer;try{return await Promise.race([promise,new Promise((_,no)=>timer=setTimeout(()=>no(Error('AF233_REAL_BARRIER_TIMEOUT')),20000))]);}finally{clearTimeout(timer);}};
test('AF233 production generation preview once submit recovery current read, original locks and native privacy',{timeout:900000},async()=>{
 assert.equal(process.env.AIJ_AF233_ROOT_ACCEPTANCE,'true');assert.equal(process.cwd(),'/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
 const artifact=process.env.AIJ_AF233_ROOT_ARTIFACT,consumer=process.env.AIJ_AF233_PACKED_CONSUMER;assert.match(consumer,/^\/private\/tmp\/aij-af233-packed-[A-Za-z0-9]+$/);
 const sdk=await import(pathToFileURL(join(consumer,'node_modules/@aij/sdk/dist/index.mjs')).href);assert.equal(hash(await readFile(join(consumer,'node_modules/@aij/sdk/dist/index.mjs'))),hash(await readFile('packages/sdk/dist/index.mjs')));
 let host,f,browser,chrome,held,storage,failure,phase='SETUP';
 const proof={task:'AF-233',status:'RUNNING',cases:[],ownerAcceptance:'PENDING',nativeHidden:'NOT_PROVEN'};
 const save=()=>writeFile(join(artifact,'proof.json'),JSON.stringify({...proof,phase},null,2),{mode:0o600});
 const step=async(name,fn)=>{phase=name;await save();await fn();proof.cases.push(name);await save();};
 try{
  host=await prepareW21UiHost('AF-233',artifact);
  f=await createWorkflowRuntimeFixture('AF-233',{testBrowserOrigin:host.origin,storageEnabled:true,documentExport:{approvedImage:'sha256:b2322ac98afa484dd6722fc3e19775fca9c0bc8e360e9843b9dd0da663a602c1',dockerCliPath:'/usr/local/bin/docker'}});host.attach(f.baseUrl.replace(/\/api$/,''));
  const workspaceId=f.workspace,memberId=f.member;
  await f.request('PATCH','client/ai/personal-agents/'+f.agent.id,{body:{...f.content,expectedRevision:1,inputFields:['source','instruction']}});await f.mutateAgent('publish');
  const raw=sdk.createClientApi(()=>host.origin+'/api'),request=(path,options={})=>raw(path,{...options,headers:{...Object.fromEntries(new Headers(options.headers)),cookie:f.cookies[0],origin:host.origin,connection:'close'}});
  const documents=sdk.createPersonalDocumentsClient(request),exports=sdk.createPersonalDocumentExportsClient(request);
  const {LocalStorageAdapter}=f.requireApi('files/local-storage.adapter.js');storage=f.app.get(LocalStorageAdapter);
  let doc=await documents.create(workspaceId,{code:'af233-native',name:'AF233 generation source',body:'# One\nOriginal one.\n## Two\nKeep two.'});
  const originalExports=[];for(const format of ['docx','pdf'])originalExports.push(await exports.create(workspaceId,{documentId:doc.id,expectedRevision:1,format}));
  const oldBytes=await Promise.all(originalExports.map(e=>exports.download(workspaceId,e)));
  doc=await documents.update(workspaceId,doc.id,{expectedRevision:1,name:doc.name,body:'# One\nCurrent saved source.\n## Two\nKeep two.'});
  const oldHistory=await Promise.all([1,2].map(revision=>documents.getVersion(workspaceId,doc.id,revision)));
  const counts=async()=>({runs:await f.prisma.aiAgentRun.count(),jobs:await f.prisma.runtimeJob.count(),reservations:await f.prisma.aiEvaluationBudgetReservation.count(),origins:await f.prisma.aiPersonalDocumentRunOrigin.count(),traces:await f.prisma.aiExecutionTrace.count(),calls:f.state.calls});
  const before=await counts(),documentPath='/api/client/documents/'+doc.id,submitPath='/api/client/ai/document-generations';
  const fixturePatchBaseline=host.traffic.filter(row=>row.method==='PATCH'&&row.path===documentPath).length;proof.fixturePatchBaseline=fixturePatchBaseline;
  const posts=()=>host.traffic.filter(row=>row.method==='POST'&&row.path===submitPath).length,patches=()=>host.traffic.filter(row=>row.method==='PATCH'&&row.path===documentPath).length-fixturePatchBaseline;
  await host.startWeb();browser=w21NativeBrowser(artifact);
  const account=JSON.parse(await readFile(f.accounts[0].initialPasswordFile,'utf8')).accounts.find(a=>a.id===memberId);
  const click=async(label,selector)=>{await browser.action('wait',['--fn','[...(document.querySelector('+JSON.stringify(selector??'body')+')?.querySelectorAll("button")??[])].filter(b=>!b.disabled&&(b.getAttribute("aria-label")??b.textContent).replace(/\\s/g,"")==='+JSON.stringify(label.replace(/\s/g,''))+').length===1']);await browser.action('click',['--element',await browser.ref(label,'button',selector)]);};
  const source=async()=>{await click('验证并读取章节目录');await click('1. One');await browser.action('wait',['--selector','pre[aria-label="当前已保存来源正文"]']);};
  const open=async()=>{await browser.action('goto',['--url',host.origin+'/client/documents?workspaceId='+workspaceId]);await browser.action('switch');await browser.action('wait',['--selector','[aria-label="个人文档库"]']);await click('读取文档列表');await browser.wait(doc.code);await click('打开','[aria-label="个人文档库"]');await click('退出编辑，比较历史');await source();};
  const instructionLabel='生成指令（最多 2000 个 UTF-16 代码单元）';
  const choose=async()=>{await click('读取自有 Agent');await browser.action('wait',['--fn',"[...document.querySelectorAll(\"[role=combobox]\")].some(e=>!e.disabled&&[...document.querySelectorAll(\"label\")].some(l=>l.htmlFor===e.id&&l.textContent===\"\u7528\u4e8e\u7ae0\u8282\u751f\u6210\u7684 Agent\"))"]);await browser.action('focus',['--element',await browser.ref('用于章节生成的 Agent','combobox')]);await browser.action('keypress',['--key','ArrowDown']);await browser.action('keypress',['--key','Enter']);await browser.wait('当前自有 Agent 已发布且兼容。');};
  const preview=async()=>{await choose();await browser.fill(instructionLabel,'AF233_SYNTHETIC_PRIVATE_INSTRUCTION');await click('验证来源并预览');await browser.wait('原模型执行内部估算上限：');};
  const confirm=async()=>{await click('核对来源与内部估算');await browser.wait('确认文档章节生成');};
  const consent=async()=>{await browser.action('wait',['--fn','[...document.querySelectorAll("input[type=checkbox]")].some(e=>!e.disabled)']);await browser.action('click',['--element',await browser.ref('我已核对原来源、Agent 与模型版本及内部估算，确认仅提交一次。','checkbox')]);};
  const cleared='!document.querySelector("pre[aria-label=已保存正文]")?.textContent&&!document.querySelector("textarea[aria-label=文档正文]")?.value&&!document.querySelector("pre[aria-label=当前已保存来源正文]")?.textContent&&!document.querySelector("pre[aria-label=当前授权生成结果]")?.textContent&&!document.querySelector("[aria-label=选中章节局部编辑]")&&!document.querySelector("[role=dialog]")';
  await step('production-desktop-preview-consent-cancel-one-original-admission-and-current-read',async()=>{
   await browser.action('create',['--url',host.origin+'/client/login','--split','right']);await browser.action('switch');await browser.action('wait',['--selector','input[type="email"]']);await browser.fill('邮箱',f.accounts[0].email,true,'input[type="email"]');await browser.fill('密码',account.password,true);await click('登录');await browser.action('wait',['--url','/client/workspaces']);await open();
   await preview();assert.deepEqual(await counts(),before);assert.equal(posts(),0);assert.equal(patches(),0);
   await confirm();assert.equal(await browser.read('[...document.querySelectorAll("button")].find(b=>b.textContent.replace(/\\s/g,"")==="确认并提交一次")?.disabled'),true);await browser.shot('desktop-generation-confirmation');await click('取消，返回核对');assert.equal(posts(),0);
   await confirm();await consent();await click('确认并提交一次');await browser.wait('已提交一次；结果仅在主动读取并核验当前来源后显示。');assert.equal(posts(),1);assert.equal(patches(),0);
   const admitted=await counts();for(const key of ['runs','jobs','reservations','origins'])assert.equal(admitted[key],before[key]+1);assert.equal(admitted.calls,before.calls);assert.equal(admitted.traces,before.traces);assert.equal(await browser.read('!!document.querySelector("pre[aria-label=当前授权生成结果]")'),false);
   await f.execute();await click('按原标识查回元数据');await browser.wait('已查回原任务元数据');await click('读取当前授权结果');await browser.wait('WORKFLOW_SYNTHETIC_OUTPUT');assert.equal(patches(),0);assert.equal((await documents.get(workspaceId,doc.id)).revision,2);
   await browser.shot('desktop-generation-result');
  });
  await step('late-real-result-grant-revocation-clears-parent-source-instruction-and-output',async()=>{
   const run=await f.prisma.aiAgentRun.findFirstOrThrow({orderBy:{createdAt:'desc'}});held=host.hold('/api/client/ai/document-generation-runs/'+run.id);await click('读取当前授权结果');await gate(held.entered.promise);
   await f.setGrant('workspace.ai.assets.read',false);try{held.release.resolve();held=undefined;await browser.action('wait',['--fn',cleared]);assert.equal(posts(),1);}finally{await f.setGrant('workspace.ai.assets.read',true);}
   await open();await click('按原标识查回元数据');await browser.wait('已查回原任务元数据');await click('重新核验终态并结束原请求');await browser.wait('原任务安全终态已重新核验并确认');
  });
  await step('mobile390-real-lost-committed-reply-explicit-original-key-recovery-no-autosave',async()=>{
   await browser.action('viewport',['--width','390','--height','844','--scale','1','--mobile']);await preview();await confirm();assert.equal(await browser.read('document.documentElement.scrollWidth<=innerWidth+1'),true);await browser.shot('mobile390-generation-confirmation');await consent();
   const loss=host.lose('POST',submitPath);await click('确认并提交一次');await gate(loss.committed.promise);await browser.wait('存在原请求待核对');assert.equal(posts(),2);assert.equal(patches(),0);
   await open();assert.equal(posts(),2);await click('按原标识查回元数据');await browser.wait('已查回原任务元数据');assert.equal(posts(),2);await f.execute();await click('按原标识查回元数据');await click('读取当前授权结果');await browser.wait('WORKFLOW_SYNTHETIC_OUTPUT');assert.equal(posts(),2);assert.equal(patches(),0);await browser.shot('mobile390-generation-result');
   await click('重新核验终态并结束原请求');await browser.wait('原任务安全终态已重新核验并确认');
  });
  await step('same-permission-real-role-identity-change-rejects-held-preview',async()=>{
   await choose();await browser.fill(instructionLabel,'AF233_ROLE_PRIVATE_INSTRUCTION');held=host.hold(submitPath+'/preview');await click('验证来源并预览');await gate(held.entered.promise);
   const role=await f.prisma.clientWorkspaceRole.findUniqueOrThrow({where:{workspaceId_code:{workspaceId,code:'OWNER'}}});await f.prisma.clientWorkspaceRole.update({where:{id:role.id},data:{code:'OWNER_AF233'}});
   try{held.release.resolve();held=undefined;await browser.action('wait',['--fn',cleared]);assert.equal(posts(),2);}finally{await f.prisma.clientWorkspaceRole.update({where:{id:role.id},data:{code:role.code}});}
   await open();
  });
  await step('real-unknown-reserved-never-unlocks-or-displays-output',async()=>{
   await preview();await confirm();await consent();await click('确认并提交一次');await browser.wait('已提交一次');f.state.mode='lost';await f.execute();f.state.mode='success';await click('按原标识查回元数据');await browser.wait('结果未知，费用仍可能预留');assert.equal(posts(),3);assert.equal(patches(),0);
   assert.equal(await browser.read('[...document.querySelectorAll("button")].find(b=>b.textContent.replace(/\\s/g,"")==="重新核验终态并结束原请求")?.disabled'),true);assert.equal(await browser.read('!!document.querySelector("pre[aria-label=当前授权生成结果]")'),false);
  });
  await step('mandatory-owned-native-actual-blur-hidden-in-page-unmount-and-session-revocation',async()=>{
   await browser.close();await mkdir(join(artifact,'chrome'),{recursive:true});chrome=await startNativeChrome({origin:host.origin,artifact:join(artifact,'chrome'),disablePasswordManager:true,foregroundInputs:true,traceFocus:true});
   await chrome.fill('邮箱',f.accounts[0].email,'input[type="email"]',true);await chrome.fill('密码',account.password,'input[type="password"]',true);await chrome.click('登录');await chrome.wait('location.pathname==="/client/workspaces"');
   const reveal=async selector=>{for(let i=0;i<10;i++){const bounds=await chrome.read('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {visible:r.top>=0&&r.bottom<=innerHeight,up:r.top<0};})()');if(bounds.visible)return;const state=await chrome.native(['get-app-state']),area=state.snapshot.treeText.split('\n').find(line=>/^\s*\d+ 滚动区/.test(line));assert.ok(area);await chrome.native(['scroll','--element-index',area.trim().split(' ',1)[0],'--direction',bounds.up?'up':'down','--pages','1']);}assert.fail('AF233_NATIVE_FIELD_VISIBLE_REQUIRED');};
   const nativeOpen=async()=>{
    await chrome.navigate('/client/documents?workspaceId='+workspaceId);await chrome.wait('document.body.innerText.includes("我的文档")');await chrome.key('Escape');await chrome.foreground();await reveal('h1');const window=await chrome.native(['get-app-state']);const heading=await chrome.read('(()=>{const r=document.querySelector("h1").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,h:innerHeight};})()');await chrome.native(['click','--x',String(Math.round(heading.x)),'--y',String(Math.round(window.snapshot.window.height-heading.h+heading.y))]);await chrome.wait('document.hasFocus()');
    await chrome.click('读取文档列表');await chrome.wait('document.body.innerText.includes("af233-native")');await chrome.click('打开');await chrome.click('退出编辑，比较历史');await chrome.click('验证并读取章节目录');await chrome.click('1. One');await chrome.wait('!!document.querySelector("pre[aria-label=当前已保存来源正文]")');await chrome.click('读取自有 Agent');await chrome.wait("[...document.querySelectorAll(\"[role=combobox]\")].some(e=>!e.disabled&&[...document.querySelectorAll(\"label\")].some(l=>l.htmlFor===e.id&&l.textContent===\"\u7528\u4e8e\u7ae0\u8282\u751f\u6210\u7684 Agent\"))");
    let selected=false;for(let i=0;i<12;i++){selected=await chrome.read('document.activeElement?.getAttribute("role")==="combobox"&&[...document.querySelectorAll("label")].some(l=>l.htmlFor===document.activeElement.id&&l.textContent==="用于章节生成的 Agent")');if(selected)break;await chrome.key('Tab');}assert.equal(selected,true);await chrome.key('Down');await chrome.key('Return');await chrome.wait('document.body.innerText.includes("当前自有 Agent 已发布且兼容。")');
    const query='[...document.querySelectorAll("label")].find(l=>l.textContent==='+JSON.stringify(instructionLabel)+')';
    const instructionSelector=await chrome.read('"#"+CSS.escape(('+query+').htmlFor)');assert.ok(instructionSelector);await reveal(instructionSelector);
    const state=await chrome.native(['get-app-state']),bounds=await chrome.read('(()=>{const r=document.querySelector('+JSON.stringify(instructionSelector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,h:innerHeight};})()');await chrome.native(['click','--x',String(Math.round(bounds.x)),'--y',String(Math.round(state.snapshot.window.height-bounds.h+bounds.y))]);await chrome.wait('document.activeElement===document.querySelector('+JSON.stringify(instructionSelector)+')&&document.hasFocus()');
    const fresh=await chrome.native(['get-app-state','--query',instructionLabel]),fields=fresh.snapshot.treeText.split('\n').filter(line=>/^\s*\d+ /.test(line)&&line.includes('settable')&&line.includes(instructionLabel));assert.equal(fields.length,1);
    try{await chrome.native(['set-value','--element-index',fields[0].trim().split(' ',1)[0],'--value-stdin'],'AF233_NATIVE_PRIVATE_INSTRUCTION');}catch(error){if(error.code!=='verification_failed')throw error;}
    assert.equal(await chrome.read('document.querySelector('+JSON.stringify(instructionSelector)+').value==="AF233_NATIVE_PRIVATE_INSTRUCTION"'),true);
   };
   const nativeConfirm=async()=>{await nativeOpen();await chrome.click('验证来源并预览');await chrome.click('核对来源与内部估算');await chrome.wait('!!document.querySelector("[role=dialog]")');};
   await nativeConfirm();proof.nativeScreenshot=await chrome.shot('native-generation-confirmation');const blur=await chrome.blur(cleared);assert.equal(blur.focused,false);assert.equal(blur.hidden,false);assert.equal(blur.clear,true);
   await nativeConfirm();const hidden=await chrome.hidden(cleared);assert.equal(hidden.hidden,true);assert.equal(hidden.clear,true);proof.nativeHidden='ACTUAL_OBSERVED';
   await nativeConfirm();await chrome.click('取消，返回核对');await reveal('nav[aria-label="文档导航"] a[href="/client/ai"]');let link=false;for(let i=0;i<70;i++){link=await chrome.read('document.hasFocus()&&document.activeElement?.tagName==="A"&&document.activeElement.getAttribute("href")==="/client/ai"');if(link)break;await chrome.key('Tab');}assert.equal(link,true);await chrome.key('Return');await chrome.wait('location.pathname==="/client/ai"');assert.equal(await chrome.read(cleared),true);assert.equal(await chrome.read('document.hasFocus()'),true);
   await nativeOpen();held=host.hold(submitPath+'/preview');await chrome.click('验证来源并预览');await gate(held.entered.promise);const session=await f.prisma.clientAuthSession.findFirstOrThrow({where:{memberId,status:'active'},orderBy:{createdAt:'desc'}});await f.auth.logoutCurrent(memberId,session.id);held.release.resolve();held=undefined;await chrome.wait('location.pathname==="/client/login"');assert.equal(await chrome.read(cleared),true);assert.equal(posts(),3);assert.equal(patches(),0);
  });
  await step('original-immutable-history-word-pdf-bytes-and-glyph-refusal-preserved',async()=>{
   assert.equal(hash(JSON.stringify(await Promise.all([1,2].map(revision=>documents.getVersion(workspaceId,doc.id,revision))))),hash(JSON.stringify(oldHistory)));
   for(const [i,meta]of originalExports.entries()){assert.equal(hash(JSON.stringify(await exports.get(workspaceId,meta.id))),hash(JSON.stringify(meta)));assert.equal(hash((await exports.download(workspaceId,meta)).bytes),hash(oldBytes[i].bytes));}
   assert.equal((await documents.get(workspaceId,doc.id)).revision,2);assert.equal(patches(),0);const runtime=await counts();assert.equal(runtime.runs,before.runs+3);assert.equal(runtime.jobs,before.jobs+3);assert.equal(runtime.traces,before.traces+3);assert.equal(runtime.calls,before.calls+3);
   const unicode=await documents.create(workspaceId,{code:'af233-glyph',name:'Unsupported glyph source',body:'# Source\nEmoji 😀\n'});await assert.rejects(exports.create(workspaceId,{documentId:unicode.id,expectedRevision:1,format:'pdf'}),error=>error.status===503);proof.acceptanceId=f.lease.id;
  });proof.status='PASS';await save();
 }catch(error){failure=error;proof.status='FAIL';if(chrome)try{proof.nativeFailureState=await chrome.read('({focused:document.hasFocus(),hidden:document.hidden,path:location.pathname,active:document.activeElement?.tagName,buttons:[...document.querySelectorAll("button")].map(b=>({label:b.getAttribute("aria-label")??b.textContent,disabled:b.disabled}))})');proof.nativeFailureScreenshot=await chrome.shot('failure');}catch{/* retain original failure */}
  await writeFile(join(artifact,'failure.json'),JSON.stringify({phase,code:error.code??'FAILED',message:error.message,frames:String(error.stack??'').split('\n').filter(line=>/^\s+at /.test(line)).slice(0,8),traffic:host?.traffic.slice(-12)},null,2),{mode:0o600});
 }finally{
  held?.release.resolve();const failures=[];for(const close of [()=>chrome?.close(),()=>browser?.close(),()=>host?.close()])try{await close();}catch{failures.push('HOST_OR_BROWSER');}
  if(f)try{if(storage)for(const asset of await f.prisma.fileAsset.findMany({where:{workspaceId:{in:f.workspaces.map(w=>w.id)}},select:{objectKey:true}}))if(await storage.exists(asset.objectKey))await storage.remove(asset.objectKey);const closed=await f.close();assert.equal(closed.applicationPools,0);assert.equal(closed.ownedSockets,0);assert.equal(closed.providerClosed,true);assert.equal(closed.environmentRestored,true);}catch{failures.push('FIXTURE');}
  await writeFile(join(artifact,'closed.json'),JSON.stringify({status:failures.length?'CLEANUP_FAILED':'CLOSED',failures}),{mode:0o600});if(failures.length)failure=Error('AF233_MEASURED_CLEANUP_FAILED');await save();
 }
 if(failure)throw Error('AF233_REAL_FAILED_AT_'+phase+': '+artifact);
});
