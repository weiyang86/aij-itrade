import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { main, runAcceptance } from './main.mjs';
import { PLAN, QUESTIONS, METRICS, bindingHash, validateReference, assertBinding, temporaryChange, publicRequest } from './plan.mjs';
import { assertTarget, utcParameters } from './runtime.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
function fixture() {
  const events = [], privateKey = 'PRIVATE_REQUEST_KEY_DO_NOT_PUBLISH';
  const h = { owner: { instanceId: 'instance' }, projectId: 'project', root: '/repo', requests: [],
    actor: index => ({ id: 'member_' + index }), login: async index => { events.push('login_' + index); } };
  const ref = { instanceId: 'instance', projectId: 'project', slots: Object.keys(QUESTIONS).map((questionId, i) => ({
    questionId, id: 'question_' + i, enterpriseId: 'enterprise', member: i === 4 ? 3 : 0, runId: 'run_' + i, requestKey: privateKey + '_' + i,
  })), acceptance: { ownerPeerMember: 1, crossEnterpriseMember: 2, crossEnterpriseId: 'other_enterprise', forgedEnterpriseId: 'forged',
    membership: { slotId: 'question_0', memberId: 'member_0' },
    assignment: { slotId: 'question_4', sourceRecordId: 'source', memberId: 'member_3' } } };
  const details = ref.slots.map(slot => ({ question: { id: slot.id, enterpriseId: slot.enterpriseId, questionId: slot.questionId, runId: slot.runId,
    traceId: 'trace_' + slot.questionId, days: QUESTIONS[slot.questionId].days, status: 'succeeded', errorCode: null },
  snapshot: { enterpriseId: 'enterprise', days: QUESTIONS[slot.questionId].days, synthetic: true, timeZone: 'Asia/Shanghai',
    asOf: '2026-11-29T00:00:00.000Z', to: '2026-11-29T00:00:00.000Z',
    from: new Date(Date.parse('2026-11-29T00:00:00.000Z') - QUESTIONS[slot.questionId].days * 86400000).toISOString(),
    metrics: QUESTIONS[slot.questionId].metrics.map(id => ({ id, value: 1, status: 'ready' })), sources: [], sourceRecordIds: ['source'] },
  answer: { summary: '待人工核实', observations: QUESTIONS[slot.questionId].metrics.map(metricId => ({ metricId, value: 1, text: '请核实原记录' })), nextChecks: [] } }));
  const exportRights = new Map(ref.slots.map(s => [s.questionId, { role: s.member === 3 ? 'user' : 'admin', allowed: s.member !== 3 }]));
  let failure, accountingChanged = false, deniedAttachment = false;
  async function request(member, name, path, expected, options = {}) {
    events.push(name);
    const status = failure?.name === name ? failure.status : expected;
    h.requests.push({ name, method: options.method ?? 'GET', path: path.split('?')[0], status, expected,
      correlationId: 'cid_' + name, pass: status === expected, cookie: 'PRIVATE_COOKIE', requestKey: privateKey });
    assert.equal(status, expected);
    if (expected >= 400) return { data: null, response: { status, headers: { get: () => deniedAttachment && name === 'q5_export' ? 'attachment; filename="leaked.json"' : null } } };
    if (name.endsWith('_export_context')) {
      const rights = exportRights.get(name.split('_')[0]);
      return { data: { enterprise: { id: 'enterprise', role: rights.role, rights: { export: rights.allowed } } } };
    }
    if (name.includes('_replay')) {
      const slot = ref.slots.find(s => s.requestKey === options.body.requestKey); assert.ok(slot);
      assert.equal(options.body.questionId, slot.questionId); return { data: structuredClone(details[ref.slots.indexOf(slot)]) };
    }
    if (name.includes('_history') || name === 'other_owner_list') {
      const own = details.filter((_d, i) => ref.slots[i].member === member).map(d => d.question);
      return { data: { total: own.length, items: own, page: 1, pageSize: 100 } };
    }
    const slot = ref.slots.find(s => path.includes('/' + s.id + '?') || path.includes('/' + s.id + '/'));
    const detail = slot ? details[ref.slots.indexOf(slot)] : details[Number(name.slice(1, 2)) - 1];
    if (name.includes('_overview')) return { data: { ...detail.snapshot, metrics: METRICS.map(id => ({ id, value: 1, status: 'ready' })) } };
    if (options.bytes) return { buffer: Buffer.from(JSON.stringify({ format: 'ai-itrade-business-question/v1', ...detail })), response: {
      headers: new Map([['content-disposition', 'attachment; filename="business-question.json"'], ['content-type', 'application/json'],
        ['cache-control', 'private, no-store'], ['x-content-type-options', 'nosniff']]) } };
    return { data: structuredClone(detail) };
  }
  h.client = request; h.anonymous = (...args) => request(null, ...args);
  const r = { h, readReference: async () => structuredClone(ref), preflight: async () => { events.push('preflight'); },
    accounting: async () => ({ runs: accountingChanged ? 6 : 5, traces: 5, reservations: 5 }),
    binding: async slot => ({ id: slot.id, projectId: h.projectId, enterpriseId: slot.enterpriseId, workspaceId: 'workspace',
      memberId: h.actor(slot.member).id, ownerMemberId: h.actor(slot.member).id, kind: 'business-question', parentStatus: 'active', synthetic: true,
      status: 'succeeded', runId: slot.runId, traceId: details[ref.slots.findIndex(s => s.id === slot.id)].question.traceId,
      idempotencyKey: bindingHash(h.projectId, slot.enterpriseId, h.actor(slot.member).id, slot.requestKey), questionId: slot.questionId,
      promptVersion: 'itrade-business-questions/v1', snapshot: details[ref.slots.findIndex(s => s.id === slot.id)].snapshot,
      answer: details[ref.slots.findIndex(s => s.id === slot.id)].answer }),
    originalRun: async () => {}, history: async slot => ref.slots.filter(s => s.member === slot.member).map(s => s.id),
    recompute: async () => ({ counts: Object.fromEntries(METRICS.map(id => [id, 1])), sourceRecordIds: ['source'] }),
    temporaryMembership: async (_ref, action, phase) => { events.push('membership_apply'); try { await action(); } finally { phase('restore'); events.push('membership_restore'); phase('restored'); } },
    temporaryAssignment: async (_ref, action, phase) => { events.push('assignment_apply'); try { await action(); } finally { phase('restore'); events.push('assignment_restore'); phase('restored'); } },
    writeEvidence: async evidence => { r.evidence = evidence; } };
  return { r, ref, events, privateKey, exportRights, leakDeniedAttachment: () => { deniedAttachment = true; },
    fail: (name, status) => { failure = { name, status }; }, changeAccounting: () => { accountingChanged = true; } };
}

test('import and no-execute CLI work with filesystem permission limited to this directory', () => {
  for (const code of [
    `globalThis.fetch=()=>{throw Error('NETWORK_FORBIDDEN')}; await import(${JSON.stringify(new URL('./main.mjs', import.meta.url).href)}); await import(${JSON.stringify(new URL('./runtime.mjs', import.meta.url).href)});`,
    `const {main}=await import(${JSON.stringify(new URL('./main.mjs', import.meta.url).href)}); const r=await main([]); if(r.status!=='NOT_RUN')throw Error('BAD_STATUS');`,
  ]) {
    const child = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory, '--input-type=module', '--eval', code], { encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, '');
  }
  const cli = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory, fileURLToPath(new URL('./main.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr); assert.equal(JSON.parse(cli.stdout).actualSqlHttp, 'NOT_RUN');
});
test('only exactly --execute admits runtime loading; live mode and extra flags fail before private access', async () => {
  for (const args of [['--live-models'], ['--execute', '--live-models'], ['--execute', '--execute'], ['--help']]) await assert.rejects(main(args));
});
test('matrix distinguishes gate403, owner404, unauthenticated401, conflict409 and both revocations', () => {
  assert.equal(PLAN.find(p => p.id === 'anonymous').expected, 401);
  assert.equal(PLAN.find(p => p.id === 'other-owner').expected, 404);
  assert.equal(PLAN.find(p => p.id === 'cross-enterprise').expected, 403);
  for (const id of ['membership-revoked', 'source-assignment-revoked']) assert.deepEqual(PLAN.find(p => p.id === id).routes, ['list', 'detail', 'export']);
  assert.equal(PLAN.find(p => p.id === 'same-key-other-question').expected, 409);
  assert.deepEqual(PLAN.find(p => p.id === 'own-export-permissions').expected, { allowed: 200, denied: 403 });
});
test('missing reference, request key, Run or explicit assignment source fails closed', () => {
  const { ref, r } = fixture(); validateReference(ref, r.h);
  for (const mutate of [v => { delete v.acceptance; }, v => { delete v.slots[0].requestKey; }, v => { delete v.slots[0].runId; },
    v => { delete v.acceptance.assignment.sourceRecordId; }, v => { v.acceptance.assignment.memberId = 'someone_else'; },
    v => { v.slots[1].questionId = 'q1'; }, v => { v.instanceId = 'wrong'; }]) {
    const copy = structuredClone(ref); mutate(copy); assert.throws(() => validateReference(copy, r.h));
  }
});
test('replay binding requires successful original owner/Run/hash; unresolved and new keys cannot be submitted', async () => {
  const { r, ref } = fixture(), slot = ref.slots[0], row = await r.binding(slot); assertBinding(row, slot, r.h);
  for (const patch of [{ status: 'queued' }, { runId: null }, { runId: 'another_run' }, { ownerMemberId: 'other' },
    { idempotencyKey: bindingHash('project', 'enterprise', 'member_0', 'DIFFERENT_PRIVATE_KEY') }, { traceId: null }]) {
    assert.throws(() => assertBinding({ ...row, ...patch }, slot, r.h));
  }
  r.binding = async s => ({ ...row, id: s.id, status: 'queued' });
  const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.equal(r.h.requests.length, 0);
});
test('database target gate rejects development URLs, remote host, wrong port/database/owner and user', () => {
  const { r } = fixture(), identity = { database: 'ai_itrade_test', user: 'ai_itrade_test', sessionUser: 'ai_itrade_test', serverPort: 5432 },
    values = { TEST_DATABASE_URL: 'postgresql://ai_itrade_test:PRIVATE@127.0.0.1:55440/ai_itrade_test?schema=public', APP_ENV: 'test',
      NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api', WEB_URL: 'http://127.0.0.1:4775' },
    owner = { ...r.h.owner, repository: '/repo', environment: 'test' };
  assertTarget(identity, values, owner, r.h);
  for (const url of [values.TEST_DATABASE_URL.replace('55440', '55432'), values.TEST_DATABASE_URL.replace('127.0.0.1', 'localhost'),
    values.TEST_DATABASE_URL.replace('/ai_itrade_test?', '/production?')]) assert.throws(() => assertTarget(identity, { ...values, TEST_DATABASE_URL: url }, owner, r.h));
  assert.throws(() => assertTarget({ ...identity, user: 'postgres' }, values, owner, r.h));
  assert.throws(() => assertTarget(identity, { ...values, DATABASE_URL: 'development' }, owner, r.h));
  assert.throws(() => assertTarget(identity, values, { ...owner, instanceId: 'another' }, r.h));
  assert.throws(() => assertTarget(identity, { ...values, NEXT_PUBLIC_API_URL: 'http://external.example/api' }, owner, r.h));
});
test('original Prisma Date parameters become UTC timestamp text without local timezone serialization', () => {
  const timestamp = new Date('2026-11-29T01:02:03.456Z');
  assert.deepEqual(utcParameters([timestamp, 'unchanged', 1, true]), ['2026-11-29T01:02:03.456', 'unchanged', 1, true]);
});
test('temporary changes journal before apply and restore after HTTP or uncertain write failure', async () => {
  for (const failingPhase of ['apply', 'action', null]) {
    const events = [];
    const op = temporaryChange({ prepare: async () => { events.push('journal'); return 'original'; },
      apply: async () => { events.push('CAS'); if (failingPhase === 'apply') throw Error('uncertain'); },
      restore: async state => { assert.equal(state, 'original'); events.push('restore-marker'); }, complete: async () => { events.push('restored'); } },
    async () => { events.push('HTTP'); if (failingPhase === 'action') throw Error('HTTP failed'); });
    if (failingPhase) await assert.rejects(op); else await op;
    assert.equal(events[0], 'journal'); assert.deepEqual(events.slice(-2), ['restore-marker', 'restored']);
  }
  let complete = false;
  await assert.rejects(temporaryChange({ prepare: async () => ({}), apply: async () => {}, restore: async () => { throw Error('CAS conflict'); },
    complete: async () => { complete = true; } }, async () => {}));
  assert.equal(complete, false, 'Failed restoration must retain unresolved journal');
});
test('complete matrix exercises existing-key-only POST, metrics, original trace, attachment and both revocations', async () => {
  const { r, privateKey } = fixture(), result = await runAcceptance(r); assert.equal(result.status, 'PASS', JSON.stringify(result));
  const posts = r.h.requests.filter(q => q.method === 'POST'); assert.equal(posts.length, 10);
  assert.ok(posts.every(q => /_(replay|conflict)$/.test(q.name)));
  for (const prefix of ['membership', 'assignment']) for (const route of ['list', 'detail', 'export']) {
    assert.ok(result.requests.some(q => q.name === prefix + '_revoked_' + route && q.status === 403));
  }
  assert.ok(result.requests.some(q => q.name === 'other_owner_detail' && q.status === 404));
  assert.ok(result.checks.some(c => c.name === 'q1_export_allowed' && c.role === 'admin' && c.attachment === true));
  assert.ok(result.checks.some(c => c.name === 'q5_export_denied' && c.role === 'user' && c.expected === 403 && c.attachment === false));
  assert.equal(result.requests.filter(q => q.name.endsWith('_export_context')).length, 5);
  assert.ok(!JSON.stringify(result).includes(privateKey)); assert.ok(!JSON.stringify(result).includes('PRIVATE_COOKIE'));
});
test('export status must match real context rights; rejection cannot carry attachment', async () => {
  for (const [name, status] of [['q1_export', 403], ['q5_export', 200]]) {
    const { r, fail, events } = fixture(); fail(name, status);
    const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.equal(result.stage, name);
    assert.equal(result.lastRequest.status, status); assert.ok(!events.includes('membership_apply'));
  }
  const { r, leakDeniedAttachment } = fixture(); leakDeniedAttachment();
  const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.equal(result.stage, 'q5_export');
});
test('rights are read from context for every slot; missing boolean or either required export cohort fails', async () => {
  for (const [questionId, rights, stage] of [
    ['q5', { role: 'user', allowed: true }, 'export-permission-coverage'],
    ['q1', { role: 'admin', allowed: undefined }, 'q1_export_context'],
  ]) {
    const { r, exportRights } = fixture(); exportRights.set(questionId, rights);
    const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.equal(result.stage, stage);
  }
  const { r, exportRights } = fixture();
  for (const [key, rights] of exportRights) if (rights.role === 'admin') exportRights.set(key, { ...rights, role: 'operator' });
  const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.equal(result.stage, 'export-permission-coverage');
});
test('first failed request stops later requests; revocation failure still restores and records last status', async () => {
  const { r, fail, events } = fixture(); fail('membership_revoked_detail', 200);
  const result = await runAcceptance(r); assert.equal(result.status, 'FAIL');
  assert.equal(result.stage, 'membership_revoked_detail');
  assert.equal(result.lastRequest.name, 'membership_revoked_detail'); assert.equal(result.lastRequest.status, 200);
  assert.ok(events.includes('membership_restore')); assert.ok(!events.includes('assignment_apply'));
});
test('accounting change halts before a second paid path and cannot be reported as zero new executions', async () => {
  const { r, changeAccounting } = fixture(), original = r.h.client;
  r.h.client = async (...args) => { const value = await original(...args); if (args[1] === 'q1_conflict') changeAccounting(); return value; };
  const result = await runAcceptance(r); assert.equal(result.status, 'FAIL'); assert.ok(!r.h.requests.some(q => q.name === 'q2_detail'));
  assert.ok(result.checks.some(c => c.name === 'final-original-accounting-changed-or-unavailable'));
});
test('public request evidence uses a fixed allowlist', () => {
  const safe = publicRequest({ name: 'test', method: 'GET', path: '/safe', correlationId: 'cid', status: 403, expected: 403, pass: true,
    body: 'PRIVATE', token: 'PRIVATE', cookie: 'PRIVATE', requestKey: 'PRIVATE', headers: { authorization: 'PRIVATE' } });
  assert.deepEqual(Object.keys(safe), ['name', 'method', 'path', 'correlationId', 'status', 'expected', 'pass']);
});
