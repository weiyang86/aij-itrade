// B9: create DTO gained analysis selectors. Historical v1 detail only reads the unchanged draft parser;
// recognition projection is not reached for format 1. Original 8ff formatter executes unchanged.
// Root-only legacy byte compatibility. Original frozen formatter supplies expected bytes;
// current real HTTP still owns session, authorization, audit and response serialization.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire, Module } from 'node:module';
import { resolve } from 'node:path';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root, directory, loadTestState } = await import('../../ai-itrade/test-config.mjs');
const { withTestDatabase } = await import('../../ai-itrade/test-database.mjs');
const { readSyntheticCredentials } = await import('../../ai-itrade/test-seed.mjs');
const legacySha = '8ff93eb480c20c3dd3e8660f93968e923bf4ee8b';
const { values } = loadTestState(), credentials = readSyntheticCredentials();
const account = credentials.clients[0], hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = resolve(root, '.artifacts/itrade-test/B9-report-v1-compat.json');
let stage = 'preflight';
try {
  await withTestDatabase(async () => {});
  assert.equal(values.NEXT_PUBLIC_API_URL, 'http://127.0.0.1:4776/api');
  const sql = (statement, args = []) => withTestDatabase(db => db.query(statement, args));
  const sourcePath = 'apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.service.ts';
  stage = 'read-frozen-formatter';
  const source = execFileSync('git', ['show', legacySha + ':' + sourcePath], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
  // These original helpers/constants are unchanged; the old formatter is not evaluated against a substituted parser.
  for (const path of ['apps/api/src/plugins/ai-itrade/trade-documents/dto.ts']) {
    stage = 'unchanged-' + path.split('/').at(-1);
    assert.equal(hash(readFileSync(resolve(root, path))), hash(execFileSync('git', ['show', legacySha + ':' + path], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })));
  }
  const apiRequire = createRequire(resolve(root, 'apps/api/package.json'));
  stage = 'compile-frozen-formatter';
  apiRequire('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const ts = apiRequire('typescript');
  const compiled = ts.transpileModule(source + '\nexport { detail as historicalDetail };', { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true,
  } }).outputText;
  const legacy = new Module(resolve(root, sourcePath));
  legacy.filename = resolve(root, sourcePath); legacy.paths = apiRequire.resolve.paths('@nestjs/common');
  legacy._compile(compiled, legacy.filename);
  stage = 'read-legacy-record';
  const rows = (await sql(`SELECT p.id,p.record_id AS "recordId",r.enterprise_id AS "enterpriseId",p.source_revision AS "sourceRevision",p.snapshot,
    p.created_by AS "createdBy",p.created_at AS "createdAt" FROM ai_itrade_trade_document_report p
    JOIN ai_itrade_scoped_record r ON r.id=p.record_id JOIN ai_itrade_member_home h ON h.project_id=r.project_id AND h.home_enterprise_id=r.enterprise_id
    WHERE h.member_id=$1 AND r.project_id=$2 AND r.synthetic=true AND r.status='active' AND p.format_version=1
    ORDER BY p.created_at,p.id LIMIT 1`, [account.id, credentials.projectId])).rows;
  assert.equal(rows.length, 1); const row = rows[0], originalSnapshot = hash(JSON.stringify(row.snapshot));
  stage = 'evaluate-frozen-formatter';
  const expected = legacy.exports.historicalDetail(row, { enterpriseId: row.enterpriseId });
  const expectedBytes = Buffer.from(JSON.stringify(expected, null, 2) + '\n');
  let cookie;
  for (const file of ['b8-in-app-sessions.json', 'b8-trade-recognition-sessions.json']) {
    const path = resolve(directory, file);
    if (existsSync(path)) cookie ??= JSON.parse(readFileSync(path, 'utf8')).cookies?.[account.id];
  }
  async function request(label, path, options = {}) {
    stage = label; await withTestDatabase(async () => {});
    const correlationId = 'b8_v1_' + label;
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...(cookie ? { cookie } : {}), ...options.headers } });
    assert.equal(response.headers.get('x-correlation-id'), correlationId);
    return response;
  }
  const me = await request('session', '/client/auth/me');
  if (me.status !== 200) {
    const login = await request('login', '/client/auth/login', { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
    assert.equal(login.status, 200); cookie = login.headers.getSetCookie().find(v => v.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
  }
  assert.match(cookie, /^ai_itrade_test_client_session=[A-Za-z0-9_.-]+$/);
  const path = '/client/plugins/ai-itrade/trade-documents/' + row.recordId + '/reports/' + row.id;
  const query = '?enterpriseId=' + encodeURIComponent(row.enterpriseId);
  const detail = await request('legacy_read', path + query); assert.equal(detail.status, 200);
  assert.deepEqual((await detail.json()).data, expected);
  const download = await request('legacy_export', path + '/export' + query); assert.equal(download.status, 200);
  const bytes = Buffer.from(await download.arrayBuffer()); assert.ok(bytes.equals(expectedBytes));
  assert.match(download.headers.get('cache-control'), /private.*no-store/);
  const after = (await sql('SELECT snapshot FROM ai_itrade_trade_document_report WHERE id=$1 AND record_id=$2 AND format_version=1', [row.id, row.recordId])).rows;
  assert.equal(after.length, 1); assert.equal(hash(JSON.stringify(after[0].snapshot)), originalSnapshot);
  const evidence = { status: 'PASS', legacySha, reportId: row.id, recordId: row.recordId,
    expectedBytesSha256: hash(expectedBytes), realDownloadSha256: hash(bytes), storedSnapshotUnchanged: true, modelRequests: 0 };
  writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.log(JSON.stringify(evidence));
} catch {
  const evidence = { status: 'FAIL', test: stage, modelRequests: 0 };
  writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.error(JSON.stringify(evidence)); process.exitCode = 1;
}
