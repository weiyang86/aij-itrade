// Root-only native paid action. Existing intent is never replayed; all subsequent probes are reads/refreshes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const file = resolve(root, '.artifacts/itrade-test/B21-reference.json'), reference = JSON.parse(readFileSync(file, 'utf8'));
const intentFile = resolve(directory, 'B21-native-plan-copy-intent.json');
assert.equal(existsSync(intentFile), false, 'Existing original intent: inspect it; never repeat a paid click');
const page = 'a408d674-1907-46e0-aa5f-81f0b3f0878e';
const path = '/api/client/plugins/ai-itrade/marketing-tasks/' + reference.recordId + '/plan-generations';
const url = 'http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=' + reference.enterpriseId + '&recordId=' + reference.recordId;
const selector = '[aria-label="查看并优化营销页面"]';
function cmd(args) { const v = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 4e6, stdio: ['pipe','pipe','pipe'] })); assert.equal(v.ok, true, v.error?.code); return v.result; }
function evaluate(expression) { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; }
function button(name, optional = false) {
  const s = cmd(['snapshot', '--page', page, '--interactive', '--selector', selector]); assert.equal(s.url, url);
  const used = new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m => m[1]));
  const rows = Object.entries(s.refs).filter(([id,v]) => used.has(id) && v.role === 'button' && v.name === name);
  if (optional && !rows.length) return null;
  assert.equal(rows.length,1, name); return '@' + rows[0][0];
}
function activate(ref) { cmd(['focus','--page',page,'--element',ref,'--expect-url',url]); cmd(['keypress','--page',page,'--key','Enter','--expect-url',url]); }
let stage = 'native-before';
try {
  const native = evaluate('({url:location.href,text:document.querySelector(' + JSON.stringify(selector) + ')?.innerText})');
  assert.equal(native.url,url); assert.ok(native.text.includes(reference.planId) && native.text.includes('保存版本 ' + reference.planRevision));
  evaluate('(()=>{const f=window.fetch.bind(window);window.fetch=async(u,o)=>{const p=typeof u==="string"?u:u.url;const r=await f(u,o);if(p.endsWith(' + JSON.stringify(path) + ')&&o?.method==="POST"){window.__b21CopyBody=JSON.parse(o.body);window.__b21CopyResponse=await r.clone().json();}return r;};return {passiveObservation:true};})()');
  const before = await withTestDatabase(async db => {
    const b=(await db.query(`SELECT count(q.id)::int slots, count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$1::timestamptz)::int added,
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$1::timestamptz),0)::text cost,b.used_nanos::text used,b.limit_nanos::text hard
      FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.kind='application' AND b.run_key='application:2026-11' GROUP BY b.id`,['2026-12-01T19:53:32Z'])).rows;
    assert.equal(b.length,1); assert.ok(b[0].slots<48 && b[0].added<4 && BigInt(b[0].cost)+28384000n<=50000000n && BigInt(b[0].used)+28384000n<=BigInt(b[0].hard)); return b[0];
  });
  const intent={at:new Date().toISOString(),before,recordId:reference.recordId,planId:reference.planId,planRevision:reference.planRevision,state:'INTENT'};
  privateJson(intentFile,intent); stage='native-submit'; activate(button('生成营销文案')); intent.state='NATIVE_ENTER_SENT';privateJson(intentFile,intent);
  let observed;
  for(let i=0;i<30;i++){observed=evaluate('({body:window.__b21CopyBody,response:window.__b21CopyResponse})');if(observed.response)break;await new Promise(r=>setTimeout(r,1000));}
  assert.equal(observed.response?.success,true,JSON.stringify(observed.response));
  assert.equal(observed.body.planId,reference.planId);assert.equal(observed.body.planRevision,reference.planRevision);
  privateJson(resolve(directory,'B21-native-plan-copy-body.json'),observed.body);
  intent.generationId=observed.response.data.generation.id;intent.body=observed.body;privateJson(intentFile,intent);
  stage='original-settlement';let value=observed.response.data;
  for(let i=0;i<30;i++){
    const result=evaluate('(async()=>{const r=await fetch('+JSON.stringify('http://127.0.0.1:4776'+path+'/'+intent.generationId+'?enterpriseId='+reference.enterpriseId)+',{credentials:"include",cache:"no-store"});return {status:r.status,data:(await r.json()).data};})()');
    assert.equal(result.status,200);value=result.data;if(value.generation.status==='succeeded')break;
    assert.ok(['queued','running'].includes(value.generation.status),JSON.stringify(value.generation));
    const refresh=button('刷新生成状态',true);if(refresh)activate(refresh);await new Promise(r=>setTimeout(r,1500));
  }
  assert.equal(value.generation.status,'succeeded');assert.equal(value.versions.length,1);assert.equal(value.planBinding.planId,reference.planId);assert.equal(value.planBinding.planRevision,reference.planRevision);
  const original=await withTestDatabase(async db=>(await db.query('SELECT g.ai_run_id,t.id AS trace_id FROM ai_itrade_marketing_generation g JOIN ai_agent_run r ON r.id=g.ai_run_id JOIN ai_execution_trace t ON t.job_id=r.job_id WHERE g.id=$1',[intent.generationId])).rows[0]);
  assert.ok(original.ai_run_id && original.trace_id);
  reference.linkedGeneration={id:intent.generationId,body:observed.body,result:value,runId:original.ai_run_id,traceId:original.trace_id};writeFileSync(file,JSON.stringify(reference,null,2),{mode:0o600});
  intent.state='ORIGINAL_RESULT_SAVED';privateJson(intentFile,intent);
  const result={status:'PASS',actualNativeSubmission:true,submissionMethod:'button focus + Enter',generationId:intent.generationId,planId:reference.planId,planRevision:reference.planRevision,sourceRevision:value.generation.sourceRevision,runId:original.ai_run_id,traceId:original.trace_id,oldResultOwner:true,remainingManualVersionExportAndRelogin:'REQUIRED'};
  writeFileSync(resolve(root,'.artifacts/itrade-test/B21-native-plan-copy.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result));
} catch(error){console.error(JSON.stringify({status:'FAIL',stage,reason:String(error.message).slice(0,400),durableIntent:existsSync(intentFile),next:'Read original intent, ledger and current UI; no paid replay'}));process.exitCode=1;}
