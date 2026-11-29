// All ports below are in-memory substitutes. No helper/config/DB/HTTP/provider is opened.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { executeAcceptance, sha256 } from './acceptance.mjs';
import { parseArgs, runCli } from './cli.mjs';
import { draftFor, plan, promptVersion, samples } from './samples.mjs';
import { createPortsFromOriginalHelper } from './root-ports.mjs';

const clone = value => structuredClone(value);
const context = { projectId: 'project-test', enterpriseId: 'enterprise-test', workspaceId: 'workspace-test', memberId: 'member-test' };
const admission = () => ({ status: 'PASS', action: 'plan', projectId: context.projectId, nextRequestFits: true,
  budget: { newSlots: 0 }, requestHardLimit: 36, configuredRequestLimit: 36, historicalRowsAndUnknownReservationsPreserved: true });

function fixture(options = {}) {
  let checkpoint, next = 0;
  const tasks = new Map(), generations = new Map(), bodies = new Map(), calls = [];
  const detail = id => clone(generations.get(id));
  const current = recordId => [...generations.values()].find(d => d.generation.recordId === recordId);
  const record = (name, values) => { calls.push({ name, ...values }); };
  const ports = {
    context,
    load: async () => clone(checkpoint),
    save: async value => { checkpoint = clone(value); },
    createTask: async body => {
      record('createTask'); const id = 'task-' + (++next);
      const task = { id, revision: 1, ownerMemberId: context.memberId, enterpriseId: context.enterpriseId,
        synthetic: true, step: body.step, draft: clone(body.draft) };
      tasks.set(id, task);
      if (options.loseCreate) { options.loseCreate = false; throw new Error('secret token response'); }
      return clone(task);
    },
    findTasks: async product => { record('findTasks'); return clone([...tasks.values()].filter(t => t.draft.product === product)); },
    taskDetail: async recordId => {
      const task = clone(tasks.get(recordId)); options.changeTask?.(task); return task;
    },
    taskVersions: async recordId => {
      const task = tasks.get(recordId);
      return [{ revision: task.revision, draft: clone(task.draft), step: 4, actorMemberId: context.memberId }];
    },
    admission: async () => { record('admission'); const value = admission(); options.changeAdmission?.(value); return value; },
    submit: async (recordId, body) => {
      record('submit', { recordId, body: clone(body) }); bodies.set(recordId, clone(body));
      const id = 'generation-' + recordId, runId = 'run-' + recordId;
      const value = { generation: { id, recordId, enterpriseId: context.enterpriseId, sourceRevision: body.expectedSourceRevision,
        sourceIsCurrent: true, language: body.language, requestedByCurrentMember: true, promptVersion,
        status: options.queued || options.noRun ? 'queued' : 'succeeded', resultRevision: options.queued || options.noRun ? 0 : 1,
        runId: options.noRun ? null : runId, outcomeUncertain: false, errorCode: null }, versions: [] };
      if (value.generation.status === 'succeeded') value.versions.push({ revision: 1, text: 'Generated synthetic draft: ' + body.language,
        origin: 'generated', actorMemberId: context.memberId, runId, promptVersion, createdAt: '2026-11-30T01:00:00Z' });
      options.changeSubmit?.(value);
      generations.set(id, clone(value));
      if (options.loseSubmit) { options.loseSubmit = false; throw new Error('Bearer secret raw Provider error'); }
      return clone(value);
    },
    detail: async (_recordId, generationId) => { record('detail'); return detail(generationId); },
    list: async recordId => { record('list'); const d = current(recordId); return { total: d ? 1 : 0, items: d ? [clone(d.generation)] : [] }; },
    refresh: async (_recordId, generationId) => { record('refresh'); const value = detail(generationId); options.changeRefresh?.(value); return value; },
    inspect: async generationId => {
      record('inspect'); const d = generations.get(generationId), g = d.generation, body = bodies.get(g.recordId), task = tasks.get(g.recordId);
      const key = sha256(JSON.stringify([context.projectId, context.enterpriseId, g.recordId, context.memberId, g.sourceRevision, body.requestKey]));
      const evidence = { binding: { id: g.id, recordId: g.recordId, enterpriseId: context.enterpriseId,
        projectId: context.projectId, workspaceId: context.workspaceId, requesterMemberId: context.memberId,
        sourceRevision: g.sourceRevision, language: g.language, promptVersion, idempotencyKey: key, runId: g.runId },
      run: { id: g.runId, projectId: context.projectId, workspaceId: context.workspaceId, memberId: context.memberId,
        idempotencyKey: key, agentCode: 'itrade-marketing-copy-v1', jobId: 'job-' + g.recordId,
        status: g.outcomeUncertain ? 'unknown' : g.status, promptVersion, maxOutputTokens: 1500,
        outputSha256: d.versions[0] ? sha256(d.versions[0].text) : null,
        input: { product: task.draft.product, markets: '东南亚', countries: task.draft.countries.join('、'), language: g.language, goal: task.draft.goal },
        modelCode: 'original-model', providerCode: 'original-provider' },
      traces: [{ id: 'trace-' + g.recordId, projectId: context.projectId, jobId: 'job-' + g.recordId,
        attempt: 1, status: g.status, capabilityCode: 'text.generate', modelCode: 'original-model', providerCode: 'original-provider', completionTokens: 100 }] };
      options.changeEvidence?.(evidence); return evidence;
    },
    saveResult: async (_recordId, generationId, body) => {
      record('saveResult'); const value = generations.get(generationId);
      assert.equal(value.generation.resultRevision, body.expectedResultRevision);
      value.generation.resultRevision = 2; value.versions.push({ ...value.versions[0], revision: 2, origin: 'edited', text: body.text });
      if (options.loseEdit) { options.loseEdit = false; throw new Error('secret response headers'); }
      return detail(generationId);
    },
    exportVersion: async (recordId, generationId, revision) => {
      record('exportVersion'); assert.equal(revision, 2); const d = detail(generationId), task = tasks.get(recordId);
      const result = { format: 'ai-itrade-marketing-result/v1', exportedAt: '2026-11-30T01:00:00Z',
        generation: d.generation, source: { revision: task.revision, draft: clone(task.draft) }, version: clone(d.versions.find(v => v.revision === revision)) };
      options.changeExport?.(result); return result;
    },
    sleep: async () => { record('sleep'); },
  };
  return { ports, options, calls, tasks, generations, checkpoint: () => clone(checkpoint) };
}

const one = { languages: ['en'] };
function reviewFor(state, code = 'en') {
  const row = state.rows[code];
  return { [code]: { generatedSha256: row.generatedSha256, language: row.language,
    languageJudgment: 'accepted-for-synthetic-test', reviewerNote: 'Port substitute review; no linguistic quality claim.',
    editedText: row.generatedText + '\nHuman edited synthetic acceptance note.' } };
}

test('default/plan and imports are pure; unsafe CLI fails before opening ports', async () => {
  let opens = 0; const output = [];
  assert.equal(await runCli([], { openPorts: async () => { opens++; }, output: x => output.push(x) }), 0);
  assert.equal(await runCli(['plan'], { openPorts: async () => { opens++; }, output: () => {} }), 0);
  assert.equal(opens, 0); assert.equal(JSON.parse(output[0]).networkRequests, 0);
  for (const args of [['execute'], ['plan', '--execute'], ['--execute', '--unknown', 'x'], ['--execute', '--language', 'ar'],
    ['--execute', '--session', '../x'], ['--execute', '--language', 'en', '--language', 'th'], ['--execute', '--review']]) assert.throws(() => parseArgs(args));
  assert.throws(() => parseArgs(['--execute', '--session', '12345678901234567']));
  const script = `globalThis.fetch=()=>{throw Error('network forbidden')};await import(${JSON.stringify(new URL('./cli.mjs', import.meta.url).href)});await import(${JSON.stringify(new URL('./root-ports.mjs', import.meta.url).href)});`;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], { stdio: 'pipe' });
  const source = readFileSync(new URL('./root-ports.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes("await import('../b9-test-http.mjs')"));
});

test('five synthetic contracts use original Chinese language values, never ISO API values', () => {
  assert.deepEqual(samples.map(s => s.language), ['中文', '英语', '印尼语', '泰语', '越南语']);
  assert.deepEqual(samples.map(s => s.code), ['zh-CN', 'en', 'id', 'th', 'vi']);
  assert.equal(plan().status, 'PLAN_ONLY');
  for (const sample of samples) {
    const draft = draftFor(sample, context.enterpriseId, 'b12-five');
    assert.deepEqual(draft.languages, [sample.language]); assert.ok(draft.product.length <= 70);
    assert.ok(draftFor(sample, context.enterpriseId, '1234567890123456').product.length <= 70);
  }
});

test('sequential five-language original-path port contract pauses for actual-text review, then edits/reloads/exports', async () => {
  const f = fixture(); let state = await executeAcceptance(f.ports);
  assert.equal(state.status, 'REVIEW_PENDING'); assert.equal(f.calls.filter(c => c.name === 'submit').length, 5);
  assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 0);
  assert.deepEqual(f.calls.filter(c => ['admission', 'submit'].includes(c.name)).map(c => c.name), Array(5).fill(['admission', 'submit']).flat());
  const reviews = Object.assign({}, ...samples.map(s => reviewFor(state, s.code)));
  state = await executeAcceptance(f.ports, { reviews });
  assert.equal(state.status, 'HTTP_CHAIN_VERIFIED');
  assert.equal(f.calls.filter(c => c.name === 'submit').length, 5); assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 5);
  assert.equal(f.calls.filter(c => c.name === 'exportVersion').length, 5);
  for (const row of Object.values(state.rows)) {
    assert.equal(row.original.traceIds.length, 1); assert.equal(row.savedEditRevision, 2);
    assert.equal(row.export.textSha256, row.savedEditSha256); assert.equal(row.export.versionMatches, true);
  }
  await executeAcceptance(f.ports, { reviews });
  assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 5); assert.equal(f.calls.filter(c => c.name === 'submit').length, 5);
});

test('lost create and lost submit recover original task/request by reads, without another create/submit/key', async () => {
  for (const option of ['loseCreate', 'loseSubmit']) {
    const f = fixture({ [option]: true }); let state = await executeAcceptance(f.ports, one);
    assert.equal(state.status, 'FAIL');
    state = await executeAcceptance(f.ports, one);
    assert.equal(state.status, 'REVIEW_PENDING');
    assert.equal(f.calls.filter(c => c.name === 'createTask').length, 1);
    assert.equal(f.calls.filter(c => c.name === 'submit').length, 1);
    const row = state.rows.en; assert.equal(f.calls.find(c => c.name === 'submit').body.requestKey, row.requestKey);
  }
});

test('unrecoverable submit intent stops without another POST or a new requestKey', async () => {
  const f = fixture({ loseSubmit: true }); await executeAcceptance(f.ports, one); f.generations.clear();
  const state = await executeAcceptance(f.ports, one);
  assert.equal(state.status, 'FAIL'); assert.equal(state.rows.en.failure.code, 'SUBMIT_UNCERTAIN');
  assert.equal(f.calls.filter(c => c.name === 'submit').length, 1);
});

test('lost edit is recovered from the saved revision; no duplicate edit or model request', async () => {
  const f = fixture({ loseEdit: true }); const waiting = await executeAcceptance(f.ports, one), reviews = reviewFor(waiting);
  assert.equal((await executeAcceptance(f.ports, { ...one, reviews })).status, 'FAIL');
  const state = await executeAcceptance(f.ports, one);
  assert.equal(state.status, 'PARTIAL_CHAIN_VERIFIED');
  assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 1); assert.equal(f.calls.filter(c => c.name === 'submit').length, 1);
});

test('reviews cannot trigger fresh paid submissions, and late bound Runs can resume after a polling bound', async () => {
  const f = fixture();
  await assert.rejects(executeAcceptance(f.ports, { ...one, reviews: { en: {} } }), /REVIEW_REQUIRES_EXISTING_GENERATED_RESULT/);
  assert.equal(f.calls.length, 0);
  const q = fixture({ queued: true }); await executeAcceptance(q.ports, { ...one, maxRefresh: 0 });
  q.options.changeRefresh = d => {
    d.generation.status = 'succeeded'; d.generation.resultRevision = 1;
    d.versions = [{ revision: 1, text: 'Late bound original draft', origin: 'generated', actorMemberId: context.memberId,
      runId: d.generation.runId, promptVersion, createdAt: '2026-11-30T01:00:00Z' }];
    q.generations.set(d.generation.id, clone(d));
  };
  const state = await executeAcceptance(q.ports, one);
  assert.equal(state.status, 'REVIEW_PENDING'); assert.equal(q.calls.filter(c => c.name === 'submit').length, 1);
});

test('original admission rejects false fits, exhausted new slots, wrong cap/project and failed plan before submit', async () => {
  for (const changeAdmission of [a => { a.nextRequestFits = false; }, a => { a.budget.newSlots = 8; },
    a => { a.configuredRequestLimit = 32; }, a => { a.projectId = 'foreign-project'; }, a => { a.status = 'FAIL'; }]) {
    const f = fixture({ changeAdmission }); const state = await executeAcceptance(f.ports, one);
    assert.equal(state.status, 'FAIL'); assert.equal(f.calls.filter(c => c.name === 'submit').length, 0);
  }
});

test('queued is bounded and unbound refresh never submits; failed/unknown stop before later languages', async () => {
  const queued = fixture({ queued: true });
  let state = await executeAcceptance(queued.ports, { ...one, maxRefresh: 2 });
  assert.equal(state.status, 'FAIL'); assert.equal(state.rows.en.failure.code, 'POLL_BOUND_REACHED');
  assert.equal(queued.calls.filter(c => c.name === 'refresh').length, 2);
  const unbound = fixture({ noRun: true }); state = await executeAcceptance(unbound.ports, one);
  assert.equal(state.rows.en.failure.code, 'UNBOUND_RUN_UNCERTAIN'); assert.equal(unbound.calls.filter(c => c.name === 'refresh').length, 0);
  for (const uncertain of [false, true]) {
    const f = fixture({ changeSubmit: d => { d.generation.status = 'failed'; d.generation.errorCode = 'MODEL_FAILED'; d.generation.outcomeUncertain = uncertain; } });
    state = await executeAcceptance(f.ports);
    assert.equal(state.status, 'FAIL'); assert.equal(Object.keys(state.rows).length, 1);
    assert.equal(state.rows['zh-CN'].observed.outcomeUncertain, uncertain);
    assert.equal(state.rows['zh-CN'].originalObserved.status, uncertain ? 'unknown' : 'failed');
  }
});

test('source/enterprise/language/member/Run/prompt mismatch fails closed', async () => {
  const mutations = [d => { d.generation.sourceRevision++; }, d => { d.generation.enterpriseId = 'foreign'; },
    d => { d.generation.language = 'en'; }, d => { d.generation.requestedByCurrentMember = false; },
    d => { d.generation.promptVersion = 'other'; }, d => { d.versions[0].runId = 'foreign'; }];
  for (const changeSubmit of mutations) {
    const f = fixture({ changeSubmit }); const state = await executeAcceptance(f.ports, one);
    assert.equal(state.status, 'FAIL'); assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 0);
  }
  const f = fixture({ changeTask: task => { task.revision++; } });
  assert.equal((await executeAcceptance(f.ports, one)).status, 'FAIL'); assert.equal(f.calls.filter(c => c.name === 'submit').length, 0);
});

test('original Run/Trace identity, input language, request key, output bound and status are asserted', async () => {
  for (const changeEvidence of [e => { e.run.memberId = 'foreign'; }, e => { e.run.idempotencyKey = 'other'; },
    e => { e.run.input.language = 'en'; }, e => { e.run.maxOutputTokens = 1501; }, e => { e.traces[0].completionTokens = 1501; },
    e => { e.traces[0].jobId = 'foreign'; }, e => { e.traces = []; }, e => { e.run.status = 'unknown'; },
    e => { e.run.outputSha256 = 'wrong-output'; }, e => { e.traces[0].attempt = null; }]) {
    const f = fixture({ changeEvidence }); assert.equal((await executeAcceptance(f.ports, one)).status, 'FAIL');
  }
});

test('review requires actual generated digest and explicit changed human text; export must match selected version', async () => {
  for (const mutation of [r => { r.generatedSha256 = 'wrong'; }, r => { r.language = 'en'; },
    r => { r.languageJudgment = 'unicode-pass'; }, (r, row) => { r.editedText = row.generatedText; }]) {
    const f = fixture(), state = await executeAcceptance(f.ports, one), reviews = reviewFor(state);
    mutation(reviews.en, state.rows.en);
    assert.equal((await executeAcceptance(f.ports, { ...one, reviews })).status, 'FAIL');
    assert.equal(f.calls.filter(c => c.name === 'saveResult').length, 0);
  }
  for (const changeExport of [x => { x.version.revision = 1; }, x => { x.source.revision++; },
    x => { x.version.text = 'different'; }, x => { x.generation.runId = 'foreign'; }]) {
    const f = fixture({ changeExport }), state = await executeAcceptance(f.ports, one);
    assert.equal((await executeAcceptance(f.ports, { ...one, reviews: reviewFor(state) })).status, 'FAIL');
  }
});

test('normalized failures and CLI summary never expose raw errors, headers or generated text', async () => {
  const f = fixture({ loseSubmit: true }), output = [];
  const exit = await runCli(['--execute', '--language', 'en'], { openPorts: async () => f.ports, output: x => output.push(x) });
  assert.equal(exit, 1); assert.ok(!output.join('').includes('Bearer')); assert.ok(!JSON.stringify(f.checkpoint()).includes('secret'));
  assert.equal(JSON.parse(output[0]).rows.en.failure.code, 'CONTRACT_OR_PORT_FAILURE');
});

test('original-helper adapter uses frozen routes/statuses and projects only original read-only Run/Trace evidence', async () => {
  const requests = [], sql = [];
  const h = { root: '/synthetic-repo', directory: '/synthetic-private', owner: { instanceId: 'instance-test' }, projectId: context.projectId,
    fixture: { enterprises: [{ id: context.enterpriseId, workspaceId: context.workspaceId }] }, actor: () => ({ id: context.memberId }),
    login: async index => assert.equal(index, 0), persist: () => {},
    client: async (index, name, path, expected, options) => {
      assert.equal(index, 0); requests.push({ name, path, expected, options });
      return { data: path.includes('page=') ? { items: [], total: 0 } : {} };
    },
    sql: async (query, parameters) => {
      assert.equal(query.query_timeout, 10000); assert.match(query.text, /^SELECT /);
      assert.ok(!/\b(?:UPDATE|INSERT|DELETE|CREATE|ALTER|DROP)\b/.test(query.text)); sql.push({ query, parameters });
      return { rows: query.text.includes('FROM ai_itrade_marketing_generation') ? [{ id: 'generation-test',
        projectId: context.projectId, enterpriseId: context.enterpriseId, workspaceId: context.workspaceId,
        requesterMemberId: context.memberId, recordId: 'record-test', sourceRevision: 1, language: '英语', promptVersion,
        idempotencyKey: 'key-test', runId: 'run-test', originalRunId: 'run-test', runProjectId: context.projectId,
        runWorkspaceId: context.workspaceId, runMemberId: context.memberId, runIdempotencyKey: 'key-test',
        jobId: 'job-test', runStatus: 'succeeded', output: ' original output ', maxOutputTokens: '1500', promptLine: 'Prompt version: itrade-marketing-copy/v1.' }]
        : [{ id: 'trace-test', status: 'succeeded' }] };
    },
  };
  let plans = 0;
  const p = await createPortsFromOriginalHelper(h, 'b12-five', { planOriginal: async () => { plans++; return admission(); } });
  await p.createTask({ marker: 'draft' }); await p.taskDetail('record-test'); await p.taskVersions('record-test');
  await p.submit('record-test', { marker: 'submit' }); await p.detail('record-test', 'generation-test');
  await p.refresh('record-test', 'generation-test'); await p.saveResult('record-test', 'generation-test', { marker: 'edit' });
  await p.list('record-test'); await p.exportVersion('record-test', 'generation-test', 2); await p.admission();
  assert.equal(plans, 1);
  assert.deepEqual(requests.map(r => [r.options.method ?? 'GET', r.expected]),
    [['POST', 201], ['GET', 200], ['GET', 200], ['POST', 201], ['GET', 200], ['POST', 201], ['PATCH', 200], ['GET', 200], ['GET', 200]]);
  assert.ok(requests.every(r => r.path.startsWith('/client/plugins/ai-itrade/marketing-')));
  assert.equal(requests[5].path, '/client/plugins/ai-itrade/marketing-generation/record-test/requests/generation-test/refresh');
  assert.deepEqual(requests[5].options.body, { enterpriseId: context.enterpriseId });
  assert.match(requests[8].path, /\/versions\/2\/export\?enterpriseId=enterprise-test$/);
  const evidence = await p.inspect('generation-test'); assert.equal(evidence.run.promptVersion, promptVersion);
  assert.equal(evidence.run.outputSha256, sha256('original output')); assert.equal(evidence.run.output, undefined);
  assert.equal(evidence.run.maxOutputTokens, 1500); assert.equal(evidence.traces[0].id, 'trace-test');
  assert.deepEqual(sql[0].parameters, ['generation-test', context.projectId, context.enterpriseId, context.workspaceId, context.memberId]);
  assert.ok(sql.every(s => !s.query.text.includes('credential_ref') && !s.query.text.includes('SELECT *')));
});
