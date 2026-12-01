import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertCorrection, assertSource, sha256 } from './b19-correction-assertions.mjs';

export function parseOptions(argv, executeAllowed = false) {
  const options = { sourceRoot: process.cwd() };
  const flags = { '--source-root': 'sourceRoot', '--server-root': 'serverRoot', '--client-root': 'clientRoot' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--execute' && executeAllowed) { assert.equal(options.execute, undefined); options.execute = true; continue; }
    assert.ok(flags[argv[i]] && argv[i + 1] && !argv[i + 1].startsWith('--'), 'B19_USAGE');
    const key = flags[argv[i++]]; assert.ok(key === 'sourceRoot' || options[key] === undefined, 'B19_DUPLICATE_OPTION');
    options[key] = resolve(argv[i]);
  }
  return options;
}

/** Source-only loading through root's existing dependencies; no install, credentials, DB or HTTP. */
export function loadSources({ sourceRoot, serverRoot = sourceRoot, clientRoot = serverRoot }) {
  const at = (root, file) => resolve(root, file);
  const server = at(serverRoot, 'apps/api/src/plugins/ai-itrade/catalog-corrections');
  const client = at(clientRoot, 'apps/web/app/ai-itrade/_components/catalog-corrections');
  if (![server + '/catalog-corrections.service.ts', server + '/catalog-corrections.dto.ts', client + '/decoder.ts', client + '/api.ts'].every(existsSync)) {
    const e = new Error('B19_PRODUCTION_SOURCE_NOT_READY'); e.code = 'B19_PRODUCTION_SOURCE_NOT_READY'; throw e;
  }
  const require = createRequire(at(sourceRoot, 'package.json'));
  require('ts-node').register({ skipProject: true, transpileOnly: true,
    compilerOptions: { target: 'ES2022', module: 'commonjs', moduleResolution: 'node', experimentalDecorators: true,
      emitDecoratorMetadata: true, esModuleInterop: true, jsx: 'react-jsx' }, moduleTypes: { [at(sourceRoot, 'packages/**/*.ts')]: 'cjs' } });
  require('reflect-metadata');
  const Module = require('node:module'), original = Module._resolveFilename;
  Module._resolveFilename = function (name, parent, ...rest) {
    if (name === '@aij/contracts') return at(sourceRoot, 'packages/contracts/src/index.ts');
    try { return original.call(this, name, parent, ...rest); }
    catch (e) {
      // Resolve committed source's ESM-style relative .js imports only inside this
      // source tree. Avoid ts-node's process-wide experimental resolver on Node24.
      if (e.code === 'MODULE_NOT_FOUND' && name.startsWith('.') && name.endsWith('.js') && parent?.filename?.startsWith(sourceRoot + '/')) {
        const typed = resolve(dirname(parent.filename), name.slice(0, -3) + '.ts');
        if (existsSync(typed)) return typed;
      }
      if (name.startsWith('.') || name.startsWith('/') || name.startsWith('node:')) throw e;
      return original.call(this, name, { filename: at(sourceRoot, 'apps/api/package.json'), paths: Module._nodeModulePaths(at(sourceRoot, 'apps/api')) }, ...rest);
    }
  };
  try {
    return {
      producer: require(server + '/catalog-corrections.service.ts'), dto: require(server + '/catalog-corrections.dto.ts'),
      decoder: require(client + '/decoder.ts'), api: require(client + '/api.ts'),
      Fence: require(at(sourceRoot, 'apps/web/app/ai-itrade/_host/side-effect-fence.ts')).SideEffectFence,
      catalog: require(at(sourceRoot, 'apps/web/app/ai-itrade/_components/industry-catalog/model.ts')),
      envelope: require(at(sourceRoot, 'packages/contracts/src/index.ts')),
      sdk: require(at(sourceRoot, 'packages/sdk/src/index.ts')),
    };
  } finally { Module._resolveFilename = original; }
}

const json = value => JSON.parse(JSON.stringify(value));
export async function runContract(options) {
  const s = loadSources(options), checks = [], pass = name => checks.push(name);
  const enterpriseId = 'enterprise-b19', rowId = 'row-b19', batchId = 'batch-b19';
  const time = '2026-12-01T12:00:00.000Z', content = 'B19 合成资料\n精确版本，未调用模型。';
  const row = { rowId, batchId, rowNumber: 1, inputDigest: sha256('original-invalid'), originalStatus: 'invalid', errorCode: 'INVALID_DOCUMENT_FIELDS' };
  const raw = { id: 'attempt-b19', attemptNumber: 1, inputDigest: sha256('new-input'), idempotencyKey: 'PRIVATE_SENTINEL',
    status: 'failed', documentId: null, revision: null, checksum: null, errorCode: 'INVALID_DOCUMENT_FIELDS', createdAt: time,
    memberId: 'PRIVATE_SENTINEL', content: 'PRIVATE_SENTINEL' };
  const samples = [];
  for (const status of ['empty', 'failed', 'imported', 'duplicate']) {
    const a = status === 'empty' ? [] : [{ ...raw, status, ...(status === 'failed' ? {} : { documentId: 'cdocumentb190000000000001', revision: 2, checksum: sha256(content), errorCode: null }) }];
    const detail = json(s.producer.correctionWire({ ...row, content: 'PRIVATE_SENTINEL' }, a));
    assertCorrection(detail); assert.ok(!JSON.stringify(detail).includes('PRIVATE_SENTINEL'));
    assert.deepEqual(s.decoder.decodeCorrectionDetail(detail), detail);
    for (const replay of status === 'empty' ? [] : [false, true]) {
      // This is the exact production POST projection: production correctionWire plus the replay flag.
      const result = { ...detail, idempotentReplay: replay };
      assert.deepEqual(s.decoder.decodeCorrectionResult(result), result); assertCorrection(result, { post: true });
    }
    samples.push(detail);
  }
  pass('production-correctionWire-json-consumed-by-real-detail-and-result-decoders-all-statuses');
  const valid = { enterpriseId, idempotencyKey: 'b19-contract:1', expectedAttempt: 0, documentCode: 'b19-code', title: '合成标题', content };
  assert.deepEqual(json(s.dto.correctionDto(valid)), valid);
  for (const value of [null, [], { ...valid, memberId: 'forged' }, { ...valid, enterpriseId: null }, { ...valid, expectedAttempt: '0' },
    { ...valid, expectedAttempt: -1 }, { ...valid, expectedAttempt: 4 }, { ...valid, content: '\ud800' },
    { ...valid, idempotencyKey: 'bad key' }, { ...valid, content: '测'.repeat(18000) }]) assert.throws(() => s.dto.correctionDto(value));
  for (const field of Object.keys(valid)) { const copy = { ...valid }; delete copy[field]; assert.throws(() => s.dto.correctionDto(copy)); }
  pass('production-DTO-rejects-forged-authority-missing-fields-CAS-coercion-invalid-UTF8-and-combined-byte-limit');
  const attempt = samples[2].attempts[0];
  const service = new s.producer.CatalogCorrectionsService(
    { run: async (_request, _right, _event, operation) => operation({ enterpriseId, projectId: 'project-b19', workspaceId: 'workspace-b19', memberId: 'member-b19', tx: {} }) },
    { list: async () => ({}), read: async () => ({ id: attempt.documentId, status: 'active', documentCode: valid.documentCode }),
      documentVersion: async () => ({ documentId: attempt.documentId, revision: 2, status: 'active', title: valid.title, content, createdAt: time }) },
    { row: async () => ({ batchId, row: { id: rowId, rowNumber: 1, inputDigest: row.inputDigest, status: 'invalid' } }) },
    { list: async () => [{ ...attempt, idempotencyKey: 'PRIVATE_SENTINEL' }] });
  const request = { client: { id: 'member-b19' }, clientClaims: { sub: 'member-b19', sessionId: 'synthetic', tokenVersion: 0 } };
  const source = json(await service.source(request, rowId, attempt.id, { enterpriseId }));
  assertSource(source, samples[2], attempt, content);
  assert.deepEqual(await s.decoder.decodeCorrectionSource(source, { rowId, batchId, attempt }), source);
  pass('production-source-method-json-consumed-by-real-source-decoder-and-SHA256-assertion');
  for (const patch of [{ originalInputAvailable: true }, { maxAttempts: 4 }, { resolved: true }, { attempts: [raw, raw, raw, raw] }, { row: { ...row, content: 'forged' } }]) {
    assert.throws(() => s.decoder.decodeCorrectionDetail({ ...samples[0], ...patch }));
  }
  pass('decoder-rejects-malformed-history-and-invented-original-input');
  const originalFetch = globalThis.fetch, calls = [];
  let dispatch = () => samples[1];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init }); assert.equal(init.credentials, 'include'); assert.equal(init.cache, 'no-store');
    return new Response(JSON.stringify(s.envelope.createSuccessEnvelope(dispatch())), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const fence = new s.Fence(); fence.activate();
    const api = s.api.createCatalogCorrectionsApi(s.sdk.createClientApi(() => 'https://b19.invalid/api'), fence);
    const signal = new AbortController().signal;
    assert.deepEqual(await api.detail(enterpriseId, rowId, signal), samples[1]);
    assert.equal(calls.at(-1).url.searchParams.get('enterpriseId'), enterpriseId);
    dispatch = () => ({ ...samples[2], idempotentReplay: false });
    await api.correct(enterpriseId, rowId, { ...valid, memberId: 'forged', extra: 'forged' }, valid.idempotencyKey, 0, signal);
    const posted = calls.at(-1); assert.equal(posted.init.method, 'POST'); assert.equal(posted.url.search, '');
    assert.deepEqual(json(s.dto.correctionDto(JSON.parse(posted.init.body))), valid);
    dispatch = () => source;
    assert.deepEqual(await s.decoder.decodeCorrectionSource(await api.source(enterpriseId, rowId, attempt.id, signal), { rowId, batchId, attempt }), source);
    for (const malformed of [[], { ...samples[1], originalInputAvailable: true }]) {
      dispatch = () => malformed; await assert.rejects(api.detail(enterpriseId, rowId, signal));
    }
    fence.invalidate();
    await assert.rejects(api.detail(enterpriseId, rowId, signal));
  } finally { globalThis.fetch = originalFetch; }
  pass('actual-API-SDK-production-envelope-decoder-strict-POST-DTO-scope-and-invalidated-fence');
  return { status: 'PASS', evidence: 'PRODUCTION_SERIALIZER_DTO_AND_DECODER_IN_PROCESS', checks, liveHttp: 'NOT_RUN', database: 'NOT_RUN', modelRequests: 0 };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { console.log(JSON.stringify(await runContract(parseOptions(process.argv.slice(2))), null, 2)); }
  catch (e) { console.error(JSON.stringify({ status: e.code === 'B19_PRODUCTION_SOURCE_NOT_READY' ? 'NOT_RUN' : 'FAIL', stage: 'production-contract', reason: e.code === 'B19_PRODUCTION_SOURCE_NOT_READY' ? e.code : e.name, liveHttp: 'NOT_RUN', database: 'NOT_RUN', modelRequests: 0 })); process.exitCode = 1; }
}
