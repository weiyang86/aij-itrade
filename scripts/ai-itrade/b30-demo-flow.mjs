// Root-only, checkpointed local fictional campaign/lead/assignment preparation through original owners.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createB16RootHttp} from './b16-root-http.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2),['--complete']);
const h=await createB16RootHttp(), cases=JSON.parse(readFileSync('.artifacts/itrade-test/B30-market-cases.json'));
const plan=JSON.parse(readFileSync('.artifacts/itrade-test/B30-native-plan.json')), copy=JSON.parse(readFileSync('.artifacts/itrade-test/B30-native-copy.json'));
assert.equal(plan.status,'PASS');assert.equal(copy.status,'PASS');
const enterpriseId=cases.enterpriseId,taskId=cases.cases[0].task.id,base='/client/plugins/ai-itrade',q='?enterpriseId='+enterpriseId;
const file='.artifacts/itrade-test/B30-demo-flow.json',r=existsSync(file)?JSON.parse(readFileSync(file)):{fictional:true,enterpriseId,taskId,planId:plan.row.planId,generationId:copy.row.id,at:new Date().toISOString()};
assert.equal(r.taskId,taskId);assert.ok(r.generationId);
const save=()=>writeFileSync(file,JSON.stringify(r,null,2),{mode:0o600});let sequence=0;
async function call(actor,path,method='GET',body,expected=200){
 const x=await h.http({actor,path,name:'b30_case_'+(++sequence),method,body});assert.equal(x.status,expected,JSON.stringify({path,status:x.status,error:x.envelope.message}));return x.envelope.data;
}
if(!r.campaign){r.campaign=await call('clients.applicant',base+'/campaigns','POST',{enterpriseId,taskId,generationId:r.generationId,resultRevision:copy.row.resultRevision,
 idempotencyKey:'b30-demo-vietnam-lunchbox-campaign',template:{heading:'餐饮外带场景 · 可重复使用餐盒样品计划（演示）',
 body:'面向越南餐饮采购团队及餐厨用品经销商的演示活动。提供方形与圆形外观及颜色、品牌标识打样沟通。请告知使用场景、预估数量与交付城市，我们将在人工核实后安排样品和商务沟通。\n本页为演示案例，规格、交期、客户与交易条件均为虚构，不构成真实报价、认证或合规承诺。',ctaText:'预约样品沟通（演示）'}},201);r.campaignId=r.campaign.campaign.id;save();}
if(!r.review){r.review=await call('clients.applicant',base+'/campaign-reviews','POST',{enterpriseId,campaignId:r.campaignId,expectedRevision:1,idempotencyKey:'b30-demo-lunchbox-submit'},201);save();}
if(!r.selfReviewRejected){await call('clients.applicant',base+'/campaign-reviews/'+r.review.id+'/decision','POST',{enterpriseId,campaignId:r.campaignId,expectedRevision:1,expectedDecisionRevision:0,decision:'approved',reason:'演示自审应被拒绝',idempotencyKey:'b30-demo-self-denial'},403);r.selfReviewRejected=true;save();}
if(!r.decision){r.decision=await call('clients.marketingReviewer',base+'/campaign-reviews/'+r.review.id+'/decision','POST',{enterpriseId,campaignId:r.campaignId,expectedRevision:1,expectedDecisionRevision:0,decision:'approved',reason:'合成独立审核账号确认演示内容及准确来源版本；不代表真实人员审批或实际经营结论。',idempotencyKey:'b30-demo-lunchbox-approve'},201);save();}
if(!r.publication){r.publication=await call('clients.applicant',base+'/campaign-publications','POST',{enterpriseId,campaignId:r.campaignId,reviewId:r.review.id,expectedRevision:1,idempotencyKey:'b30-demo-lunchbox-local-publish'},201);save();}
if(!r.publicPage){r.publicPage=await call('anonymous','/public/plugins/ai-itrade/campaigns/'+r.publication.publicSlug);save();}
if(!r.leadSubmitted){await call('anonymous','/public/plugins/ai-itrade/campaigns/'+r.publication.publicSlug+'/leads','POST',{
 contactName:'Nguyen Minh Anh（演示）',email:'minh.anh@vietdining.example.test',company:'Viet Dining 餐饮采购（演示）',
 message:'希望了解浅灰色方形餐盒的样品、包装与首批采购安排。请先确认1000套的规格与交期。本联系人及需求均为演示情境。',consent:true},201);r.leadSubmitted=true;save();}
if(!r.lead){const page=await call('clients.author',base+'/leads'+q+'&page=1&pageSize=100');r.lead=page.items.find(x=>x.publicationId===r.publication.id&&x.email==='minh.anh@vietdining.example.test');assert.ok(r.lead);save();}
if(!r.assignment){const path=base+'/marketing-tasks/'+taskId+'/collaboration';const snapshot=await call('clients.author',path+q), candidates=await call('clients.author',path+'/members'+q);
 const memberId=readSyntheticCredentials().clients[2].id;assert.ok(candidates.members.some(x=>x.memberId===memberId),'Original effective same-enterprise candidate');
 r.assignment=await call('clients.author',path+'/members/'+memberId,'PUT',{enterpriseId,expectedRevision:snapshot.revision});assert.ok(r.assignment.assignees.some(x=>x.memberId===memberId));save();}
r.status='PASS';r.localOnly=true;r.actualHumanApproval=false;r.newModelRequests=0;r.calls=h.calls;save();
console.log(JSON.stringify({status:r.status,taskId,planId:r.planId,generationId:r.generationId,campaignId:r.campaignId,publicationId:r.publication.id,leadId:r.lead.id,assignment:true,fictional:true}));
