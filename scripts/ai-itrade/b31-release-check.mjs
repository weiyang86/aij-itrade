// Dedicated synthetic publication only; never withdraws B30 customer demo sources.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createB16RootHttp} from './b16-root-http.mjs';
const [mode]=process.argv.slice(2);assert.ok(['--prepare','--submit','--withdraw'].includes(mode));
const h=await createB16RootHttp(),enterpriseId=h.fixture.enterprises.a.id,base='/client/plugins/ai-itrade',file='.artifacts/itrade-test/B31-release-check.json';
const r=existsSync(file)?JSON.parse(readFileSync(file)):{enterpriseId,checks:[],query:'Cedar battery warranty',synthetic:true};
const save=()=>writeFileSync(file,JSON.stringify(r,null,2),{mode:0o600});let n=0;
async function call(actor,path,method='GET',body,status=(method==='POST'?201:200)){const v=await h.http({actor,name:'release_'+mode.slice(2)+'_'+(++n),path:base+path,method,body});r.checks.push({path,method,status:v.status,cid:v.correlationId});save();assert.equal(v.status,status,JSON.stringify(v.envelope));return v.envelope.data;}
if(mode==='--prepare'){
 if(!r.source){r.source=await call('clients.author','/enterprise-knowledge/documents','POST',{enterpriseId,documentCode:'b31-release-protection',title:'Cedar battery 条款（演示）',content:'Cedar battery warranty covers two years in this fictional example. Cedar battery repairs require manual review. Synthetic software example only, not a real product, quotation, certification or compliance statement.'});save();}
 if(!r.request){r.request=await call('clients.author','/knowledge-sharing/requests','POST',{enterpriseId,documentId:r.source.id,sourceRevision:1,purpose:'本批专用合成来源，用于验证撤回后整个答案与引用拒绝；不影响已有演示发布。',idempotencyKey:'B31-release-apply'});save();}
 if(!r.decision){r.decision=await call('clients.knowledgeReviewer','/knowledge-sharing/requests/'+r.request.id+'/decision','POST',{enterpriseId,expectedRevision:r.request.revision,decision:'approve',reason:'合成独立账号核对准确版本，仅证明软件账号规则。'});save();}
 if(!r.publication){r.publication=await call('clients.author','/knowledge-sharing/requests/'+r.request.id+'/publish','POST',{enterpriseId,expectedRevision:r.decision.revision,idempotencyKey:'B31-release-publish'});save();}
}else if(mode==='--submit'){
 assert.ok(r.publication);assert.ok(!r.questionIntent,'Read/recover original question instead of a second submit');r.questionIntent={at:new Date().toISOString(),key:'B31-release-proof-question'};save();
 r.question=await call('clients.applicant','/enterprise-knowledge/unified/questions','POST',{enterpriseId,query:r.query,idempotencyKey:r.questionIntent.key});save();
}else{
 assert.ok(r.question?.id);const q='?enterpriseId='+enterpriseId;
 if(!r.withdrawn){r.answer=await call('clients.applicant','/enterprise-knowledge/questions/'+r.question.id+q);assert.equal(r.answer.status,'answered','Wait/read existing Run; never resubmit');assert.ok(r.answer.answer&&r.answer.citations.some(v=>v.documentId===r.source.id));save();
  r.original=await call('clients.applicant','/enterprise-knowledge/questions/'+r.question.id+'/citations/'+r.source.id+q);assert.equal(r.original.content,r.source.content);
  r.withdrawn=await call('clients.author','/knowledge-sharing/requests/'+r.request.id+'/withdraw','POST',{enterpriseId,expectedRevision:r.publication.revision,idempotencyKey:'B31-release-withdraw',reason:'本批专用来源保护验收完成，撤回共享；不恢复或修改旧发布。'});save();}
 await call('clients.applicant','/enterprise-knowledge/questions/'+r.question.id+q,'GET',undefined,404);
 await call('clients.applicant','/enterprise-knowledge/questions/'+r.question.id+'/citations/'+r.source.id+q,'GET',undefined,404);
 const page=await call('clients.applicant','/enterprise-knowledge/unified/questions'+q+'&page=1&pageSize=100');assert.ok(!page.items.some(v=>v.id===r.question.id));
 const remaining=await call('clients.applicant','/enterprise-knowledge/unified/query','POST',{enterpriseId,query:r.query});
 // A whole-enterprise query may still hit other authorized battery materials.
 // Withdrawal must exclude this exact source and body, without hiding legal hits.
 assert.ok(remaining.citations.every(v=>v.documentId!==r.source.id&&!v.excerpt.includes('Cedar')));
 await call('clients.applicant','/knowledge-sharing/publications/'+r.publication.publication.id+'/source'+q+'&query='+encodeURIComponent(r.query),'GET',undefined,404);
 r.remainingAuthorizedSourceIds=remaining.citations.map(v=>v.documentId);
 r.status='PASS';save();
}
console.log(JSON.stringify({mode,status:r.status??'PREPARED',documentId:r.source?.id,questionId:r.question?.id}));
