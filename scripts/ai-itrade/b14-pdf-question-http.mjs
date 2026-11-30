// Exactly one original-owner model request, or replay of the same persisted intent.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.ok(['--execute','--resume'].includes(process.argv[2]) && process.argv.length===3);
const h=await createB9TestHttp(), ref=JSON.parse(readFileSync(resolve(h.directory,'B14-pdf-reference.json'),'utf8'));
const budget=JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/B14-model-before-pdf.json'),'utf8'));
assert.equal(ref.instanceId,h.owner.instanceId);assert.equal(budget.nextRequestFits,true);
assert.ok(budget.budget.newSlots<8 && BigInt(budget.budget.newChargedAndReservedNanos)<150000000n);
const source=ref.imports[0],enterpriseId=h.fixture.enterprises[0].id,base='/client/plugins/ai-itrade/enterprise-knowledge';
let stage='ready';
try {
  await h.anonymous('pdf_model_ready','/ready',200);await h.login(0);
  const sourceBody=(await h.client(0,'pdf_model_saved_source','/client/plugins/ai-itrade/pdf-knowledge/imports/'+source.item.id+'/source?enterpriseId='+enterpriseId,200)).data;
  stage='one-real-original-runtime-intent';
  let result=process.argv[2]==='--resume' ? (await h.client(0,'pdf_original_resume_read',base+'/questions/'+JSON.parse(readFileSync(resolve(h.directory,'B14-pdf-question-reference.json'),'utf8')).questionId+'?enterpriseId='+enterpriseId,200)).data : (await h.client(0,'pdf_original_question_submit',base+'/questions',201,{method:'POST',body:{enterpriseId,
    query:ref.token+' CONTRACT warranty',idempotencyKey:'b14pdf-question:'+ref.token}})).data;
  h.persist('B14-pdf-question-reference.json',{questionId:result.id,sourceImportId:source.item.id,documentId:source.item.documentId});
  // GET reconciles an existing original Run only, never submits another model request.
  for(let attempt=0;attempt<12 && ['running','queued'].includes(result.status);attempt++){
    await new Promise(resolve=>setTimeout(resolve,500));
    result=(await h.client(0,'pdf_original_question_read_'+attempt,base+'/questions/'+result.id+'?enterpriseId='+enterpriseId,200)).data;
  }
  assert.equal(result.status,'answered');assert.ok(result.answer?.trim());
  const citation=result.citations.find(c=>c.documentId===source.item.documentId);assert.ok(citation);
  const original=(await h.client(0,'pdf_original_question_citation',base+'/questions/'+result.id+'/citations/'+source.item.documentId+'?enterpriseId='+enterpriseId,200)).data;
  assert.equal(original.content,sourceBody.content);
  const pageHits=original.locations.map(location=>{
    assert.equal(original.content.slice(location.start,location.end),location.text);
    const page=sourceBody.pages.find(p=>location.start>=p.start && location.start<p.end);assert.ok(page);return {page:page.page,start:location.start,end:location.end};
  });assert.ok(pageHits.length);
  await h.login(0,true);assert.equal((await h.client(0,'pdf_model_relogin_history',base+'/questions/'+result.id+'?enterpriseId='+enterpriseId,200)).data.answer,result.answer);
  const {rows:[run]}=await h.sql('SELECT ai_run_id,trace_id,runtime_job_id FROM ai_knowledge_question WHERE id=$1 AND member_id=$2',[result.id,h.actor(0).id]);
  assert.ok(run?.ai_run_id&&run?.trace_id&&run?.runtime_job_id);
  writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-question-http.json'),JSON.stringify({status:'PASS',questionId:result.id,documentId:source.item.documentId,
    sourceRevision:source.item.sourceRevision,pageHits,run,answer:result.answer,requests:h.requests,synthetic:true},null,2));
  console.log(JSON.stringify({status:'PASS',questionId:result.id,runId:run.ai_run_id,traceId:run.trace_id,pageHits}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-question-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,requests:h.requests},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
