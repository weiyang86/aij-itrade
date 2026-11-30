import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { executionPolicy, finalStatus, readCsv, stages } from './contract.mjs';
import { temporaryAssignment, temporaryAuditFault, transaction } from './temporary.mjs';

const entry = new URL('./main.mjs', import.meta.url);

test('pure entry import and every invalid argument refuse before ANY non-builtin runtime import or side effect', () => {
  const directory = mkdtempSync(join(tmpdir(), 'b11v-import-'));
  try {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { registerHooks } from 'node:module';
      let unexpectedImports = 0;
      registerHooks({ resolve(specifier, context, next) {
        if (specifier.startsWith('node:') || specifier === ${JSON.stringify(entry.href)}) return next(specifier, context);
        unexpectedImports++; throw new Error('FORBIDDEN_RUNTIME_IMPORT');
      } });
      globalThis.fetch = () => { throw new Error('FORBIDDEN_HTTP'); };
      const { main } = await import(${JSON.stringify(entry.href)});
      for (const argv of [undefined, null, {}, [], ['--help'], ['--execute=1'], ['--execute','extra'], ['extra','--execute']]) {
        await assert.rejects(main(argv), error => error.code === 'B11_EXPLICIT_EXECUTION_REQUIRED');
      }
      assert.equal(unexpectedImports, 0);
    `], { cwd: directory, encoding: 'utf8', timeout: 10000 });
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, '');
    assert.deepEqual(readdirSync(directory), []);
  } finally { rmSync(directory, { recursive: true }); }
});

test('direct CLI invalid inputs produce REJECTED, with no artifact, runtime, HTTP or database execution', () => {
  const directory = mkdtempSync(join(tmpdir(), 'b11v-cli-'));
  try {
    for (const argv of [[], ['--execute=1'], ['--execute', 'extra']]) {
      const child = spawnSync(process.execPath, [fileURLToPath(entry), ...argv], { cwd: directory, encoding: 'utf8', timeout: 10000 });
      assert.equal(child.status, 1); assert.equal(child.stdout, '');
      assert.deepEqual(JSON.parse(child.stderr), { status: 'REJECTED', reason: 'B11_EXPLICIT_EXECUTION_REQUIRED' });
    }
    assert.deepEqual(readdirSync(directory), []);
  } finally { rmSync(directory, { recursive: true }); }
});

test('execution module import stays inert and does not load private runtime transitively', () => {
  const target = new URL('./execute.mjs', import.meta.url).href;
  const allowed = ['execute.mjs', 'contract.mjs', 'temporary.mjs'].map(name => new URL(name, import.meta.url).href);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { registerHooks, syncBuiltinESMExports } from 'node:module';
    import fs from 'node:fs';
    import childProcess from 'node:child_process';
    const readFile = fs.readFileSync;
    fs.readFileSync = (path, ...args) => {
      if (/\\.local-data|(?:^|[/\\\\])\\.env(?:$|[.])/u.test(String(path))) throw new Error('FORBIDDEN_PRIVATE_READ');
      return readFile(path, ...args);
    };
    for (const method of ['writeFileSync','mkdirSync','chmodSync','unlinkSync','rmSync']) fs[method] = () => { throw new Error('FORBIDDEN_WRITE'); };
    for (const method of ['spawnSync','execFileSync','spawn','exec','execFile']) childProcess[method] = () => { throw new Error('FORBIDDEN_PROCESS'); };
    syncBuiltinESMExports();
    registerHooks({ resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (!result.url.startsWith('node:') && !${JSON.stringify(allowed)}.includes(result.url)) throw new Error('FORBIDDEN_RUNTIME_IMPORT');
      return result;
    } });
    globalThis.fetch = () => { throw new Error('FORBIDDEN_HTTP'); };
    await import(${JSON.stringify(target)});
  `], { encoding: 'utf8', timeout: 10000 });
  assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, '');
});

test('guarded transaction uses the same checked SQL client and rolls back operation failure', async () => {
  const calls = [], sentinel = new Error('operation failed');
  const db = { query: async sql => { calls.push(sql); return { rows: [] }; } };
  let guarded = 0;
  await assert.rejects(transaction(async operation => { guarded++; return operation(db); }, async same => {
    assert.equal(same, db); await same.query('DML_SENTINEL'); throw sentinel;
  }), error => error === sentinel);
  assert.equal(guarded, 1); assert.deepEqual(calls, ['BEGIN', 'DML_SENTINEL', 'ROLLBACK']);
});

test('existing original assignment cannot be overwritten, deleted, or treated as our cleanup property', async () => {
  const calls = [], cleanup = [];
  const db = { query: async sql => {
    calls.push(sql);
    if (sql.startsWith('SELECT r.id')) return { rows: [{ id: 'parent' }], rowCount: 1 };
    if (sql.startsWith('SELECT 1 FROM ai_itrade_record_assignment')) return { rows: [{ exists: true }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  } };
  const assignment = temporaryAssignment(operation => operation(db), { projectId: 'project', enterpriseId: 'enterprise',
    workspaceId: 'workspace', memberId: 'user', recordId: 'parent' }, cleanup);
  await assert.rejects(assignment.insert(), /B11_EXISTING_ASSIGNMENT/); await assignment.remove();
  assert.equal(cleanup[0].status, 'NOT_CREATED');
  assert.ok(!calls.some(sql => /^(INSERT|UPDATE|DELETE)/.test(sql)));
});

test('fault setup rejects unsafe CID before opening a database connection', () => {
  let opened = false;
  assert.throws(() => temporaryAuditFault(() => { opened = true; }, ["cid'); DROP TABLE audit_log;--"], []));
  assert.throws(() => temporaryAuditFault(() => { opened = true; }, ['safe_cid'], [], { module: "other'; DROP TABLE audit_log;--" }));
  assert.equal(opened, false);
});

test('new assignment cleanup binds every original scope/key plus the exact insert marker on a fresh guarded connection', async () => {
  const cleanup = [], calls = []; let guarded = 0, insertParameters;
  const binding = { projectId: 'project', enterpriseId: 'enterprise', workspaceId: 'workspace', memberId: 'user', recordId: 'parent' };
  const db = { query: async (sql, parameters) => {
    calls.push(sql);
    if (sql.startsWith('SELECT r.id')) return { rows: [{ id: 'parent' }], rowCount: 1 };
    if (sql.startsWith('SELECT 1 FROM ai_itrade_record_assignment')) return { rows: [], rowCount: 0 };
    if (sql.startsWith('INSERT')) { insertParameters = parameters; return { rows: [{ marker: parameters[4] }], rowCount: 1 }; }
    if (sql.startsWith('DELETE')) {
      assert.match(sql, /project_id=\$1 AND enterprise_id=\$2/);
      assert.match(sql, /record_id=\$3 AND member_id=\$4 AND created_at=\$5::timestamp/);
      assert.deepEqual(parameters, insertParameters); return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  } };
  const assignment = temporaryAssignment(operation => { guarded++; return operation(db); }, binding, cleanup);
  await assignment.insert(); await assignment.remove(); await assignment.remove();
  assert.equal(guarded, 2); assert.equal(cleanup[0].status, 'REMOVED_EXACT');
  assert.equal(calls.filter(sql => sql === 'BEGIN').length, 2);
  assert.equal(calls.filter(sql => sql.startsWith('DELETE')).length, 1);
});

test('audit cleanup refuses a replaced object identity without DROP or broad compensation', async () => {
  const cleanup = [], calls = []; let installed = false, replaced = false;
  const db = { query: async (sql) => {
    calls.push(sql);
    if (sql.includes('FROM pg_proc')) return { rows: installed ? [{ oid: replaced ? '999' : '100', definition: 'our function' }] : [] };
    if (sql.includes('FROM pg_trigger')) return { rows: installed ? [{ oid: '101', function_oid: '100', definition: 'our trigger' }] : [] };
    if (sql.startsWith('CREATE TRIGGER')) installed = true;
    return { rows: [], rowCount: 0 };
  } };
  const fault = temporaryAuditFault(operation => operation(db), ['b11_cid'], cleanup);
  await fault.install(); replaced = true;
  await assert.rejects(fault.remove()); assert.equal(cleanup[0].status, 'FAIL');
  assert.ok(!calls.some(sql => sql.startsWith('DROP'))); assert.equal(calls.at(-1), 'ROLLBACK');
});

test('partial checks, failed/unfinished cleanup, or any execution error can never report PASS', () => {
  const passed = stages.map(name => ({ name, status: 'PASS' }));
  assert.equal(finalStatus(passed, [{ status: 'REMOVED_EXACT' }, { status: 'NOT_CREATED' }]), 'PASS');
  for (const status of ['FAIL', 'CLEANUP_REQUIRED', 'UNKNOWN']) assert.equal(finalStatus(passed, [{ status }]), 'FAIL');
  assert.equal(finalStatus(passed.slice(1), []), 'FAIL');
  assert.equal(finalStatus(passed.map((c, i) => i ? c : { ...c, status: 'NOT_RUN' }), []), 'FAIL');
  assert.equal(finalStatus(passed, [], 'HTTP_FAILURE'), 'FAIL');
  assert.equal(executionPolicy.retryOn429, false); assert.equal(executionPolicy.maximumFreshLogins, 5);
});

test('independent CSV inspection preserves comma, quote and multiline content and rejects malformed output', () => {
  assert.deepEqual(readCsv('\ufeff"ID","Note"\r\n"1","\'=SUM(1,2)\n""quoted"",合成"\r\n'), [['ID', 'Note'], ['1', '\'=SUM(1,2)\n"quoted",合成']]);
  for (const invalid of ['"ID"\r\n', '\ufeffID\r\n', '\ufeff"ID"\n', '\ufeff"ID"\r\n"unclosed\r\n']) assert.throws(() => readCsv(invalid));
});
