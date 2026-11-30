// Port contracts only. Import is pure: no env/config, source loading, subprocess or request.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, Module } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ownRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const api = 'apps/api/src/plugins/ai-itrade/pdf-knowledge/';
const ui = 'apps/web/app/ai-itrade/_components/pdf-knowledge/';
const wire = value => JSON.parse(JSON.stringify(value));
const hashFile = path => createHash('sha256').update(readFileSync(path)).digest('hex');

function loadSources(root) {
  // Compiler comes from this worktree's independent dependencies. Source imports resolve
  // normally in the explicitly supplied root; no copying, symlinks or dependency writes.
  const require = createRequire(resolve(ownRoot, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true,
    moduleTypes: { [resolve(root, 'packages/sdk/**/*.ts')]: 'cjs' },
    compilerOptions: { module: 'commonjs', moduleResolution: 'node', jsx: 'react-jsx' } });
  return path => require(resolve(root, path));
}

function sourceSdk(load, root) {
  // SDK source uses ESM-style .js specifiers. Map ONLY its own relative source
  // imports to their actual .ts files during loading, then restore resolution.
  // ts-node's global experimental resolver breaks PDF.js ESM package resolution.
  const previous = Module._resolveFilename, prefix = resolve(root, 'packages/sdk/src') + '/';
  Module._resolveFilename = function(id, parent, ...args) {
    if (id.startsWith('.') && id.endsWith('.js') && parent?.filename.startsWith(prefix)) {
      const source = resolve(dirname(parent.filename), id.slice(0, -3) + '.ts');
      if (existsSync(source)) id = source;
    }
    return Reflect.apply(previous, this, [id, parent, ...args]);
  };
  try { return load('packages/sdk/src/index.ts'); }
  finally { Module._resolveFilename = previous; }
}

function targetTests(root, files, pattern, expected) {
  const require = createRequire(resolve(ownRoot, 'apps/api/package.json'));
  const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'TZ']
    .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  const args = ['--test', '--test-reporter=tap', '--test-name-pattern=' + pattern,
    '-r', require.resolve('ts-node/register'), ...files.map(file => resolve(root, file))];
  const result = spawnSync(process.execPath, args, { cwd: resolve(ownRoot, 'apps/api'),
    env: { ...env, TS_NODE_TRANSPILE_ONLY: 'true', TS_NODE_PROJECT: resolve(root, 'apps/api/tsconfig.json') },
    encoding: 'utf8', timeout: 90000, maxBuffer: 2 * 1024 * 1024 });
  assert.equal(result.status, 0, 'Actual source target failed: ' + (result.stderr || result.stdout));
  assert.match(result.stdout, new RegExp('# pass ' + expected + '\\b'), 'Actual tests must execute; zero matches cannot pass');
  const tests = [...result.stdout.matchAll(/^ok \d+ - (.+)$/gm)].map(match => match[1]);
  assert.equal(tests.length, expected, 'Each passed target must have a named TAP result');
  return { passed: expected, tests, files, pattern, command: 'node --test --test-name-pattern=' + JSON.stringify(pattern), realHttp: false };
}

function clientPort(factory, Fence, respond) {
  const fence = new Fence(); fence.activate(); const calls = [];
  const client = factory(async (path, init) => {
    calls.push({ path, method: init.method ?? 'GET', body: init.body && JSON.parse(init.body), cache: init.cache, signal: init.signal });
    return wire(await respond(path, init));
  }, fence);
  return { client, calls, fence };
}

async function clientContracts(load, samples) {
  const model = load(ui + 'model.ts'), { createPdfController } = load(ui + 'state.ts');
  const { createPdfKnowledgeApi } = load(ui + 'api.ts');
  const { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const scope = { enterpriseId: samples.detail.enterpriseId, memberId: samples.detail.memberId }, base = '/client/plugins/ai-itrade/pdf-knowledge/imports';
  let pageMode = 'nonEmpty';
  const p = clientPort(createPdfKnowledgeApi, SideEffectFence, (path, init) => init.method === 'POST' ? samples.created
    : path.includes('/source?') ? samples.source : path.includes('/' + samples.detail.id + '?') ? samples.detail : samples[pageMode]);
  const controller = createPdfController({ api: p.client, ...scope, permissions: { view: true, manage: true, operate: true }, requestKey: () => 'pdf-binding-key' });
  await controller.start(); assert.deepEqual(controller.getSnapshot().list, samples.nonEmpty);
  pageMode = 'empty'; await controller.load(1); assert.deepEqual(controller.getSnapshot().list, samples.empty);
  pageMode = 'paginated'; await controller.load(2); assert.deepEqual(controller.getSnapshot().list, samples.paginated);
  controller.changeDraft({ documentCode: samples.detail.documentCode, title: samples.detail.title });
  controller.selectFile({ ...samples.detail.file, status: 'active' }); await controller.submit();
  assert.deepEqual(controller.getSnapshot().selected, samples.created); assert.equal(controller.getSnapshot().error, '');
  await controller.open(samples.detail.id); assert.deepEqual(controller.getSnapshot().source, samples.source);
  controller.page(2); const current = controller.getSnapshot(); assert.equal(current.sourcePage, 2);
  const range = current.source.pages[1];
  assert.equal(current.source.content.slice(range.start, range.end), 'Synthetic invoice. Total USD 120.');
  const q = '?enterpriseId=' + scope.enterpriseId;
  assert.deepEqual(p.calls.map(c => [c.path, c.method]), [[base + q + '&page=1&pageSize=20', 'GET'],
    [base + q + '&page=1&pageSize=20', 'GET'], [base + q + '&page=2&pageSize=20', 'GET'], [base, 'POST'],
    [base + '/' + samples.detail.id + q, 'GET'], [base + '/' + samples.detail.id + '/source' + q, 'GET']]);
  assert.deepEqual(p.calls[3].body, { enterpriseId: scope.enterpriseId, fileAssetId: samples.detail.file.id,
    documentCode: samples.detail.documentCode, title: samples.detail.title, idempotencyKey: 'pdf-binding-key' });
  assert.ok(p.calls.every(c => c.cache === 'no-store' && c.signal instanceof AbortSignal));
  let negatives = 0;
  for (const value of [samples.nonEmpty.items, { ...wire(samples.nonEmpty), items: {} },
    { ...wire(samples.nonEmpty), total: 0 }, { ...wire(samples.nonEmpty), page: 2 }]) {
    assert.throws(() => model.validatePage(value, scope, 1, 20)); negatives++;
  }
  for (const patch of [{ memberId: 'foreign' }, { enterpriseId: 'foreign' }, { pageCount: 3 },
    { sourceRevision: 0 }, { pages: [{ page: 1, start: 3, end: 5 }] }]) {
    assert.throws(() => model.validateImport({ ...wire(samples.detail), ...patch }, scope)); negatives++;
  }
  assert.throws(() => model.validateSource({ ...wire(samples.source), content: 'short' }, scope, samples.detail)); negatives++;
  assert.throws(() => model.validateSource({ ...wire(samples.source), sourceRevision: 2 }, scope, samples.detail)); negatives++;
  controller.dispose();
  // Actual API/fence discards both a late success and denial without invalidating new identity.
  for (const denied of [false, true]) {
    let complete, reject; const pending = new Promise((yes, no) => { complete = yes; reject = no; });
    const fence = new SideEffectFence(); fence.activate(); let deniedCalls = 0;
    const client = createPdfKnowledgeApi(() => pending, fence, () => deniedCalls++);
    const response = client.list(scope.enterpriseId, 1, 20); fence.invalidate(); fence.activate();
    if (denied) reject({ status: 403 }); else complete(samples.nonEmpty);
    await assert.rejects(response, { name: 'AbortError', code: 'UI_RESPONSE_STALE' });
    assert.equal(deniedCalls, 0); assert.doesNotThrow(() => fence.begin());
  }
  let finishUpload;
  const uploading = new Promise(resolve => { finishUpload = resolve; });
  const lateUpload = createPdfController({ api: p.client, ...scope, permissions: { view: true, manage: true, operate: true }, upload: () => uploading });
  const task = lateUpload.upload(new File(['%PDF-1.7'], 'synthetic.pdf', { type: 'application/pdf' }));
  lateUpload.dispose(); finishUpload({ ...samples.detail.file, status: 'active' }); await task;
  assert.equal(lateUpload.getSnapshot().file, null);
  return { validated: true, negatives, sourceIsJson: true, staleUploadDiscarded: true, routes: p.calls.map(c => c.path) };
}

async function originalFilesAndErrors(load, root) {
  // The PDF feature has NO download action. Verify the existing file owner and original
  // binary/fence contract for the legacy required "download" field, with no new route.
  const ownerTests = targetTests(root, ['apps/api/test/b14-owner-boundaries.test.ts',
    'apps/api/src/files/file-access-audit/controller-wiring.test.ts'],
  '^(document assignment never|real client download controller)', 2);
  const { createClientApi, ClientRequestFailure } = sourceSdk(load, root);
  const { SideEffectFence } = load('apps/web/app/ai-itrade/_host/side-effect-fence.ts');
  const { createPdfKnowledgeApi } = load(ui + 'api.ts'), { pdfFailure } = load(ui + 'model.ts');
  const { ITradeExceptionFilter } = load('apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts');
  const { PdfRejection, PDF_REJECTION_CODES } = load(api + 'pdf-error.ts');
  const { HttpException } = createRequire(resolve(root, 'apps/api/package.json'))('@nestjs/common');
  const previousFetch = globalThis.fetch, binary = Buffer.from('synthetic original client-file bytes');
  const client = createClientApi(() => 'http://b14-port-contract.invalid/api');
  let binaryCalls = 0, errorChecks = 0;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'http://b14-port-contract.invalid/api/client/files/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
      assert.equal(init.credentials, 'include'); assert.equal(init.cache, 'no-store'); binaryCalls++;
      return new Response(binary, { status: 200, headers: { 'content-type': 'text/plain', 'content-length': String(binary.length),
        'content-disposition': 'attachment; filename="synthetic.txt"', 'cache-control': 'private, no-store' } });
    };
    const result = await client('/client/files/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', { responseKind: 'binary', maxResponseBytes: binary.length });
    assert.deepEqual(Buffer.from(result.bytes), binary); assert.equal(binaryCalls, 1);
    const fence = new SideEffectFence(); fence.activate(); const receipt = fence.issue(result, fence.begin());
    let delivered; fence.deliver(receipt, value => { delivered = value; }); assert.equal(delivered, result);
    const stale = fence.issue(result, fence.begin()); fence.invalidate(); fence.activate();
    assert.throws(() => fence.deliver(stale, () => { throw new Error('Old bytes reached sink'); }), { code: 'UI_RESPONSE_STALE' });
    for (const [status, code] of [...PDF_REJECTION_CODES.map(code => [400, code]), [429, 'PDF_BUSY'], [503, 'PDF_OWNER_UNAVAILABLE']]) {
      const headers = new Headers(); let body;
      const response = { statusCode: 0, setHeader: (k, v) => headers.set(k, v), end: value => { body = value; } };
      await new ITradeExceptionFilter().catch(status === 400 ? new PdfRejection(code) : new HttpException({ code }, status), {
        switchToHttp: () => ({ getRequest: () => ({ correlationId: 'pdf-contract-cid', headers: {} }), getResponse: () => response }),
      });
      assert.equal(response.statusCode, status); assert.equal(headers.get('x-aij-error-code'), code);
      assert.equal(JSON.parse(body).data, null); assert.equal(JSON.parse(body).error.correlationId, 'pdf-contract-cid');
      globalThis.fetch = async () => new Response(body, { status, headers });
      const live = new SideEffectFence(); live.activate();
      const pdfClient = createPdfKnowledgeApi(client, live);
      await assert.rejects(pdfClient.create('enterprise-synthetic', {}, new AbortController().signal), error => {
        assert.ok(error instanceof ClientRequestFailure); assert.equal(error.status, status); assert.equal(error.code, code);
        assert.ok(!pdfFailure(error).message.startsWith('资料暂不可用')); return true;
      });
      errorChecks++;
    }
  } finally { globalThis.fetch = previousFetch; }
  return { validated: binaryCalls === 1 && errorChecks === 12, ownerTests, errorChecks,
    semantics: 'Original ClientFiles/BusinessFiles owner targets + actual SDK binary reader and SideEffectFence port contract; PDF source is JSON, no PDF download action and no HTTP/file read acceptance' };
}

async function checkPdfContracts({ root = ownRoot } = {}) {
  root = resolve(root);
  const files = [api + 'contract-sample.ts', api + 'pdf-parser.ts', api + 'pdf-parser.test.ts', ui + 'api.ts', ui + 'model.ts', ui + 'state.ts',
    'packages/sdk/src/index.ts', 'packages/sdk/src/client-binary-response.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts'];
  const sourceHashes = Object.fromEntries(files.map(file => [file, hashFile(resolve(root, file))]));
  const parserTargets = targetTests(root, [api + 'pdf-parser.test.ts'],
    '^(real PDF.js extracts|leading, interior|real Unicode|actual 50000|damaged, encrypted|real bytes enforce|10 second deadline)', 7);
  // The excluded compiled-adapter target writes temporary files; this binding never runs it.
  const load = loadSources(root), { pdfKnowledgeContractSamples } = load(api + 'contract-sample.ts');
  const samples = await pdfKnowledgeContractSamples();
  assert.equal(samples.created.parserVersion, 'pdfjs-dist@6.5.438');
  assert.equal(samples.source.content, 'Synthetic contract. Warranty: ten years.\n\nSynthetic invoice. Total USD 120.');
  assert.equal(samples.source.pages.length, 2); assert.equal(samples.error.status, 400);
  const client = await clientContracts(load, samples), download = await originalFilesAndErrors(load, root);
  const executed = prefix => parserTargets.tests.some(name => name.startsWith(prefix));
  const checks = { utf16Pages: executed('real Unicode CMap') && executed('leading, interior'),
    damaged: executed('damaged, encrypted'), noText: executed('damaged, encrypted'),
    overLimit: executed('actual 50000') && executed('real bytes enforce') };
  checks.text = samples.source.content.includes('Synthetic contract.') && samples.source.pageCount === 2;
  checks.clientAdapter = client.validated; checks.download = download.validated;
  assert.ok(Object.values(checks).every(value => value === true));
  return { status: 'PASS', kind: 'PORT_CONTRACT_ONLY', realHttp: false, database: false, modelRequests: 0,
    producerSource: resolve(root, api + 'contract-sample.ts') + '#sha256=' + sourceHashes[api + 'contract-sample.ts'],
    consumerSource: resolve(root, ui) + '#sourceHashes', sourceHashes, checks, parserTargets, client, download,
    limitations: ['Original PDF owner persistence/transactions/identity are not verified by its sample owner port',
      'download is the original files owner/SDK/fence contract, not a PDF feature action or a real download',
      'No DB, actual HTTP, model, browser, compiled-adapter output or production environment was run'] };
}

export async function runPdfContracts({ root = ownRoot } = {}) {
  // Existing contracts.mjs registers multiple TS loaders before invoking this binding.
  // Isolate compiler module classification and the bounded fetch port substitution so
  // their state cannot affect the caller or be affected by earlier source loaders.
  const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'TZ']
    .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--internal', '--root', resolve(root)], {
    cwd: ownRoot, env, encoding: 'utf8', timeout: 120000, maxBuffer: 2 * 1024 * 1024,
  });
  assert.equal(result.status, 0, 'PDF binding failed: ' + (result.stderr || result.stdout));
  const evidence = JSON.parse(result.stdout); assert.equal(evidence.status, 'PASS'); return evidence;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const internal = process.argv[2] === '--internal', args = process.argv.slice(internal ? 3 : 2);
  assert.equal(args[0], '--root'); assert.equal(args.length, 2);
  console.log(JSON.stringify(await (internal ? checkPdfContracts : runPdfContracts)({ root: args[1] }), null, 2));
}
