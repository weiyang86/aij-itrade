// Root-only ONE native business generation. Durable intent prevents blind paid re-execution.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
const retryAfterSchemaFailure = process.argv[2] === '--retry-after-schema-failure';
assert.deepEqual(process.argv.slice(2), [retryAfterSchemaFailure ? '--retry-after-schema-failure' : '--execute']); loadTestState();
const ref = JSON.parse(readFileSync(resolve(directory, 'B20-plan-reference.json'), 'utf8'));
const page = 'c6ab103d-976d-45fb-bbcb-17433e60e9a3', intentPath = resolve(directory, retryAfterSchemaFailure ? 'B20-native-model-retry-intent.json' : 'B20-native-model-intent.json');
assert.equal(existsSync(intentPath), false, 'Do not repeat: inspect original intent/Run/ledger before any recovery');
const cmd = args => {
  const v = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 3e6, stdio: ['pipe', 'pipe', 'pipe'] }));
  assert.equal(v.ok, true, v.error?.code); return v.result;
};
const snapshot = () => cmd(['snapshot', '--page', page, '--interactive']);
const control = (role, name) => {
  const s = snapshot(); assert.equal(s.url, ref.nativeUrl);
  const row = Object.entries(s.refs).find(([, x]) => x.role === role && (typeof name === 'string' ? x.name === name : name.test(x.name)));
  assert.ok(row, 'Missing native control'); return '@' + row[0];
};
const evaluate = expression => { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; };
let stage = 'source-selection', intent;
try {
  if (retryAfterSchemaFailure) {
    assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B20-native-generation-failure.json'), 'utf8')).stage, 'original-run-refresh');
    await withTestDatabase(async db => {
      const rows = (await db.query('SELECT p.status,p.failure,p.result_revision,r.status AS run_status,r.output FROM ai_itrade_marketing_plan p JOIN ai_agent_run r ON r.id=p.ai_run_id WHERE p.record_id=$1', [ref.recordId])).rows;
      assert.equal(rows.length, 1); const first = rows[0];
      assert.equal(first.status, 'failed'); assert.equal(first.failure, 'MODEL_OUTPUT_INVALID');
      assert.equal(first.result_revision, 0); assert.equal(first.run_status, 'succeeded');
      const output = JSON.parse(first.output); assert.equal(output.note, '');
      assert.deepEqual(Object.keys(output).sort(), ['observations', 'toVerify', 'audienceHypotheses', 'contentThemes', 'nextSteps', 'note'].sort());
    });
  }
  cmd(['check', '--page', page, '--element', control('checkbox', new RegExp(ref.sourceId)), '--expect-url', ref.nativeUrl]);
  const selected = evaluate('({text:document.querySelector("[aria-label=已选来源版本]")?.textContent})');
  assert.ok(selected.text.includes(ref.sourceTitle));
  evaluate(`(()=>{if(!window.__b20Recording){const f=window.fetch.bind(window);window.fetch=(u,o)=>{const path=typeof u==='string'?u:u.url;if(path.endsWith('/marketing-tasks/${ref.recordId}/plans')&&o?.method==='POST')window.__b20PlanSubmit=JSON.parse(o.body);return f(u,o);};window.__b20Recording=true;}return {observingOnly:true};})()`);
  const before = await withTestDatabase(async db => (await db.query(`SELECT b.id,b.run_key,b.limit_nanos::text,b.used_nanos::text,count(q.id)::int AS slots
    FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
    WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id`, [ref.projectId])).rows);
  assert.equal(before.length, 1); assert.equal(before[0].run_key, 'application:2026-11');
  assert.equal(before[0].slots, retryAfterSchemaFailure ? 43 : 42);
  assert.equal(before[0].used_nanos, retryAfterSchemaFailure ? '122740000' : '119120000');
  assert.ok(BigInt(before[0].used_nanos) - 119120000n + 28384000n <= 50000000n);
  assert.ok(BigInt(before[0].used_nanos) + 28384000n <= BigInt(before[0].limit_nanos));
  assert.ok(28384000n <= 50000000n);
  const button = control('button', '生成新方案（可能产生费用）');
  intent = { page, taskId: ref.recordId, sourceId: ref.sourceId, expectedUrl: ref.nativeUrl, before,
    recordedBeforeNativeClickAt: new Date().toISOString(), stage: 'INTENT_RECORDED', retryAfterSchemaFailure, maxNewRequests: 2, maxIncrementalNanos: '50000000' };
  privateJson(intentPath, intent);
  stage = 'native-paid-click'; cmd(['click', '--page', page, '--element', button, '--expect-url', ref.nativeUrl]);
  const submitted = evaluate('({body:window.__b20PlanSubmit??null})'); assert.ok(submitted.body);
  assert.equal(submitted.body.sources[0].documentId, ref.sourceId); assert.equal(submitted.body.expectedSourceRevision, ref.task.revision);
  hPersist('B20-native-submit-body.json', submitted.body);
  intent.stage = 'NATIVE_CLICK_SENT'; privateJson(intentPath, intent);
  stage = 'original-run-refresh';
  let text = '';
  for (let n = 0; n < 12; n++) {
    await new Promise(resolve => setTimeout(resolve, 2500));
    text = evaluate('({text:document.querySelector("article[aria-label=方案内容与版本]")?.innerText??""})').text;
    if (text.includes('生成完成') || text.includes('生成失败') || text.includes('结果不确定')) break;
    const s = snapshot(), refresh = Object.entries(s.refs).find(([, x]) => x.role === 'button' && x.name === '刷新原请求状态');
    assert.ok(refresh, 'Original request refresh must be available; never submit again');
    cmd(['click', '--page', page, '--element', '@' + refresh[0], '--expect-url', ref.nativeUrl]);
  }
  assert.ok(text.includes('生成完成'), 'Actual supplier must produce a validated persisted plan');
  intent.stage = 'VALIDATED_MODEL_PLAN_VISIBLE'; privateJson(intentPath, intent);
  const result = { status: 'PASS', page, url: ref.nativeUrl, actualNativeModelClick: true, originalRunRefreshOnly: true,
    sourceId: ref.sourceId, recordId: ref.recordId, paidClickCount: retryAfterSchemaFailure ? 2 : 1,
    strictSchemaUnchanged: true, firstRejectedRunRetained: retryAfterSchemaFailure, manualReviewAndFinalPng: 'SEPARATE_REQUIRED' };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B20-native-generation.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(result));
} catch (error) {
  const result = { status: 'FAIL', stage, reason: String(error.message).split('\n')[0].slice(0, 180), page,
    durableIntentExists: existsSync(intentPath), next: 'Inspect original Run, UI and ledger; never blindly rerun native generation' };
  writeFileSync(resolve(root, '.artifacts/itrade-test/' + (retryAfterSchemaFailure ? 'B20-native-generation-retry-failure.json' : 'B20-native-generation-failure.json')), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.error(JSON.stringify(result)); process.exitCode = 1;
}
function hPersist(name, body) { privateJson(resolve(directory, name), { instanceId: ref.instanceId, projectId: ref.projectId, recordId: ref.recordId, body }); }
