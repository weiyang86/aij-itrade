// Source/port contract checks only. Import does not load configuration or make requests.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const plugin = 'apps/api/src/plugins/ai-itrade/';
const components = 'apps/web/app/ai-itrade/_components/';
const wire = value => JSON.parse(JSON.stringify(value));

function loader(root) {
  const require = createRequire(resolve(root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true,
    compilerOptions: { module: 'commonjs', moduleResolution: 'node', jsx: 'react-jsx' } });
  return path => require(resolve(root, path));
}
function port(factory, Fence, respond) {
  const calls = [], fence = new Fence(); fence.activate();
  const api = factory(async (path, init) => {
    calls.push({ path, method: init.method ?? 'GET', body: init.body && JSON.parse(init.body), cache: init.cache });
    return wire(await respond(path, init));
  }, fence);
  return { api, calls, fence };
}

/** C's checked-in wire sample is tied to its ACTUAL Controller/service, not a UI factory.
 * Run only the existing producer test before consuming it; never substitute another schema.
 */
function verifyTradeProducer(root) {
  const require = createRequire(resolve(root, 'apps/api/package.json'));
  const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'TZ']
    .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern=T1 serialized success samples',
    '-r', require.resolve('ts-node/register'), 'src/plugins/ai-itrade/trade-collaboration/collaboration.test.ts'], {
    cwd: resolve(root, 'apps/api'), env: { ...env, TS_NODE_TRANSPILE_ONLY: 'true' }, encoding: 'utf8', timeout: 60000,
  });
  assert.equal(result.status, 0, 'Actual C Controller serialization test failed: ' + (result.stderr || result.stdout));
  assert.match(result.stdout, /# pass 1\b/, 'Producer test must really execute, not silently match zero tests');
}

async function tradeContracts(root) {
  verifyTradeProducer(root);
  const load = loader(root), { tradeCollaborationContractSamples: s } = load(plugin + 'trade-collaboration/contract-samples.ts');
  const { createTradeCollaborationApi } = load(components + 'trade-collaboration/api.ts');
  const { createTradeCollaborationController } = load(components + 'trade-collaboration/state.ts');
  const { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const make = (snapshot = s.read, members = s.members) => {
    const p = port(createTradeCollaborationApi, SideEffectFence, (path, init) => init.method === 'PUT' ? s.assigned
      : init.method === 'DELETE' ? s.revoked : path.includes('/members?') ? members : snapshot);
    const controller = createTradeCollaborationController({ api: p.api, enterpriseId: s.query.enterpriseId, recordId: s.read.recordId,
      memberId: 'manager-A', permissions: { view: true, operate: true, assign: true } });
    return { ...p, controller };
  };
  const p = make(); await p.controller.start();
  assert.equal(p.controller.getSnapshot().loaded, true);
  assert.deepEqual(p.controller.getSnapshot().snapshot, s.read);
  assert.deepEqual(p.controller.getSnapshot().members, s.members.members);
  p.controller.select(s.members.members[0].memberId); p.controller.assign(); await p.controller.confirm();
  assert.deepEqual(p.controller.getSnapshot().snapshot, s.assigned);
  p.controller.revoke(s.members.members[0].memberId); await p.controller.confirm();
  assert.deepEqual(p.controller.getSnapshot().snapshot, s.revoked);
  assert.deepEqual(p.calls.map(c => [c.path, c.method]), [
    [s.base + '?enterpriseId=enterprise-A', 'GET'], [s.base + '/members?enterpriseId=enterprise-A', 'GET'],
    [s.base + '/members/member-B', 'PUT'], [s.base + '/members/member-B', 'DELETE'],
  ]);
  assert.deepEqual(p.calls[2].body, s.assignRequest); assert.deepEqual(p.calls[3].body, s.revokeRequest);
  assert.ok(p.calls.every(c => c.cache === 'no-store'));
  const empty = make(s.read, { ...wire(s.members), members: [] }); await empty.controller.start();
  assert.equal(empty.controller.getSnapshot().loaded, true); assert.deepEqual(empty.controller.getSnapshot().members, []);
  let negatives = 0;
  for (const [snapshot, members] of [
    [s.read, s.members.members], [s.read, { ...wire(s.members), members: undefined, items: s.members.members, total: 2, page: 1, pageSize: 20 }],
    [{ ...wire(s.read), document: undefined, task: s.read.document }, s.members],
    [{ ...wire(s.read), revision: s.read.document.revision }, s.members],
    [{ ...wire(s.read), enterpriseId: 'enterprise-B' }, s.members],
    [{ ...wire(s.read), assignees: {} }, s.members],
  ]) {
    const bad = make(snapshot, members); await bad.controller.start();
    assert.equal(bad.controller.getSnapshot().loaded, false); assert.equal(bad.controller.getSnapshot().snapshot, null); negatives++;
  }
  const httpValidator = createHttpPayloadValidator({ root, includeShared: false });
  const context = new Map([['trade-members', { data: s.members }], ['trade-read-revision', { data: s.read }], ['trade-assign', { data: s.assigned }]]);
  for (const [id, data, path, body, method] of [
    ['trade-read-revision', s.read, s.base + '?enterpriseId=enterprise-A', undefined, 'GET'],
    ['trade-assign', s.assigned, s.base + '/members/member-B', s.assignRequest, 'PUT'],
    ['trade-revoke', s.revoked, s.base + '/members/member-B', s.revokeRequest, 'DELETE'],
  ]) await httpValidator({ case: { id, method }, spec: { path, body, expected: 200 }, result: { data }, context,
    identity: { actors: { manager: { memberId: 'manager-A' } } } });
  return { status: 'PASS', producer: 'actual Controller/service existing T1 target', consumer: 'createTradeCollaborationApi + public state controller', negatives };
}

async function sharedContracts(root, sharedRoot) {
  const samplePath = plugin + 'shared-knowledge-questions/contract-sample.ts';
  if (!existsSync(resolve(sharedRoot, samplePath))) return { status: 'NOT_RUN', reason: 'A actual serializedContractSample module not integrated; supply --shared-root registered A source tree' };
  // Explicit cross-worktree read only source seam; no copy, private config or env access.
  const loadA = loader(sharedRoot), load = loader(root);
  const { serializedContractSample, sampleService, sampleRequest } = loadA(samplePath);
  const s = await serializedContractSample(), e = s.detail.source.enterpriseId, id = s.detail.question.id;
  const { createSharedKnowledgeQuestionsApi } = loadA(components + 'shared-knowledge-questions/api.ts');
  const model = loadA(components + 'shared-knowledge-questions/model.ts');
  const { createSharedKnowledgeQuestionsController } = loadA(components + 'shared-knowledge-questions/state.ts');
  const { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const respond = (path, init) => init.method === 'POST' ? s.submitted : path.includes('/sources?')
    ? (new URL(path, 'http://contract.invalid').searchParams.get('page') === '2' ? s.sourcePage2 : s.sources)
    : path.includes('/source?') ? s.original : path.includes('/export?') ? s.exported : path.includes('/questions?') ? s.history : s.detail;
  const p = port(createSharedKnowledgeQuestionsApi, SideEffectFence, respond), exports = [];
  const controller = createSharedKnowledgeQuestionsController({ api: p.api, enterpriseId: e,
    permissions: { view: true, operate: true, export: true }, onExport: value => p.fence.deliver(value, v => exports.push(v)) });
  await controller.start(); assert.deepEqual(controller.getSnapshot().sources, s.sources); assert.deepEqual(controller.getSnapshot().history, s.history);
  await controller.loadSources(2); assert.deepEqual(controller.getSnapshot().sources, s.sourcePage2);
  await controller.loadSources(1); controller.selectSource(s.detail.source.id); controller.setQuery(s.detail.query);
  await controller.submit(); assert.deepEqual(controller.getSnapshot().result, s.submitted);
  await controller.open(id); assert.deepEqual(controller.getSnapshot().result, s.detail);
  await controller.openSource(); assert.deepEqual(controller.getSnapshot().original, s.original);
  await controller.exportQuestion(); assert.deepEqual(exports, [s.exported]);
  const q = '?enterpriseId=' + e, base = '/client/plugins/ai-itrade/shared-knowledge-questions';
  assert.deepEqual(p.calls.map(c => [c.path, c.method]), [
    [base + '/sources' + q + '&page=1&pageSize=20', 'GET'], [base + '/questions' + q + '&page=1&pageSize=20', 'GET'],
    [base + '/sources' + q + '&page=2&pageSize=20', 'GET'], [base + '/sources' + q + '&page=1&pageSize=20', 'GET'],
    [base + '/questions', 'POST'], [base + '/questions/' + id + q, 'GET'],
    [base + '/questions/' + id + '/source' + q, 'GET'], [base + '/questions/' + id + '/export' + q, 'GET'],
  ]);
  assert.equal(p.calls[4].body.publicationId, s.detail.source.id); assert.equal(p.calls[4].body.question, s.detail.query);
  assert.ok(p.calls.every(c => c.cache === 'no-store'));
  // All negatives minimally corrupt real serialized responses; validators are the UI's exports.
  let negatives = 0;
  for (const bad of [s.sources.items, { ...wire(s.sources), items: {} }, { ...wire(s.sources), page: 2 },
    { ...wire(s.sources), total: 0 }, { ...wire(s.sources), pageSize: 10 }, { ...wire(s.sources), items: [...s.sources.items, ...s.sources.items] }]) {
    assert.throws(() => model.page(bad, 1, v => model.source(v, e), v => v.id)); negatives++;
  }
  for (const bad of [s.history.items, { ...wire(s.history), items: {} }, { ...wire(s.history), total: -1 }]) {
    assert.throws(() => model.page(bad, 1, v => model.summary(v, e), v => v.question.id)); negatives++;
  }
  for (const bad of [{ ...wire(s.detail), source: { ...wire(s.detail.source), enterpriseId: 'enterprise-B' } },
    { ...wire(s.detail), question: { ...wire(s.detail.question), answer: null } }]) {
    assert.throws(() => model.question(bad, id, undefined, e)); negatives++;
  }
  const changed = wire(s.original); changed.original.content += '篡改';
  await assert.rejects(model.original(changed, s.detail, new AbortController().signal)); negatives++;
  assert.throws(() => model.exportData({ ...wire(s.exported), answer: '篡改' }, s.detail, e)); negatives++;
  // Empty HISTORY comes from the same real service/DTO projection, not hand-built pagination.
  const history2 = wire(await sampleService().list(sampleRequest(), { enterpriseId: e, page: '2', pageSize: '20' }));
  assert.deepEqual(model.page(history2, 2, v => model.summary(v, e), v => v.question.id).items, []);
  const httpValidator = createHttpPayloadValidator({ root, sharedRoot, includeTrade: false });
  for (const call of p.calls.filter(c => c.method === 'GET')) {
    await httpValidator({ case: { id: 'sample-consumer' }, spec: { path: call.path, expected: 200 },
      result: { data: wire(await respond(call.path, {})) }, context: new Map([['shared-detail', { data: s.detail }]]) });
  }
  return { status: 'PASS', producer: 'A serializedContractSample actual Service/DTO projection (owner port substitute)',
    consumer: 'actual createSharedKnowledgeQuestionsApi + state + model + fence export sink', negatives };
}

async function errorContracts(root, sharedRoot) {
  const load = loader(root), require = createRequire(resolve(root, 'apps/api/package.json'));
  const { HttpException } = require('@nestjs/common');
  const { ITradeExceptionFilter } = load(plugin + 'ai-itrade-exception.filter.ts');
  const { createTradeCollaborationApi } = load(components + 'trade-collaboration/api.ts');
  const { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const hasShared = existsSync(resolve(sharedRoot, components + 'shared-knowledge-questions/api.ts'));
  const loadA = hasShared && loader(sharedRoot);
  const factories = [createTradeCollaborationApi, ...(hasShared ? [loadA(components + 'shared-knowledge-questions/api.ts').createSharedKnowledgeQuestionsApi] : [])];
  const statuses = [400, 401, 403, 404, 409, 410, 429, 503];
  for (const status of statuses) {
    let envelope; const headers = {}, response = { setHeader: (k, v) => { headers[k] = v; }, end: body => { envelope = JSON.parse(body); } };
    await new ITradeExceptionFilter().catch(new HttpException('must not echo private detail', status), { switchToHttp: () => ({
      getResponse: () => response, getRequest: () => ({ correlationId: 'b14-contract-cid', headers: {} }),
    }) });
    assert.equal(response.statusCode, status); assert.equal(envelope.success, false); assert.equal(envelope.data, null);
    assert.equal(envelope.error.correlationId, 'b14-contract-cid'); assert.match(headers['Cache-Control'], /private.*no-store/);
    assert.ok(!JSON.stringify(envelope).includes('must not echo'));
    for (const factory of factories) {
      const fence = new SideEffectFence(); fence.activate(); let denied = 0;
      const api = factory(async () => { throw Object.assign(new Error(envelope.message), { status }); }, fence, () => denied++);
      await assert.rejects(api.read('enterprise-A', 'record-A'), error => error.status === status);
      assert.equal(denied, [401, 403].includes(status) ? 1 : 0);
      if (denied) assert.throws(() => fence.begin()); else assert.doesNotThrow(() => fence.begin());
    }
    if (hasShared) {
      const failure = loadA(components + 'shared-knowledge-questions/model.ts').failure({ status });
      assert.equal(failure.purge, [401, 403, 404, 409, 410].includes(status));
    }
  }
  return { status: 'PASS', producer: 'actual ITradeExceptionFilter', consumer: 'injected ClientApi failure + real adapter/fence', statuses, adapters: factories.length, realHttp: false };
}

/** PDF binding is supplied by root after B exists: real producer and actual client acceptance.
 * Do not invent B DTOs, page offsets, parser limits or success samples in this tool.
 */
export async function runContracts({ root = repository, sharedRoot = root, pdfBinding } = {}) {
  const groups = {};
  for (const [name, run] of Object.entries({ trade: () => tradeContracts(root), shared: () => sharedContracts(root, sharedRoot), errors: () => errorContracts(root, sharedRoot),
    pdf: async () => {
      if (!pdfBinding) return { status: 'NOT_RUN', reason: 'B actual producer/client binding not supplied' };
      const binding = await import(pathToFileURL(resolve(pdfBinding)).href);
      assert.equal(typeof binding.runPdfContracts, 'function');
      const result = await binding.runPdfContracts({ root });
      assert.equal(result.status, 'PASS');
      for (const key of ['text', 'utf16Pages', 'damaged', 'noText', 'overLimit', 'clientAdapter', 'download']) assert.equal(result.checks?.[key], true, 'Missing actual B check: ' + key);
      assert.ok(result.producerSource && result.consumerSource, 'B actual source references required');
      return result;
    },
  })) {
    try { groups[name] = await run(); }
    catch (error) { groups[name] = { status: 'FAIL', reason: error.message }; }
  }
  return { status: Object.values(groups).some(g => g.status === 'FAIL') ? 'FAIL' : Object.values(groups).some(g => g.status === 'NOT_RUN') ? 'NOT_RUN' : 'PASS',
    kind: 'PORT_CONTRACT_ONLY', realHttp: false, database: false, modelRequests: 0, groups };
}

/** Consume ACTUAL HTTP payloads through the same UI validators/adapters as the sample checks.
 * The injected ClientApi returns an already obtained HTTP payload: it never sends a second
 * request or claims to authenticate. Root still asserts expected content/side effects/audits.
 */
export function createHttpPayloadValidator({ root = repository, sharedRoot = root, includeShared = true, includeTrade = true } = {}) {
  const load = loader(root), { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const loadA = includeShared && loader(sharedRoot);
  const a = includeShared ? {
    model: loadA(components + 'shared-knowledge-questions/model.ts'),
    factory: loadA(components + 'shared-knowledge-questions/api.ts').createSharedKnowledgeQuestionsApi,
  } : null;
  const c = includeTrade ? {
    factory: load(components + 'trade-collaboration/api.ts').createTradeCollaborationApi,
    controller: load(components + 'trade-collaboration/state.ts').createTradeCollaborationController,
  } : null;
  return async ({ case: target, spec, result, context, identity }) => {
    if (spec.expected >= 400) return true; // Executor already checks original error envelope/CID/no bytes.
    const url = new URL(spec.path, 'http://contract.invalid'), parts = url.pathname.split('/'), signal = new AbortController().signal;
    if (a && url.pathname.startsWith('/client/plugins/ai-itrade/shared-knowledge-questions/')) {
      const enterpriseId = url.searchParams.get('enterpriseId'), id = parts[6];
      const p = port(a.factory, SideEffectFence, () => result.data);
      let value;
      if (parts[5] === 'sources' || parts.length === 6) {
        const page = Number(url.searchParams.get('page') ?? 1), pageSize = Number(url.searchParams.get('pageSize') ?? 20);
        value = await p.api[parts[5] === 'sources' ? 'sources' : 'list'](enterpriseId, page, pageSize, signal);
        a.model.page(value, page, v => parts[5] === 'sources' ? a.model.source(v, enterpriseId) : a.model.summary(v, enterpriseId),
          v => parts[5] === 'sources' ? v.id : v.question.id);
      } else if (parts[7] === 'source' || parts[7] === 'export') {
        const selected = context.get('shared-detail')?.data;
        assert.ok(selected, 'Actual earlier shared-detail required for source/export');
        if (parts[7] === 'source') {
          value = await p.api.source(enterpriseId, id, signal); await a.model.original(value, selected, signal);
        } else {
          value = await p.api.exportQuestion(enterpriseId, id, signal); a.model.exportData(value, selected, enterpriseId);
          let received = false; p.fence.deliver(value, () => { received = true; }); assert.equal(received, true);
        }
      } else {
        value = await p.api.read(enterpriseId, id, signal); a.model.question(value, id, undefined, enterpriseId);
      }
      assert.equal(p.calls.length, 1); assert.equal(p.calls[0].path, spec.path, 'Actual frontend route must equal actual HTTP route');
    }
    if (c && ['trade-read-revision', 'trade-assign', 'trade-revoke'].includes(target.id)) {
      const read = target.id === 'trade-read-revision' ? result.data : context.get('trade-read-revision')?.data;
      const members = context.get('trade-members')?.data;
      assert.ok(read && members, 'Both actual Controller HTTP responses required');
      // Revoke starts from the actual successful assign snapshot, preserving actual CAS.
      const before = target.id === 'trade-revoke' ? context.get('trade-assign')?.data : read;
      assert.ok(before);
      const p = port(c.factory, SideEffectFence, (path, init) => init.method === 'PUT' || init.method === 'DELETE' ? result.data
        : path.includes('/members?') ? members : before);
      const controller = c.controller({ api: p.api, enterpriseId: read.enterpriseId, recordId: read.recordId,
        memberId: identity.actors.manager.memberId, permissions: { view: true, operate: true, assign: true } });
      await controller.start(); assert.equal(controller.getSnapshot().loaded, true);
      if (target.id !== 'trade-read-revision') {
        const member = parts.at(-1);
        if (target.id === 'trade-assign') { controller.select(member); controller.assign(); }
        else controller.revoke(member);
        await controller.confirm();
        assert.deepEqual(controller.getSnapshot().snapshot, result.data);
        const call = p.calls.at(-1); assert.equal(call.path, spec.path); assert.equal(call.method, target.method); assert.deepEqual(call.body, spec.body);
      } else assert.deepEqual(controller.getSnapshot().snapshot, result.data);
      controller.dispose();
    }
    return true;
  };
}

export async function main(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    assert.ok(['--root', '--shared-root', '--pdf-binding'].includes(args[i]) && args[i + 1], 'Usage: contracts.mjs [--root path] [--shared-root path] [--pdf-binding module]');
    options[{ '--root': 'root', '--shared-root': 'sharedRoot', '--pdf-binding': 'pdfBinding' }[args[i]]] = resolve(args[i + 1]);
  }
  const result = await runContracts(options); console.log(JSON.stringify(result, null, 2));
  return result.status === 'PASS' ? 0 : result.status === 'NOT_RUN' ? 2 : 1;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main(process.argv.slice(2));
