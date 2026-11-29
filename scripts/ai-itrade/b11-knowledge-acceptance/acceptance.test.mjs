import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { main } from './main.mjs';
import { assertTarget } from './runtime.mjs';
import { awaitAnswer } from './questions.mjs';
import { runAcceptance } from './runner.mjs';
import { runCrud } from './crud.mjs';
import { LIMITS, assertBudget, assertHttpCapacity, assertLocations, assertNoNewRuns, failureCode, parseArguments, questionAllowance, safeRequest } from './plan.mjs';

test('pure imports, help and invalid flags cannot resolve original private/DB/HTTP modules', async () => {
  let forbidden = 0, loads = 0;
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (/test-config|test-database|test-seed|b9-test-http|\.local-data|\.env|(^|\/)pg$/.test(specifier)) {
      forbidden++; throw new Error('Private runtime import attempted');
    }
    return next(specifier, context);
  } });
  try {
    await import('./main.mjs?pure-import'); await import('./runtime.mjs?pure-import');
    const dependencies = { loadRuntime: () => { loads++; throw new Error('Must not load'); } };
    for (const argv of [[], ['--help']]) assert.equal((await main(argv, dependencies)).status, 'NOT_RUN');
    for (const argv of [['--questions'], ['--execute', '--bogus'], ['--execute', '--questions', '--questions'], ['--execute', '--execute'], ['--help', '--execute']]) {
      await assert.rejects(main(argv, dependencies));
    }
    assert.equal(loads, 0); assert.equal(forbidden, 0);
  } finally { hooks.deregister(); }
});

test('only explicit execute reaches injected SIMULATED runtime, with questions opt-in separately', async () => {
  assert.deepEqual(parseArguments(['--execute']), { execute: true, questions: false });
  assert.deepEqual(parseArguments(['--execute', '--questions']), { execute: true, questions: true });
  for (const flags of [['--execute'], ['--execute', '--questions']]) {
    const sentinel = new Error('SIMULATED_RUNTIME_BOUNDARY'); let loads = 0;
    await assert.rejects(main(flags, { loadRuntime: async () => ({ createRuntime: async options => {
      loads++; assert.equal(options.questions, flags.length === 2); throw sentinel;
    } }) }), error => error === sentinel);
    assert.equal(loads, 1);
  }
});

test('three-topic ceiling rejects repeat and fourth submit; no configurable relaxation', () => {
  const consume = questionAllowance(); consume('compliance'); consume('market'); consume('operations');
  assert.throws(() => consume('compliance')); assert.throws(() => consume('unlisted'));
  assert.equal(LIMITS.questions, 3); assert.equal(LIMITS.slots, 32); assert.equal(LIMITS.nanos, '1000000000');
});

test('HTTP ceiling is fixed and cannot be exceeded', () => {
  assertHttpCapacity({ length: LIMITS.http - 1 }); assert.throws(() => assertHttpCapacity({ length: LIMITS.http }));
});

test('missing controller 404 failing original no-store assertion is unconnected, never a pass', async () => {
  const requests = [], report = { notConnected: [] };
  const c = { r: { marker: 'synthetic', scope: { enterpriseA: 'syntheticA', enterpriseB: 'syntheticB' }, h: {
    requests, login: async () => {}, anonymous: async name => {
      requests.push({ name, status: 404 }); throw new Error('SIMULATED original no-store check');
    } } }, report, documents: new Map(), name: value => value, pass: () => { throw new Error('Not a pass'); } };
  await assert.rejects(runCrud(c), error => error.code === 'NOT_CONNECTED');
  assert.deepEqual(report.notConnected, ['enterprise-knowledge documents controller']);
});

test('original budget counts reject exhausted slots, B11 limit, money ceiling and malformed counts', () => {
  const counts = { reservations: 24, batchSlots: 0, hardLimitNanos: '1000000000', usedNanos: '100' };
  assertBudget(counts, 3);
  for (const bad of [{ reservations: 30 }, { batchSlots: 6 }, { hardLimitNanos: '1000000001' },
    { usedNanos: '1000000001' }, { usedNanos: '1000000000' }, { reservations: -1 }]) {
    assert.throws(() => assertBudget({ ...counts, ...bad }, 3));
  }
  assertNoNewRuns({ runs: 2, reservations: 2, attempted: 0 }, { runs: 2, reservations: 2, attempted: 1 });
  assert.throws(() => assertNoNewRuns({ runs: 2, reservations: 2 }, { runs: 3, reservations: 2 }));
});

test('waiting reads and refreshes same pending intent a bounded number of times, with delay', async () => {
  let reads = 0, refreshes = 0, delays = 0;
  const pending = { id: 'synthetic', status: 'queued' };
  await assert.rejects(awaitAnswer(pending, { read: async () => { reads++; return pending; },
    refresh: async () => { refreshes++; return pending; }, delay: async ms => { delays++; assert.equal(ms, 5000); } }),
  error => error.code === 'PENDING_TIMEOUT');
  assert.equal(refreshes, LIMITS.refreshes); assert.equal(reads, LIMITS.refreshes + 1); assert.equal(delays, refreshes);
});

test('already answered run makes zero reads/refreshes; failed run is retained without retry', async () => {
  const unexpected = async () => { throw new Error('Should not call'); };
  const answer = { status: 'answered', id: 'synthetic' };
  assert.equal(await awaitAnswer(answer, { read: unexpected, refresh: unexpected, delay: unexpected }), answer);
  await assert.rejects(awaitAnswer({ status: 'failed' }, { read: unexpected, refresh: unexpected, delay: unexpected }),
    error => error.code === 'PROVIDER_FAILED');
});

test('429 stops at failure without HTTP cleanup and never emits underlying sensitive message', async () => {
  let requests = 0;
  const report = await runAcceptance({ evidenceKind: 'SIMULATED_FAULT_ONLY', h: { requests: [] },
    preflight: async () => { requests++; throw new Error('ORIGINAL_RATE_LIMIT_60 secret-cookie-never-log'); } }, { questions: false });
  assert.equal(requests, 1); assert.equal(report.status, 'FAIL'); assert.equal(report.failure.code, 'RATE_LIMIT_STOP');
  assert.ok(!JSON.stringify(report).includes('secret-cookie')); assert.equal(failureCode(new Error('private contents')), 'CHECK_FAILED');
});

test('UTF-16 positions validate exact source slice, including surrogate pairs; stitched text is rejected', () => {
  const text = '甲😀乙\nRow 2\n贸易经营';
  assertLocations({ content: text, locations: [{ start: 1, end: 3, text: '😀' }, { start: 5, end: 10, text: 'Row 2' }] }, text);
  assert.throws(() => assertLocations({ content: text, locations: [{ start: 0, end: 4, text: '甲 乙' }] }, text));
  assert.throws(() => assertLocations({ content: text, locations: [{ start: -1, end: 4, text: '甲😀乙' }] }, text));
});

test('target protection rejects swapped DB, prod, wrong API or relaxed model policy', () => {
  const identity = { database: 'ai_itrade_test', user: 'ai_itrade_test', sessionUser: 'ai_itrade_test', serverPort: 5432 };
  const values = { TEST_DATABASE_URL: 'postgresql://ai_itrade_test:synthetic@127.0.0.1:55440/ai_itrade_test?schema=public',
    NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api', WEB_URL: 'http://127.0.0.1:4775', APP_ENV: 'test', AI_CENTER_MAX_REQUESTS: '32' };
  const owner = { instanceId: 'synthetic', repository: '/synthetic', environment: 'test' }, h = { owner, root: '/synthetic' };
  assertTarget(identity, values, owner, h);
  for (const bad of [{ TEST_DATABASE_URL: values.TEST_DATABASE_URL.replace('55440', '55432') }, { APP_ENV: 'production' },
    { DATABASE_URL: 'forbidden' }, { AI_CENTER_MAX_REQUESTS: '33' }, { NEXT_PUBLIC_API_URL: 'http://example.test/api' }]) {
    assert.throws(() => assertTarget(identity, { ...values, ...bad }, owner, h));
  }
});

test('evidence projection strips arbitrary headers, response bodies, credentials and query strings', () => {
  const safe = safeRequest({ name: 'safe', method: 'GET', path: '/source?email=never@example.test', correlationId: 'safe_cid',
    status: 404, expected: 404, pass: true, headers: { cookie: 'secret' }, body: 'sensitive', email: 'private' });
  assert.ok(!JSON.stringify(safe).match(/secret|sensitive|email|private|headers/));
});
