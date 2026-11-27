import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRunner, identitySql } from './runner.mjs';
import { declaration } from './resources.mjs';

const identity = { database: 'ai_itrade_test', user: 'ai_itrade_test', sessionUser: 'ai_itrade_test', serverPort: 5432, version: '160006' };
// Transactional substitute proves runner ordering/rollback, NOT real PG locks,
// driver binding, schema/enum constraints, HTTP or authorization.
function harness(initial = { permissions: [], menus: [], grants: ['existing-grant'] }, options = {}) {
  let state = structuredClone(initial), draft, inserts = 0;
  const events = [];
  const query = async (sql, values) => {
    events.push(sql);
    if (sql.startsWith('BEGIN')) draft = structuredClone(state);
    else if (sql === 'ROLLBACK') draft = undefined;
    else if (sql === 'COMMIT') { state = draft; draft = undefined; }
    else if (sql === identitySql) return { rows: [options.actualIdentity ?? identity] };
    else if (sql.startsWith('SELECT id,permission_code')) return { rows: draft.permissions };
    else if (sql.startsWith('SELECT id,parent_id')) return { rows: draft.menus };
    else if (sql.startsWith('INSERT')) {
      inserts++;
      if (options.failAt === inserts) throw new Error('Injected insert failure');
      if (sql.includes('sys_permission')) draft.permissions.push({ ...declaration.permissions[0], id: values[0] });
      else draft.menus.push({ ...declaration.menus[0], deletedAt: null });
    } else assert.ok(sql.includes('pg_advisory_xact_lock') || sql.startsWith('LOCK TABLE'), 'Unexpected operation');
    return { rows: [] };
  };
  const run = createRunner({ withDatabase: async operation => {
    events.push('guard'); if (options.guardFailure) throw new Error('Target rejected');
    return operation({ query }, options.identity ?? identity);
  } });
  return { run, events, state: () => structuredClone(state), inserts: () => inserts };
}

test('plan defaults to a read-only transaction with identity recheck and no write/lock', async () => {
  const db = harness(), before = db.state(), result = await db.run();
  assert.equal(result.plan.changes, 2); assert.equal(result.created, 0); assert.equal(result.status, 'FILE_RESOURCES_PLAN');
  assert.deepEqual(db.state(), before); assert.equal(db.inserts(), 0);
  assert.deepEqual(db.events.slice(0, 3), ['guard', 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', identitySql]);
  assert.ok(!db.events.some(sql => sql.startsWith('LOCK') || sql.includes('pg_advisory')));
});

test('apply serializes before reading its full snapshot, binds inserts and repeat changes zero', async () => {
  const db = harness(), first = await db.run('apply');
  assert.equal(first.created, 2); assert.equal(first.roleGrantsAdded, 0); assert.equal(first.existingRowsChanged, 0);
  const lock = db.events.indexOf('LOCK TABLE public.sys_permission, public.sys_menu IN SHARE ROW EXCLUSIVE MODE');
  assert.ok(lock > db.events.indexOf(identitySql));
  assert.ok(db.events[lock + 1].startsWith('SELECT id,permission_code'));
  assert.ok(db.events.some(sql => sql.includes("hashtext('aij-admin-users-write')")));
  assert.ok(db.events.filter(sql => sql.startsWith('INSERT')).every(sql => sql.includes('$1')));
  const before = db.state(); assert.equal((await db.run('apply')).created, 0);
  assert.deepEqual(db.state(), before); assert.deepEqual(db.state().grants, ['existing-grant']);
});

test('last-resource conflict prevents earlier missing permission insertion', async () => {
  const initial = { permissions: [], menus: [{ ...declaration.menus[0], status: 'disabled', deletedAt: null }], grants: [] };
  const db = harness(initial); await assert.rejects(db.run('apply'), { code: 'MENU_CONFLICT' });
  assert.equal(db.inserts(), 0); assert.deepEqual(db.state(), initial); assert.equal(db.events.at(-1), 'ROLLBACK');
});

test('second insert failure rolls back the first insertion; no partial state escapes', async () => {
  const db = harness(undefined, { failAt: 2 }), before = db.state();
  await assert.rejects(db.run('apply'), /Injected insert failure/);
  assert.equal(db.inserts(), 2); assert.deepEqual(db.state(), before); assert.equal(db.events.at(-1), 'ROLLBACK');
  assert.ok(!db.events.includes('COMMIT'));
});

test('guard refusal and every identity boundary reject before writes', async () => {
  const denied = harness(undefined, { guardFailure: true }); await assert.rejects(denied.run('apply')); assert.deepEqual(denied.events, ['guard']);
  for (const change of [{ database: 'aij_foundation_test' }, { user: 'other' }, { sessionUser: 'other' }, { serverPort: 55440 }, { version: '170000' }]) {
    const invalid = harness(undefined, { identity: { ...identity, ...change } });
    await assert.rejects(invalid.run('apply')); assert.deepEqual(invalid.events, ['guard']);
    const mismatch = harness(undefined, { actualIdentity: { ...identity, ...change } });
    await assert.rejects(mismatch.run('apply')); assert.equal(mismatch.inserts(), 0); assert.equal(mismatch.events.at(-1), 'ROLLBACK');
  }
});

test('actual imports/default HTTP are inert and malformed CLI rejects without private state or diagnostics', async () => {
  const db = harness(); await assert.rejects(db.run('seed')); assert.deepEqual(db.events, []);
  assert.equal(typeof (await import('./main.mjs')).main, 'function');
  assert.equal(typeof (await import('./verify-http.mjs')).verifyHttp, 'function');
  for (const args of [['--apply'], ['apply', 'postgresql://private-canary']]) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./main.mjs', import.meta.url)), ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1); assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), { status: 'REJECTED', reason: 'FILE_RESOURCES_REJECTED' });
  }
  const prepared = spawnSync(process.execPath, [fileURLToPath(new URL('./verify-http.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(prepared.status, 0); assert.equal(JSON.parse(prepared.stdout).status, 'PREPARED_ONLY');
  const invalid = spawnSync(process.execPath, [fileURLToPath(new URL('./verify-http.mjs', import.meta.url)), '--execute', 'foreign'], { encoding: 'utf8' });
  assert.equal(invalid.status, 1); assert.equal(JSON.parse(invalid.stderr).reason, 'FILE_HTTP_ARGUMENTS');
});
