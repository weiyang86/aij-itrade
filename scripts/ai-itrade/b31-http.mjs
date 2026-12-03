import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createB16RootHttp} from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB16RootHttp(),enterpriseId=h.fixture.enterprises.a.id,checks=[];
const query='餐盒 越南 渠道';
async function call(actor,name,path,method='GET',body,status=(method==='POST'?201:200)){const r=await h.http({actor,name,path,method,body});checks.push({name,status:r.status,cid:r.correlationId});assert.equal(r.status,status,name+':'+JSON.stringify(r.envelope));return r.envelope.data;}
await call('anonymous','anonymous_feed','/client/plugins/ai-itrade/news-feed?enterpriseId='+enterpriseId,'GET',undefined,401);
await call('anonymous','anonymous_unified','/client/plugins/ai-itrade/enterprise-knowledge/unified/questions?enterpriseId='+enterpriseId,'GET',undefined,401);
await call('clients.outsider','foreign_query','/client/plugins/ai-itrade/enterprise-knowledge/unified/query','POST',{enterpriseId,query},403);
const own=await call('clients.author','own_query','/client/plugins/ai-itrade/enterprise-knowledge/unified/query','POST',{enterpriseId,query});assert.equal(own.result,'EVIDENCE_FOUND');
const shared=await call('clients.applicant','shared_query','/client/plugins/ai-itrade/enterprise-knowledge/unified/query','POST',{enterpriseId,query});assert.ok(shared.citations.some(v=>v.documentId==='cmx6uwudy007qnfl1kpl225hb'));
await call('clients.author','untrusted_body','/client/plugins/ai-itrade/enterprise-knowledge/unified/query','POST',{enterpriseId,query,visibility:'all'},400);
const feed=await call('clients.author','feed','/client/plugins/ai-itrade/news-feed?'+new URLSearchParams({enterpriseId,page:'1',pageSize:'12',query:''}));assert.ok(feed.items.length>0,'Actual scheduled feed has items');assert.equal(feed.state.status,'succeeded');
assert.equal(feed.items[0].provider,'wto');assert.ok(feed.items[0].url.startsWith('https://www.wto.org/'));
const empty=await call('clients.author','feed_empty','/client/plugins/ai-itrade/news-feed?'+new URLSearchParams({enterpriseId,page:'1',pageSize:'12',query:'no-match-B31-∅'}));assert.equal(empty.total,0);
const saved=await call('clients.author','save_news','/client/plugins/ai-itrade/news-feed/materials','POST',{enterpriseId,itemId:feed.items[0].id});
const repeated=await call('clients.author','repeat_news','/client/plugins/ai-itrade/news-feed/materials','POST',{enterpriseId,itemId:feed.items[0].id});assert.equal(repeated.documentId,saved.documentId);assert.equal(repeated.repeated,true);
const config=await call('admins.baseSupervisor','news_config','/admin/plugins/ai-itrade/news-settings');
const configSaved=await call('admins.baseSupervisor','news_save_config','/admin/plugins/ai-itrade/news-settings','PUT',{expectedVersion:config.version,settings:{...config.settings,intervalMinutes:60}});assert.equal(configSaved.version,config.version+1);
await call('admins.baseSupervisor','news_cas','/admin/plugins/ai-itrade/news-settings','PUT',{expectedVersion:config.version,settings:{...config.settings,intervalMinutes:30}},409);
await call('clients.author','client_admin_denied','/admin/plugins/ai-itrade/news-settings','GET',undefined,401);
const marker='.artifacts/itrade-test/B31-question-intent.json';let q;
if(existsSync(marker)){const v=JSON.parse(readFileSync(marker));assert.ok(v.id,'Paid intent requires recovery, not a new key');q=await call('clients.applicant','shared_answer_read','/client/plugins/ai-itrade/enterprise-knowledge/questions/'+v.id+'?enterpriseId='+enterpriseId);}
else{writeFileSync(marker,JSON.stringify({intent:'B31-shared-unified-1',query}),{mode:0o600});q=await call('clients.applicant','shared_question','/client/plugins/ai-itrade/enterprise-knowledge/unified/questions','POST',{enterpriseId,query,idempotencyKey:'B31-shared-unified-1'});writeFileSync(marker,JSON.stringify({id:q.id,query}),{mode:0o600});}
const output={status:'PENDING_ANSWER',at:new Date().toISOString(),enterpriseId,checks,ownSourceIds:own.citations.map(v=>v.documentId),sharedSourceIds:shared.citations.map(v=>v.documentId),feed:{count:feed.total,first:feed.items[0],state:feed.state},saved,configVersion:configSaved.version,questionId:q.id,questionStatus:q.status};
writeFileSync('.artifacts/itrade-test/B31-http.json',JSON.stringify(output,null,2),{mode:0o600});console.log(JSON.stringify(output));
