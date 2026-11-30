// Focused readback only: no new model execution, business edits or historical proof overwrite.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(),enterpriseId=h.fixture.enterprises[0].id,qs='?enterpriseId='+enterpriseId;
const p='/client/plugins/ai-itrade',a='/plugins/ai-itrade/admin',checks=[];let stage='ready';
const pass=name=>checks.push({name,status:'PASS'});
try{
 await h.anonymous('regression_ready','/ready',200);for(const actor of [0,1,2])await h.login(actor);
 stage='real_session_enterprise_and_existing_modules';
 assert.equal((await h.client(0,'regression_me','/client/auth/me',200)).data.id,h.actor(0).id);
 const context=(await h.client(0,'regression_context',p+'/enterprise-context'+qs,200)).data;
 assert.ok(context.host.navigationItems.some(n=>n.href==='/ai-itrade/pdf-knowledge'));
 for(const [name,path]of [ ['marketing',p+'/marketing-tasks'+qs],['trade',p+'/trade-documents'+qs],
   ['questions',p+'/business-questions'+qs],['knowledge',p+'/enterprise-knowledge/documents'+qs],
   ['files','/client/files?page=1&pageSize=20'],['inbox','/client/notifications/in-app?page=1&pageSize=20&filter=all']]){
   const result=(await h.client(0,'regression_'+name,path,200)).data;assert.ok(Array.isArray(result.items));
 }
 const v1=(await h.client(0,'regression_original_six_metrics',p+'/business-overview'+qs+'&days=30',200)).data;
 const v2=(await h.client(0,'regression_eight_metrics',p+'/business-overview'+qs+'&days=30&v=2',200)).data;
 assert.equal(v1.metrics.length,6);assert.equal(v2.metrics.length,8);assert.equal(v2.schemaVersion,2);
 pass('real_email_session_enterprise_marketing_trade_files_inbox_knowledge_five_questions_six_and_eight_metric_contracts');
 stage='retained_b13_and_b14_original_runs';
 const news=JSON.parse(readFileSync(resolve(h.directory,'B13-news-fixtures.json'),'utf8'));
 const sample=news.samples[0];const detail=(await h.client(0,'regression_saved_news',p+'/trade-news/questions/'+sample.questionId+qs,200)).data;
 assert.equal(detail.question.status,'answered');assert.equal(detail.source.sourceDocumentId,sample.documentId);
 const shared=JSON.parse(readFileSync(resolve(h.directory,'B14-shared-reference.json'),'utf8'));
 assert.equal(shared.instanceId,h.owner.instanceId);
 const savedShared=(await h.client(shared.readerActor,'regression_shared_saved_answer',p+'/shared-knowledge-questions/questions/'+shared.questionId+qs,200)).data;
 assert.equal(savedShared.question.status,'answered');assert.equal(savedShared.source.sourceRevision,shared.exactSourceRevision);
 const observed=JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-question-http.json'),'utf8'));
 assert.equal((await h.client(0,'regression_pdf_saved_answer',p+'/enterprise-knowledge/questions/'+observed.questionId+qs,200)).data.status,'answered');
 const sources=(await h.client(1,'regression_shared_sources',p+'/shared-knowledge-questions/sources'+qs,200)).data;
 assert.ok(sources.items.some(s=>s.id===shared.publicationId));
 pass('retained_news_shared_sources_and_original_pdf_answer_without_supplier_request');
 stage='admin_original_identity_explicit_grant_and_ledgers';
 await h.admin('regression_admin_context',a+'/context',200);
 for(const kind of ['marketing','trade']){
   const directory=(await h.admin('regression_admin_'+kind+'_directory',a+'/ledger/'+kind+'/enterprises',200)).data;assert.ok(directory);
   const ledger=(await h.admin('regression_admin_'+kind+'_list',a+'/ledger/'+kind+qs,200)).data;
   const {rows:[sql]}=await h.sql("SELECT count(*)::int AS total FROM ai_itrade_scoped_record WHERE project_id=$1 AND enterprise_id=$2 AND kind=$3 AND status='active'",[h.projectId,enterpriseId,kind==='marketing'?'marketing-task':'trade-document']);
   assert.equal(ledger.total,sql.total);
 }
 const runs=(await h.admin('regression_admin_model_runs',a+'/model-operations/runs?pageSize=100',200)).data;
 const {rows:[count]}=await h.sql('SELECT count(*)::int AS total FROM ai_agent_run WHERE project_id=$1',[h.projectId]);assert.equal(runs.total,count.total);
 pass('real_sysuser_context_explicit_scope_ledgers_sql_recount_and_original_model_run_metadata');
 stage='protected_anonymous_and_cross_identity';
 await h.anonymous('regression_client_anonymous',p+'/enterprise-context'+qs,401);
 await h.anonymous('regression_admin_anonymous',a+'/context',401);
 await h.client(0,'regression_client_not_admin',a+'/context',401);
 pass('protected_anon_and_client_cookie_cannot_be_admin');
 writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-regression-http.json'),JSON.stringify({status:'PASS',stage,checks,requests:h.requests,
   inferenceRequests:0,businessMutations:0,originalReadAndQueryAudit:true},null,2));
 console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:h.requests.length,inferenceRequests:0}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-regression-http-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,checks,requests:h.requests},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
