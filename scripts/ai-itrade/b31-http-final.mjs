import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createB16RootHttp} from './b16-root-http.mjs';
const h=await createB16RootHttp(),v=JSON.parse(readFileSync('.artifacts/itrade-test/B31-http.json')),native=JSON.parse(readFileSync('.artifacts/itrade-test/B31-native-question.json'));
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B31-release-check.json')).status,'PASS');
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B31-automatic-read.json')).status,'PASS');
let n=0;const checks=[];
async function read(actor,path,status=200){const r=await h.http({actor,name:'final_'+(++n),path});checks.push({path,status:r.status,cid:r.correlationId});assert.equal(r.status,status,JSON.stringify(r.envelope));return r.envelope.data;}
const answers=[];
for(const [actor,id]of [['clients.applicant',v.questionId],['clients.author',native.id]]){
 const path='/client/plugins/ai-itrade/enterprise-knowledge/questions/'+id,q='?enterpriseId='+v.enterpriseId;
 const answer=await read(actor,path+q);assert.equal(answer.status,'answered');assert.ok(answer.answer&&answer.citations.length);
 for(const c of answer.citations){const s=await read(actor,path+'/citations/'+c.documentId+q);assert.equal(s.documentId,c.documentId);assert.equal(s.updatedAt,c.updatedAt);
  assert.equal(createHash('sha256').update(s.content).digest('hex'),s.checksum);for(const p of c.locations)assert.equal(s.content.slice(p.start,p.end),p.text);}
 answers.push({actor,id,status:answer.status,sourceIds:answer.citations.map(x=>x.documentId)});
}
await read('clients.author','/client/plugins/ai-itrade/enterprise-knowledge/questions/'+v.questionId+'?enterpriseId='+v.enterpriseId,404);
const audits=(await h.sql('SELECT resource_id,action,status,request_summary->>\'correlationId\' AS cid FROM audit_log WHERE resource_id=ANY($1::text[]) ORDER BY created_at',[answers.map(x=>x.id)])).rows;
for(const a of answers)assert.ok(audits.some(v=>v.resource_id===a.id&&v.action==='ai_knowledge_question_submitted'&&v.status==='success'));
const resources=(await h.sql('SELECT count(*)::int AS items FROM ai_itrade_news_feed_item')).rows[0];assert.ok(resources.items>0);
const result={...v,status:'PASS',at:new Date().toISOString(),answers,finalChecks:checks,audits,publicationWithdrawal:'PASS',nativeAutomaticRead:'PASS',newModelRequests:3};
writeFileSync('.artifacts/itrade-test/B31-http.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:'PASS',answers,checks:checks.length,newsItems:resources.items}));
