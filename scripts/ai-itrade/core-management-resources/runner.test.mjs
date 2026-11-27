import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createRunner } from './runner.mjs';
import { declaration } from './resources.mjs';

const identity = Object.freeze({ database: 'ai_itrade_test', user: 'ai_itrade_test', sessionUser: 'ai_itrade_test', serverPort: 5432, version: '160006' });
const fakeUrl = 'injected-not-a-database-url';
const initialState = () => ({ permissions: [], menus: [], grants: [{ id: 'existing-grant', roleId: 'operator', permissionId: 'old', deletedAt: null }], roleMenus: [{ roleId: 'operator', menuId: 'plugin-menu' }] });

// Transactional in-memory substitute exercises the real runner's control flow,
// NOT Prisma/PostgreSQL isolation/locks/constraints. Those need coordinator PG.
function harness(initial = initialState(), options = {}) {
  let state = structuredClone(initial), attempts = 0;
  const events = [];
  const run = createRunner({
    withDatabase: async operation => {
      events.push('guard');
      if (options.guardFailure) throw new Error('Guard refused target');
      return operation(options.identity ?? identity, fakeUrl);
    },
    createPrisma: url => {
      assert.equal(url, fakeUrl); events.push('factory');
      return {
        $transaction: async (operation, settings) => {
          events.push(['begin', settings]);
          const draft = structuredClone(state); let readOnly = false;
          const read = new Set();
          const delegate = table => ({
            findMany: async () => { read.add(table); events.push('read-' + table); return structuredClone(draft[table]); },
            create: async ({ data }) => {
              assert.equal(read.size, 2, 'All snapshots must be read before the first write');
              assert.equal(readOnly, false); events.push('create-' + table); attempts++;
              if (attempts === options.failAt) throw new Error('Injected insert failure');
              draft[table].push({ ...data, ...(table === 'menus' ? { deletedAt: null } : { id: 'generated-' + draft[table].length }) });
            },
            update: () => { throw new Error('Unexpected overwrite'); }, upsert: () => { throw new Error('Unexpected upsert'); },
          });
          const tx = {
            $queryRaw: async () => { events.push('identity'); return [options.actualIdentity ?? identity]; },
            $executeRaw: async strings => {
              const sql = strings.join('?'); events.push(sql);
              if (sql === 'SET TRANSACTION READ ONLY') readOnly = true;
            },
            sysPermission: delegate('permissions'), sysMenu: delegate('menus'),
            sysRolePermission: { create: () => { throw new Error('Unexpected grant'); } },
            sysRoleMenu: { create: () => { throw new Error('Unexpected menu grant'); } },
          };
          try { const result = await operation(tx); state = draft; events.push('commit'); return result; }
          catch (error) { events.push('rollback'); throw error; }
        },
        $disconnect: async () => { events.push('disconnect'); },
      };
    },
  });
  return { run, events, state: () => structuredClone(state), attempts: () => attempts };
}

test('entry defaults to read-only plan and returns a full plan with no writes', async () => {
  const db = harness(); const before = db.state(), result = await db.run();
  assert.equal(result.status, 'CORE_RESOURCES_PLAN'); assert.equal(result.plan.changes, 17); assert.equal(result.created, 0);
  assert.equal(db.attempts(), 0); assert.deepEqual(db.state(), before);
  assert.ok(db.events.includes('SET TRANSACTION READ ONLY'));
  assert.equal(db.events[0], 'guard'); assert.equal(db.events.at(-1), 'disconnect');
});

test('explicit apply locks both resource tables before its current snapshot; repeat changes zero and original grants remain byte-for-byte', async () => {
  const initial = initialState();
  initial.menus.push({ id: 'plugin-menu', path: '/admin/plugins/ai-itrade', title: '既有入口', type: 'menu', pluginCode: 'ai-itrade',
    parentId: null, permissionCode: 'plugin.ai-itrade.access', status: 'active', visible: true, deletedAt: null, icon: null, sortOrder: 2 });
  const db = harness(initial); const result = await db.run('apply');
  assert.equal(result.created, 17); assert.equal(result.roleGrantsAdded, 0); assert.equal(result.existingRowsChanged, 0);
  assert.deepEqual(db.state().grants, initial.grants); assert.deepEqual(db.state().roleMenus, initial.roleMenus);
  assert.deepEqual(db.state().menus[0], initial.menus[0]);
  const begin = db.events.find(event => Array.isArray(event));
  assert.equal(begin[1].isolationLevel, 'ReadCommitted');
  const lock = db.events.indexOf('LOCK TABLE public.sys_permission, public.sys_menu IN SHARE ROW EXCLUSIVE MODE');
  assert.ok(lock > db.events.indexOf('identity') && lock < db.events.indexOf('read-menus'));
  const after = db.state(), repeat = await db.run('apply');
  assert.equal(repeat.created, 0); assert.equal(repeat.plan.changes, 0); assert.deepEqual(db.state(), after);
});

test('last-resource conflict rejects before any insert, even with earlier resources missing', async () => {
  const initial = initialState();
  initial.menus.push({ ...declaration.menus.at(-1), deletedAt: new Date() });
  const db = harness(initial);
  await assert.rejects(db.run('apply'), { code: 'MENU_CONFLICT' });
  assert.equal(db.attempts(), 0); assert.deepEqual(db.state(), initial);
  assert.ok(db.events.includes('rollback')); assert.equal(db.events.at(-1), 'disconnect');
});

test('insert failure after earlier permission and menu creates rolls the entire transaction back', async () => {
  const initial = initialState(); const db = harness(initial, { failAt: 15 });
  await assert.rejects(db.run('apply'), /Injected insert failure/);
  assert.equal(db.attempts(), 15); assert.deepEqual(db.state(), initial);
  assert.ok(db.events.includes('rollback')); assert.ok(!db.events.includes('commit')); assert.equal(db.events.at(-1), 'disconnect');
});

test('guard refusal, wrong guarded identity and Prisma connection mismatch all fail closed', async () => {
  const guard = harness(undefined, { guardFailure: true });
  await assert.rejects(guard.run('apply')); assert.deepEqual(guard.events, ['guard']);
  const target = harness(undefined, { identity: { ...identity, database: 'aij_foundation_test' } });
  await assert.rejects(target.run('apply')); assert.deepEqual(target.events, ['guard']);
  for (const change of [{ database: 'other' }, { user: 'other' }, { sessionUser: 'other' }, { serverPort: 55440 }, { version: '170000' }]) {
    const db = harness(undefined, { actualIdentity: { ...identity, ...change } });
    await assert.rejects(db.run('apply')); assert.equal(db.attempts(), 0); assert.ok(db.events.includes('rollback'));
    assert.equal(db.events.at(-1), 'disconnect');
  }
});

test('unknown action fails before target loading, and invalid CLI never exposes the raw error', async () => {
  const db = harness(); await assert.rejects(db.run('seed')); assert.deepEqual(db.events, []);
  for (const args of [['--apply'], ['apply', 'postgresql://private-value']]) {
    const child = spawnSync(process.execPath, [fileURLToPath(new URL('./main.mjs', import.meta.url)), ...args], { encoding: 'utf8' });
    assert.equal(child.status, 1); assert.equal(child.stdout, '');
    assert.deepEqual(JSON.parse(child.stderr), { status: 'REJECTED', reason: 'CORE_RESOURCES_REJECTED' });
  }
  // Importing the actual production module must not load test state or connect.
  const { main } = await import('./main.mjs'); assert.equal(typeof main, 'function');
});
