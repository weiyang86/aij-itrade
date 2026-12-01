import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createSessionTransport, readPrivateJson } from './transport.mjs';
import { withTemporaryDenial } from './temporary.mjs';
import { checkOriginalReplayEvidence } from './http.mjs';
import { readCsv, runSameRangeAuditHttp } from './audit.mjs';

const setup = (overrides = {}) => {
  const calls = [], h = createSessionTransport({ apiUrl: 'http://127.0.0.1:3656/api', webOrigin: 'http://localhost:3655',
    clients: { author: { cookie: 'PRIVATE_SESSION_SENTINEL' } }, admins: { auditor: { authorization: 'PRIVATE_ADMIN_SENTINEL' } },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ success: true, data: { ok: true }, message: 'ok' }), { status: 200, headers: {
        'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-correlation-id': init.headers['x-correlation-id'] } });
    }, ...overrides });
  return { h, calls };
};
test('no login, generation, refresh or ordinary mutation can reach transport', async () => {
  const { h, calls } = setup();
  for (const [path, method] of [['/client/auth/login', 'POST'], ['/client/plugins/ai-itrade/indexed-knowledge-questions/questions', 'POST'],
    ['/client/plugins/ai-itrade/marketing-generation/record', 'POST'], ['/client/plugins/ai-itrade/marketing-generation/record/requests/id/refresh', 'POST'],
    ['/client/plugins/ai-itrade/marketing-generation/record/requests/id/result', 'PATCH']]) {
    await assert.rejects(h.client('author', 'blocked', path, 200, { method }));
  }
  assert.equal(calls.length, 0);
});
test('only explicit denied-edit PATCH is admitted, never a success expectation', async () => {
  let calls = 0;
  const { h } = setup({ fetchImpl: async (_url, init) => {
    calls++; return new Response(JSON.stringify({ success: false, data: null, message: 'Denied' }), { status: 404,
      headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-correlation-id': init.headers['x-correlation-id'] } });
  } });
  const path = '/client/plugins/ai-itrade/marketing-generation/record/requests/id/result';
  await assert.rejects(h.client('author', 'bad', path, 200, { method: 'PATCH', allowDeniedEdit: true }));
  await h.client('author', 'denied_edit', path, 404, { method: 'PATCH', allowDeniedEdit: true });
  assert.equal(calls, 1);
});
test('session headers stay in memory and never enter evidence; current original CID is checked', async () => {
  const { h, calls } = setup();
  await h.client('author', 'read', '/client/plugins/ai-itrade/test?enterpriseId=PRIVATE_QUERY', 200);
  assert.equal(calls[0].init.headers.cookie, 'PRIVATE_SESSION_SENTINEL');
  assert.equal(calls[0].init.redirect, 'error');
  assert.doesNotMatch(JSON.stringify(h.requests), /PRIVATE_SESSION|PRIVATE_QUERY|cookie|authorization/);
  await assert.rejects(h.client('missing', 'bad_session', '/ready', 200));
  await assert.rejects(h.client('author', 'foreign_header', '/ready', 200, { headers: { authorization: 'forged' } }));
});
test('nonlocal targets, URL credentials and network-path traversal are refused', async () => {
  for (const apiUrl of ['https://example.com/api', 'http://secret@localhost:3656/api', 'http://localhost:3656/api?token=secret']) {
    assert.throws(() => setup({ apiUrl }));
  }
  const { h, calls } = setup();
  for (const path of ['//example.com', 'https://example.com', '/\\example.com']) await assert.rejects(h.client('author', 'escape', path, 200));
  assert.equal(calls.length, 0);
});
test('private-file loader rejects readable and symlinked files', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'itrade-b21-private-'));
  const path = resolve(dir, 'sessions.json');
  try {
    writeFileSync(path, JSON.stringify({ marker: 'synthetic-only' }), { mode: 0o600 });
    assert.deepEqual(readPrivateJson(path), { marker: 'synthetic-only' });
    chmodSync(path, 0o644); assert.throws(() => readPrivateJson(path)); chmodSync(path, 0o600);
    symlinkSync(path, resolve(dir, 'link.json')); assert.throws(() => readPrivateJson(resolve(dir, 'link.json')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function memorySql(initial, { concurrent = false } = {}) {
  let row = structuredClone(initial), changes = 0;
  return {
    get row() { return row; }, get changes() { return changes; },
    async sql(statement, args) {
      if (statement.startsWith('SELECT')) return { rowCount: 1, rows: [{ snapshot: structuredClone(row) }] };
      const expected = JSON.parse(args.at(-1));
      if (concurrent && changes === 1) row = { ...row, status: 'changed-by-another-writer' };
      if (JSON.stringify(expected) !== JSON.stringify(row)) return { rowCount: 0, rows: [] };
      const field = statement.includes('SET status=') ? 'status' : statement.includes('SET disabled_at=') ? 'disabled_at' : 'deleted_at';
      row = { ...row, [field]: args[1], ...(statement.includes('updated_at=$3') ? { updated_at: args[2] } : {}) }; changes++;
      return { rowCount: 1, rows: [{ snapshot: structuredClone(row) }] };
    },
  };
}
test('temporary denial restores only the immediate active pretest even after an operation throws', async () => {
  const initial = { id: 'existing-row', status: 'active', deleted_at: null, updated_at: '2026-12-01T00:00:00' };
  const h = memorySql(initial), cleanup = [];
  await assert.rejects(withTemporaryDenial(h, { kind: 'source', id: initial.id, authorization: 'ROOT_ONLY_ORIGINAL_GUARDED_SQL' },
    async () => { assert.equal(h.row.status, 'disabled'); throw new Error('EXPECTED_OPERATION_FAILURE'); }, cleanup), /EXPECTED_OPERATION_FAILURE/);
  assert.deepEqual(h.row, initial); assert.equal(cleanup[0].status, 'RESTORED_EXACT_PRETEST');
});
test('historical denial and concurrent changes cannot be overwritten or restored', async () => {
  const initial = { id: 'existing-row', status: 'active', deleted_at: null, updated_at: '2026-12-01T00:00:00' };
  for (const row of [{ ...initial, status: 'disabled' }, { ...initial, deleted_at: 'historical-deletion' }]) {
    const h = memorySql(row);
    await assert.rejects(withTemporaryDenial(h, { kind: 'source', id: row.id, authorization: 'ROOT_ONLY_ORIGINAL_GUARDED_SQL' }, async () => {}));
    assert.equal(h.changes, 0);
  }
  const h = memorySql(initial, { concurrent: true });
  await assert.rejects(withTemporaryDenial(h, { kind: 'source', id: initial.id, authorization: 'ROOT_ONLY_ORIGINAL_GUARDED_SQL' }, async () => {}), /B21_RESTORE_CONCURRENT_CHANGE/);
  assert.equal(h.row.status, 'changed-by-another-writer'); assert.equal(h.changes, 1);
});
test('root replay evidence must show one durable original execution and exact immutable binding', () => {
  // Negative assertion vectors only; these are not runtime fixtures or model evidence.
  const first = { generation: { id: 'original-id' }, planBinding: { planId: 'plan-id' } }, replay = structuredClone(first);
  const evidence = { first, replay, beforeCount: 44, afterCount: 45, changedRequestStatus: 409, kind: 'generation' };
  assert.equal(checkOriginalReplayEvidence(evidence).status, 'PASS');
  assert.throws(() => checkOriginalReplayEvidence({ ...evidence, afterCount: 46 }));
  assert.throws(() => checkOriginalReplayEvidence({ ...evidence, replay: { ...replay, planBinding: {} } }));
});
test('CSV assertion parser preserves escaped quote/newline cells and rejects malformed framing', () => {
  assert.deepEqual(readCsv('\ufeff"id","text"\r\n"a","quote""comma,\nline"\r\n'), [['id', 'text'], ['a', 'quote"comma,\nline']]);
  for (const csv of ['"unclosed', '"closed"junk', 'a,b\r\nc\r\n']) assert.throws(() => readCsv(csv));
});
test('same-range audit assertion refuses overflow and count drift before export', async () => {
  let exports = 0;
  const options = { selectors: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' }, columns: ['id'],
    projectRow: value => value, exportCsv: () => { exports++; return ''; } };
  await assert.rejects(runSameRangeAuditHttp({ ...options,
    readPage: async () => ({ items: [], total: 501, page: 1, pageSize: 50 }) }), /B21_OVERFLOW/);
  await assert.rejects(runSameRangeAuditHttp({ ...options,
    readPage: async ({ page }) => ({ items: Array.from({ length: 50 }, () => ['assertion-vector']), total: page === 1 ? 51 : 52, page, pageSize: 50 }) }), /B21_RANGE_CHANGED/);
  assert.equal(exports, 0);
});
