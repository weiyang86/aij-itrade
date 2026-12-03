// One explicitly authorized native request, checkpointed. No retry or new key after an uncertain click.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
const [page,mode='--news']=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);assert.ok(['--news','--release'].includes(mode));
const h=await createB16RootHttp(),b=browser(page),scope=h.fixture.enterprises.a.id;
const release=mode==='--release',file='.artifacts/itrade-test/'+(release?'B31-release-native-question':'B31-native-question')+'.json',query=release?'Cedar battery warranty':'概括 Lao PDR LDC support';
assert.ok(!existsSync(file),'Recover original intent instead of clicking again');
b.cli(['goto','--page',page,'--url','http://127.0.0.1:4775/ai-itrade/rag?enterpriseId='+scope]);
b.cli(['viewport','--page',page,'--width','1440','--height','1040']);b.wait('一个问题，检索有权资料');
b.fill('向企业资料提问',query);const button=b.control('button','发送问题');
const intent={query,at:new Date().toISOString(),stage:'INTENT',page,enterpriseId:scope};writeFileSync(file,JSON.stringify(intent,null,2),{mode:0o600,flag:'wx'});
b.cli(['focus','--page',page,'--element',button.ref,'--expect-url',button.url]);
const clicked=b.cli(['keypress','--page',page,'--key','Enter','--expect-url',button.url]);
writeFileSync('.artifacts/itrade-test/B31-native-question-click.json',JSON.stringify(clicked,null,2),{mode:0o600});
b.cli(['wait','--page',page,'--selector','[aria-label="企业资料统一问答"] article button','--timeout','30000']);
const r=await h.http({actor:release?'clients.applicant':'clients.author',name:'native_question_history',path:'/client/plugins/ai-itrade/enterprise-knowledge/unified/questions?'+new URLSearchParams({enterpriseId:scope,page:'1',pageSize:'20'})});
assert.equal(r.status,200);const q=r.envelope.data.items.find(v=>v.query===query);assert.ok(q,'Original persisted native question');
writeFileSync(file,JSON.stringify({...intent,id:q.id,stage:'PERSISTED',status:q.status},null,2),{mode:0o600});
if(release){const p='.artifacts/itrade-test/B31-release-check.json',v=JSON.parse(readFileSync(p));assert.ok(!v.question);v.question={id:q.id};v.questionIntent={native:true,at:intent.at};writeFileSync(p,JSON.stringify(v,null,2),{mode:0o600});
 b.cli(['wait','--page',page,'--text','已完成','--timeout','40000']);
 writeFileSync('.artifacts/itrade-test/B31-automatic-read.json',JSON.stringify({status:'PASS',questionId:q.id,query,method:'Native submit; bounded GET reconciliation without refresh click or another model submission.'},null,2),{mode:0o600});}
console.log(JSON.stringify({questionId:q.id,status:q.status,query}));
