// Root-only original UI paid action, exactly once per explicit phase. Never replay an uncertain click.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, privateJson, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
const phase = process.argv[2], adopt = process.argv[3] === '--adopt-original'; assert.ok(['private', 'shared'].includes(phase));
assert.equal(process.argv.length, adopt ? 4 : 3); loadTestState();
const refPath = resolve(root, '.artifacts/itrade-test/B21-reference.json'), ref = JSON.parse(readFileSync(refPath, 'utf8'));
const page = 'a408d674-1907-46e0-aa5f-81f0b3f0878e', url = 'http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=' + ref.enterpriseId + '#indexed-knowledge-questions';
const selected = phase === 'private' ? ref.privatePdf : ref.shared;
const query = phase === 'private' ? 'Summarize B14 synthetic contract payment and delivery.' : 'Explain payment after inspection.';
const intentPath = resolve(directory, 'B21-native-question-' + phase + '-intent.json');
assert.equal(existsSync(intentPath), adopt, 'Existing intent requires explicit read-only adoption, never blind paid replay');
const cmd = args => { const v = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 4e6, stdio: ['pipe', 'pipe', 'pipe'] })); assert.equal(v.ok, true, v.error?.code); return v.result; };
const evaluate = expression => { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; };
function control(role, name) {
  const s = cmd(['snapshot', '--page', page, '--interactive', '--selector', '#indexed-knowledge-questions']); assert.equal(s.url, url);
  const present = new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m => m[1]));
  const rows = Object.entries(s.refs).filter(([key, v]) => present.has(key) && v.role === role && v.name === name);
  assert.equal(rows.length, 1, 'Unique actual control: ' + name); return '@' + rows[0][0];
}
async function budget() {
  return withTestDatabase(async db => {
    const rows = (await db.query(`SELECT b.id,b.run_key,b.limit_nanos::text,b.used_nanos::text,count(q.id)::int AS slots,
      count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS new_slots,
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz),0)::text AS new_cost
      FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id`,
    [ref.projectId, '2026-12-01T19:53:32Z'])).rows;
    assert.equal(rows.length, 1); const b = rows[0]; assert.equal(b.run_key, 'application:2026-11');
    assert.ok(b.slots < 48 && b.new_slots < 4 && BigInt(b.new_cost) + 28384000n <= 50000000n && BigInt(b.used_nanos) + 28384000n <= BigInt(b.limit_nanos)); return b;
  });
}
let stage = 'current-ui', intent;
try {
  if (adopt) {
    intent = JSON.parse(readFileSync(intentPath, 'utf8')); assert.equal(intent.phase, phase); assert.equal(intent.selectedIndexId, selected.indexId);
    if (phase === 'private') {
      assert.equal(intent.before.slots, 44);
      intent.originalPointerUndispatchedEvidence = 'B21-private-after-click-db.json';
    }
    intent.actualSubmissionMethod = 'native Control+Enter; adoption only observes the original request';
    privateJson(intentPath, intent);
  } else {
  assert.equal(evaluate('({url:location.href})').url, url);
  cmd(['select', '--page', page, '--element', control('combobox', '当前可查询的持久索引'), '--value', selected.indexId, '--expect-url', url]);
  cmd(['fill', '--page', page, '--element', control('textbox', '知识问题'), '--value', query, '--expect-url', url]);
  const actual = evaluate('({selected:document.querySelector("#indexed-knowledge-index")?.value,query:document.querySelector("#indexed-knowledge-query")?.value})');
  assert.equal(actual.selected, selected.indexId); assert.equal(actual.query, query);
  evaluate('(()=>{if(!window.__b21QuestionObserver){const f=window.fetch.bind(window);window.fetch=async(u,o)=>{const p=typeof u==="string"?u:u.url;const v=await f(u,o);if(p.endsWith("/indexed-knowledge-questions/questions")&&o?.method==="POST"){window.__b21QuestionBody=JSON.parse(o.body);window.__b21QuestionResponse=await v.clone().json();}return v;};window.__b21QuestionObserver=true;}window.__b21QuestionBody=null;window.__b21QuestionResponse=null;return {observingActualResponseOnly:true};})()');
  const before = await budget();
  const button = control('button', '提交分块问答');
  intent = { phase, page, selectedIndexId: selected.indexId, query, before, state: 'INTENT_RECORDED', at: new Date().toISOString() };
  privateJson(intentPath, intent);
  stage = 'native-paid-click';
  void button;
  cmd(['focus', '--page', page, '--element', control('textbox', '知识问题'), '--expect-url', url]);
  cmd(['keypress', '--page', page, '--key', 'Control+Enter', '--expect-url', url]);
  intent.state = 'NATIVE_CLICK_SENT'; privateJson(intentPath, intent);
  }
  stage = 'actual-response'; let observed;
  for (let n = 0; n < 24; n++) {
    observed = evaluate('({body:window.__b21QuestionBody,response:window.__b21QuestionResponse,text:document.querySelector("#indexed-knowledge-questions")?.innerText})');
    if (observed.response) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  assert.ok(observed?.body && observed?.response); assert.equal(observed.body.indexId, selected.indexId);
  privateJson(resolve(directory, 'B21-native-question-' + phase + '-body.json'), observed.body);
  assert.equal(observed.response.success, true, JSON.stringify(observed.response).slice(0, 180));
  let value = observed.response.data;
  for (let n = 0; ['queued', 'running'].includes(value.question.status) && n < 16; n++) {
    await new Promise(r => setTimeout(r, 1200));
    cmd(['click', '--page', page, '--element', control('button', '刷新同一问题'), '--expect-url', url]);
    const current = await fetch('http://127.0.0.1:4776/api/ready').then(r => r.json()); assert.equal(current.data.reason, 'READY');
    const text = evaluate('({text:document.querySelector("#indexed-knowledge-questions")?.innerText})').text;
    if (text.includes('已回答')) break;
  }
  // Read the exact original result with the same browser session through original UI transport.
  const final = await new Promise(resolveValue => {
    const expression = '(async()=>{const r=await fetch(' + JSON.stringify('http://127.0.0.1:4776/api/client/plugins/ai-itrade/indexed-knowledge-questions/questions/' + value.question.id + '?enterpriseId=' + ref.enterpriseId) + ',{credentials:"include",cache:"no-store"});return {status:r.status,body:await r.json()};})()';
    resolveValue(evaluate(expression));
  });
  assert.equal(final.status, 200); value = final.body.data; assert.equal(value.question.status, 'answered');
  assert.equal(value.index.id, selected.indexId); assert.equal(value.mode, 'chunk-lexical/v1'); assert.ok(value.inputChunks.length && value.question.citations.length);
  for (const citation of value.question.citations) for (const p of citation.locations) assert.ok(value.inputChunks.some(c => p.start >= c.start && p.end <= c.end && c.content.slice(p.start - c.start, p.end - c.start) === p.text));
  const original = await withTestDatabase(async db => (await db.query('SELECT id,ai_run_id,trace_id,status,application_context FROM ai_knowledge_question WHERE id=$1', [value.question.id])).rows[0]);
  assert.equal(original.status, 'answered'); assert.ok(original.ai_run_id && original.trace_id && original.application_context.indexedSource);
  ref[phase + 'Question'] = { id: value.question.id, indexId: value.index.id, body: observed.body, result: value, runId: original.ai_run_id, traceId: original.trace_id };
  writeFileSync(refPath, JSON.stringify(ref, null, 2), { mode: 0o600 });
  intent.state = 'ORIGINAL_ANSWER_SAVED'; intent.questionId = value.question.id; intent.runId = original.ai_run_id; privateJson(intentPath, intent);
  const result = { status: 'PASS', phase, page, url, actualNativeSubmission: true, submissionMethod: 'Control+Enter',
    pointerAttemptUndispatched: adopt && phase === 'private', mode: value.mode, questionId: value.question.id,
    source: value.index.source, inputChunks: value.inputChunks.map(c => ({ id: c.id, start: c.start, end: c.end, pages: c.pages })),
    runId: original.ai_run_id, traceId: original.trace_id, exactCitations: true, finalNativeHistoryAndPng: 'REQUIRED_SEPARATELY' };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B21-native-question-' + phase + '.json'), JSON.stringify(result, null, 2), { mode: 0o600 }); console.log(JSON.stringify(result));
} catch (error) {
  const result = { status: 'FAIL', phase, stage, reason: String(error.message).slice(0, 300), durableIntent: existsSync(intentPath),
    next: 'Read original intent/Run/ledger and current page; never blindly repeat a paid click' };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B21-native-question-' + phase + '-failure.json'), JSON.stringify(result, null, 2), { mode: 0o600 }); console.error(JSON.stringify(result)); process.exitCode = 1;
}
