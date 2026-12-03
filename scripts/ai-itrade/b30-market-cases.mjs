// Explicit root-only sample preparation. Original guarded HTTP owners, never direct entity SQL or fabricated runs.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createB16RootHttp} from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2),['--prepare']);
const h=await createB16RootHttp(), enterpriseId=h.fixture.enterprises.a.id, base='/client/plugins/ai-itrade';
const path='.artifacts/itrade-test/B30-market-cases.json';
const r=existsSync(path)?JSON.parse(readFileSync(path)): {enterpriseId,createdAt:new Date().toISOString(),cases:[],modelRequests:0,fictional:true};
assert.equal(r.enterpriseId,enterpriseId);
const save=()=>writeFileSync(path,JSON.stringify(r,null,2),{mode:0o600});
let n=0;
const post=async(actor,url,body)=>{
 const x=await h.http({actor,name:'b30_demo_'+(++n),path:base+url,method:'POST',body:{enterpriseId,...body}});
 assert.equal(x.status,201,JSON.stringify({url,status:x.status,error:x.envelope.message}));return x.envelope.data;
};
const definitions=[
 {code:'demo-vietnam-reusable-lunchbox',product:'可重复使用餐盒｜越南餐饮渠道拓展（演示）',title:'可重复使用餐盒 · 产品与渠道资料（演示）',markets:['东南亚'],countries:['越南'],
  content:'演示案例：以下企业经营情境、规格及交易条件均为虚构，用于体验软件流程，不是实际报价或已核实市场事实。\n产品：可重复使用餐盒，提供方形和圆形两种外观，支持打样确认颜色与品牌标识。\n示例贸易条件：起订量1000套，打样周期7天，大货交期25天；最终规格、交期和价格需双方书面确认。\n目标客户假设：越南连锁餐饮采购团队与本地餐厨用品经销商。希望先沟通使用场景、订单量与包装要求，再安排样品评估。\n拟推广主题：餐饮外带场景、可重复使用设计、颜色与标识定制流程。\n限制：没有真实市场规模、增长率、食品接触认证或环保认证资料，不得宣称已经认证、合规或降低具体成本。\n下一步：收集采购用途、月度需求、交付城市和样品需求，人工核实后形成报价。'},
 {code:'demo-germany-linen-home-textiles',product:'棉麻家居纺织品｜德国家居采购（演示）',title:'棉麻家居纺织品 · 采购沟通资料（演示）',markets:['欧洲'],countries:['德国'],
  content:'演示案例：以下是虚构的家居用品出口情境，仅用于产品体验。\n产品为棉麻混纺桌布与抱枕套，提供自然色系和两种常规尺寸，可按样品确认包装与标签。\n示例合作方式：先发送色卡与规格表，再确认样品；起订量500件，示例交期30天，实际条件需商务确认。\n目标受众假设：德国家居零售采购、生活方式品牌与批发商。\n没有真实认证、市场统计或价格依据；不得声称获得认证、保证出口合规或给出销量结论。\n下一步先确认尺寸、材质偏好、目标数量和交付日期。'},
];
for(const [i,d] of definitions.entries()){
 const c=r.cases[i]??{title:d.product};r.cases[i]=c;save();
 if(!c.source){c.source=await post('clients.author','/enterprise-knowledge/documents',{documentCode:d.code,title:d.title,content:d.content});save();}
 if(!c.task){c.task=await post('clients.author','/marketing-tasks',{draft:{enterpriseId,product:d.product,markets:d.markets,countries:d.countries,languages:['中文','英语'],goal:'获取经销合作线索'},step:2});save();}
}
// Share only the first fictional source via the pre-existing independent ClientMember permissions.
const c=r.cases[0], documentId=c.source.id;
assert.ok(documentId,'Original knowledge owner source id');
if(!c.share){c.share=await post('clients.author','/knowledge-sharing/requests',{documentId,sourceRevision:1,purpose:'本企业演示案例：让获授权协作成员可核对餐盒资料来源。不用于真实经营结论。',idempotencyKey:'b30-demo-lunchbox-sharing'});save();}
if(!c.reviewedShare){c.reviewedShare=await post('clients.knowledgeReviewer','/knowledge-sharing/requests/'+c.share.id+'/decision',{expectedRevision:c.share.revision,decision:'approve',reason:'合成审核账号核对演示资料的准确版本；仅证明软件账号规则，不代表真实人员批准。'});save();}
if(!c.publishedShare){c.publishedShare=await post('clients.author','/knowledge-sharing/requests/'+c.share.id+'/publish',{expectedRevision:c.reviewedShare.revision,idempotencyKey:'b30-demo-lunchbox-publish'});save();}
r.status='PREPARED';r.calls=h.calls;r.updatedAt=new Date().toISOString();save();
console.log(JSON.stringify({status:r.status,enterpriseId,cases:r.cases.map(c=>({title:c.title,taskId:c.task.id,documentId:c.source.id})),newModelRequests:0,oldRecordsUnchanged:true}));
