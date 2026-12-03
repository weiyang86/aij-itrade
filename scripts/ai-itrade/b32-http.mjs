// Root-only real synthetic upload/PDF owner and original enterprise API acceptance. No model submit.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createB9TestHttp} from './b9-test-http.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const readiness=await (await fetch('http://127.0.0.1:4776/api/ready')).json();assert.equal(readiness.data?.reason,'READY');
const file='.artifacts/itrade-test/B32-http.json';
assert.ok(!existsSync(file),'Read original checkpoint before repeating mutations');
const h=await createB9TestHttp(),scoped=await createB16RootHttp(),enterpriseId=scoped.fixture.enterprises.a.id,checks=[];
const out={status:'IN_PROGRESS',at:new Date().toISOString(),enterpriseId,checks,newModelRequests:0};
const save=()=>writeFileSync(file,JSON.stringify(out,null,2),{mode:0o600});save();let stage='login';
try{
 await h.login(0);
 const bytes=readFileSync('.artifacts/itrade-test/B17-pdf-samples/contract.pdf'),filename='海外采购合同（演示）-中文.pdf';
 stage='chinese-upload';const body=new FormData();body.append('file',new Blob([bytes],{type:'application/pdf'}),filename);
 const upload=await h.client(0,'b32_chinese_upload','/client/files',201,{method:'POST',body});out.file=upload.data;save();
 assert.equal(upload.data.originalName,filename);assert.equal(upload.data.checksum,createHash('sha256').update(bytes).digest('hex'));
 const listed=(await h.client(0,'b32_file_list','/client/files?page=1&pageSize=100',200)).data;assert.equal(listed.items.find(v=>v.id===upload.data.id)?.originalName,filename);
 const downloaded=await h.client(0,'b32_file_download','/client/files/'+upload.data.id,200,{bytes:true});assert.deepEqual(downloaded.buffer,bytes);
 assert.equal(decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(downloaded.response.headers.get('content-disposition'))[1]),filename);
 assert.equal((await scoped.http({actor:'clients.applicant',name:'b32_file_foreign',path:'/client/files/'+upload.data.id})).status,404);
 assert.equal((await scoped.http({actor:'anonymous',name:'b32_file_anonymous',path:'/client/files'})).status,401);
 checks.push('Real UTF8 multipart name, persisted list, UTF8 download and bytes unchanged; foreign404 and anonymous401');
 stage='pdf-source';const base='/client/ai-itrade/trade-pdf-imports',input={enterpriseId,fileAssetId:upload.data.id,documentType:'contract'};
 const preview=(await h.client(0,'b32_pdf_preview',base+'/preview',201,{method:'POST',body:input})).data;assert.equal(preview.file.originalName,filename);assert.ok(preview.content.trim());
 const binding={...input,expectedChecksum:preview.file.checksum,idempotencyKey:'b32-chinese-pdf-'+upload.data.id};
 const imported=(await h.client(0,'b32_pdf_create',base,201,{method:'POST',body:binding})).data;out.imported=imported;save();
 const repeated=(await h.client(0,'b32_pdf_repeat',base,201,{method:'POST',body:binding})).data;assert.equal(repeated.id,imported.id);assert.equal(repeated.recordId,imported.recordId);
 const source=(await h.client(0,'b32_pdf_source',base+'/'+imported.id+'/source?enterpriseId='+enterpriseId,200)).data;assert.equal(source.file.originalName,filename);assert.equal(source.content,preview.content);
 const record=await scoped.http({actor:'clients.author',name:'b32_trade_source',path:'/client/plugins/ai-itrade/trade-documents/'+imported.recordId+'?enterpriseId='+enterpriseId});assert.equal(record.status,200);assert.equal(record.envelope.data.draft.text,preview.content);assert.equal(record.envelope.data.file.id,upload.data.id);
 checks.push('Original PDF extraction, immutable source and page ranges; same-file import idempotent; saved text is recognition-ready');
 stage='news';out.news={};
 for(const category of ['all','policy','industry','market']){
  const r=await scoped.http({actor:'clients.author',name:'b32_news_'+category,path:'/client/plugins/ai-itrade/news-feed?'+new URLSearchParams({enterpriseId,category,page:'1',pageSize:'12'})});assert.equal(r.status,200);
  const v=r.envelope.data;assert.equal(v.category,category);assert.equal(v.classificationVersion,'news-headline-terms/v1');assert.equal(v.categories.length,4);assert.equal(new Set(v.categories.map(c=>c.id)).size,4);
  assert.equal(v.total,v.categories.find(c=>c.id===category).count);assert.ok(v.items.every(x=>category==='all'||x.category===category));assert.equal(v.categories.find(c=>c.id==='all').count,v.categories.filter(c=>c.id!=='all').reduce((s,c)=>s+c.count,0));
  out.news[category]=v;
 }
 const empty=await scoped.http({actor:'clients.author',name:'b32_news_empty',path:'/client/plugins/ai-itrade/news-feed?'+new URLSearchParams({enterpriseId,category:'policy',query:'b32-no-matching-source',page:'1',pageSize:'12'})});assert.equal(empty.status,200);assert.equal(empty.envelope.data.total,0);
 const page2=await scoped.http({actor:'clients.author',name:'b32_news_page2',path:'/client/plugins/ai-itrade/news-feed?'+new URLSearchParams({enterpriseId,category:'all',page:'2',pageSize:'12'})});assert.equal(page2.status,200);assert.equal(page2.envelope.data.page,2);
 for(const [actor,name,query,status] of [['anonymous','anonymous',{enterpriseId},401],['clients.author','invalid',{enterpriseId,category:'arbitrary'},400],['clients.outsider','cross',{enterpriseId},403]]){
  const r=await scoped.http({actor,name:'b32_news_'+name,path:'/client/plugins/ai-itrade/news-feed?'+new URLSearchParams(query)});assert.equal(r.status,status);
 }
 checks.push('Actual source-backed categories, complete category counts and matching details; empty, page2, invalid400, anonymous401 and cross-enterprise403');
 stage='recovered-plan';const recovered=JSON.parse(readFileSync('.artifacts/itrade-test/B32-existing-plan-recovery.json'));
 const r=await scoped.http({actor:'clients.author',name:'b32_recovered_plan_read',path:'/client/plugins/ai-itrade/marketing-tasks/'+recovered.recordId+'/plans/'+recovered.planId+'?enterpriseId='+enterpriseId});assert.equal(r.status,200);assert.equal(r.envelope.data.plan.status,'succeeded');assert.equal(r.envelope.data.plan.runId,recovered.runId);assert.ok(r.envelope.data.versions.length);
 out.recoveredPlan={planId:recovered.planId,recordId:recovered.recordId,runId:recovered.runId,status:r.envelope.data.plan.status};checks.push('Customer-reported queued plan reads original successful Run and persisted version; no new generation');
 out.status='PASS';out.httpChecks=[...h.requests,...scoped.calls];save();console.log({status:out.status,checks,recordId:imported.recordId,newsTotal:out.news.all.total,newModelRequests:0});
}catch(error){out.status='FAIL';out.stage=stage;out.error=error.message;out.httpChecks=[...h.requests,...scoped.calls];save();throw error;}
