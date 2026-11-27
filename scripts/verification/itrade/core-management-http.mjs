import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState, privateJson } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';

const { values } = loadTestState();
const accounts = JSON.parse(readFileSync(resolve(root, '.local-data/ai-itrade/test/synthetic-accounts.json')));
const run = 'b4-core-' + randomUUID(), suffix = randomBytes(5).toString('hex');
const results = [], trace = [], created = {};
let rootToken, lastRequest = 'initial-target', configurationRestore = null;
const endpoints = ['/admin/users', '/admin/roles', '/admin/clients', '/admin/dicts', '/admin/scoped-configs', '/admin/logs'];
const paths = ['/auth/admin-users', '/auth/roles', '/auth/clients', '/auth/dictionaries', '/auth/configuration', '/auth/audit-logs'];
async function request(id, path, expected, { method = 'GET', body, token = rootToken } = {}) {
  lastRequest = id;
  // Every actual request that can write audit/metadata is preceded by the project target guard.
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + id;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, headers: {
    'content-type': 'application/json', origin: values.WEB_URL, 'x-correlation-id': correlationId,
    ...(token ? { authorization: 'Bearer ' + token } : {})
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) });
  const parsed = await response.json();
  const observation = { id, path, method, status: response.status, expected, correlationId, pass: response.status === expected };
  trace.push(observation); assert.equal(response.status, expected, id + ' HTTP status');
  assert.equal(response.headers.get('x-correlation-id'), correlationId, id + ' request correlation');
  if ([401, 403].includes(expected)) { assert.equal(parsed.success, false); assert.match(response.headers.get('cache-control'), /no-store/); }
  results.push(observation); return parsed.data;
}
const flatten = rows => rows.flatMap(row => [row, ...flatten(row.children ?? [])]);
async function login(id, credentials) { return (await request(id, '/auth/login', 200, { method: 'POST', token: null, body: { username: credentials.username, password: credentials.password } })).accessToken; }
try {
  rootToken = await login('root-login', accounts.admins[0]);
  const denied = await login('ungranted-login', accounts.admins[2]);
  const menu = flatten(await request('root-menu', '/admin/menus/my', 200));
  for (const path of paths) assert.ok(menu.some(row => row.path === path), 'Core page must be in actual authorized menu: ' + path);
  const ungrantedMenu = flatten(await request('ungranted-menu', '/admin/menus/my', 200, { token: denied }));
  for (const path of paths) assert.ok(!ungrantedMenu.some(row => row.path === path));
  for (const [index, path] of endpoints.entries()) {
    await request('anonymous-read-' + index, path, 401, { token: null });
    await request('ungranted-read-' + index, path, 403, { token: denied });
    await request('root-read-' + index, path, 200);
  }
  const role = await request('create-role', '/admin/roles', 201, { method: 'POST', body: { roleCode: 'itrade_b4_' + suffix, roleName: 'B4合成只读角色', remark: 'Pure synthetic B4 verification' } });
  created.roleId = role.id;
  await request('edit-role', '/admin/roles/' + role.id, 200, { method: 'PATCH', body: { roleName: 'B4合成只读角色已更新' } });
  assert.equal((await request('reread-role', '/admin/roles/' + role.id, 200)).roleName, 'B4合成只读角色已更新');
  const credential = { username: 'itrade-b4-' + suffix, password: 'It4!' + randomBytes(18).toString('hex') };
  const member = await request('create-admin', '/admin/users', 201, { method: 'POST', body: { ...credential, realName: 'B4合成只读管理员', roleIds: [role.id] } });
  created.adminId = member.id;
  privateJson(resolve(root, '.local-data/ai-itrade/test/b4-core-accounts-' + suffix + '.json'), { run, admin: { ...credential, id: member.id }, roleId: role.id });
  privateJson(resolve(root, '.local-data/ai-itrade/test/b4-core-accounts.json'), { run, admin: { ...credential, id: member.id }, roleId: role.id });
  await request('edit-admin', '/admin/users/' + member.id, 200, { method: 'PATCH', body: { realName: 'B4合成只读管理员已更新' } });
  const adminReadback = await request('reread-admin', '/admin/users/' + member.id, 200);
  assert.equal(adminReadback.realName, 'B4合成只读管理员已更新'); assert.equal(Object.hasOwn(adminReadback, 'passwordHash'), false);
  const permissionPage = await request('permission-catalog', '/admin/permissions/manage?q=admin.dict.read', 200);
  const readPermission = permissionPage.items.find(row => row.permissionCode === 'admin.dict.read'); assert.ok(readPermission);
  await request('grant-read-only', '/admin/roles/' + role.id + '/permissions', 200, { method: 'PUT', body: { permissionIds: [readPermission.id] } });
  const readOnlyToken = await login('readonly-login', credential);
  assert.ok(flatten(await request('readonly-menu', '/admin/menus/my', 200, { token: readOnlyToken })).some(row => row.path === '/auth/dictionaries'));
  await request('readonly-dict-read', '/admin/dicts', 200, { token: readOnlyToken });
  await request('readonly-write-denied', '/admin/dicts', 403, { token: readOnlyToken, method: 'POST', body: { dictCode: 'custom.b4.denied.' + suffix, dictName: 'Must not be created' } });
  await request('anonymous-write-denied', '/admin/dicts', 401, { token: null, method: 'POST', body: { dictCode: 'custom.b4.anonymous.' + suffix, dictName: 'Must not be created' } });
  const dictionary = await request('create-dictionary', '/admin/dicts', 201, { method: 'POST', body: { dictCode: 'custom.b4.' + suffix, dictName: 'B4纯合成字典', isPublic: false } });
  created.dictionaryId = dictionary.id;
  await request('edit-dictionary', '/admin/dicts/' + dictionary.id, 200, { method: 'PATCH', body: { dictName: 'B4纯合成字典已更新' } });
  const dictionaries = await request('reread-dictionary', '/admin/dicts?q=custom.b4.' + suffix, 200);
  assert.equal(dictionaries.total, 1); assert.equal(dictionaries.items[0].dictName, 'B4纯合成字典已更新');
  const item = await request('create-item', '/admin/dicts/' + dictionary.id + '/items', 201, { method: 'POST', body: { itemValue: 'sample', itemLabel: '合成条目' } });
  await request('edit-item', '/admin/dict-items/' + item.id, 200, { method: 'PATCH', body: { itemLabel: '合成条目已更新' } });
  assert.equal((await request('reread-item', '/admin/dicts/' + dictionary.id + '/items', 200)).items[0].itemLabel, '合成条目已更新');
  // Verify scope and optimistic locking using a non-secret project configuration, preserving prior values.
  const key = 'internal.retentionDays', profile = await request('project-profile', '/admin/project-profile', 200);
  const configs = await request('config-list-before', '/admin/scoped-configs?scope=project&scopeId=' + profile.id, 200);
  const prior = configs.find(row => row.configKey === key);
  const input = { scope: 'project', scopeId: profile.id, valueType: 'number', configValue: '31', isPublic: false, status: 'active', expectedVersion: prior?.version ?? 0 };
  const saved = await request('save-config', '/admin/scoped-configs/' + key, 200, { method: 'PUT', body: input });
  configurationRestore = { path: '/admin/scoped-configs/' + key, body: { ...input, expectedVersion: saved.version, configValue: String(prior?.configValue ?? 30), status: prior?.status ?? 'disabled', isPublic: prior?.isPublic ?? false } };
  const resolved = await request('resolve-config', '/admin/scoped-configs/' + key + '/resolved', 200);
  assert.equal(resolved.configValue, 31); assert.equal(resolved.source, 'project');
  await request('stale-version-denied', '/admin/scoped-configs/' + key, 409, { method: 'PUT', body: input });
  await request('foreign-scope-denied', '/admin/scoped-configs/' + key, 403, { method: 'PUT', body: { ...input, scopeId: randomUUID(), expectedVersion: saved.version } });
  await request('restore-config', configurationRestore.path, 200, { method: 'PUT', body: configurationRestore.body });
  configurationRestore = null;
  await request('revoke-read-only', '/admin/roles/' + role.id + '/permissions', 200, { method: 'PUT', body: { permissionIds: [] } });
  await request('revoked-read-denied', '/admin/dicts', 403, { token: readOnlyToken });
  assert.ok(!flatten(await request('revoked-menu', '/admin/menus/my', 200, { token: readOnlyToken })).some(row => row.path === '/auth/dictionaries'));
  await request('disable-admin', '/admin/users/' + member.id + '/status', 200, { method: 'PATCH', body: { enabled: false } });
  await request('disabled-old-session', '/auth/me', 401, { token: readOnlyToken });
  await request('disabled-new-login', '/auth/login', 401, { method: 'POST', token: null, body: credential });
  await request('enable-admin', '/admin/users/' + member.id + '/status', 200, { method: 'PATCH', body: { enabled: true } });
  await request('enabled-old-session-still-denied', '/auth/me', 401, { token: readOnlyToken });
  await login('enabled-fresh-login', credential);
  for (const [id, action] of [['create-admin', 'created'], ['edit-role', 'role_updated'], ['create-dictionary', 'dict_created'], ['save-config', 'scoped_config_updated']]) {
    const correlationId = run + '-' + id;
    const logs = await request('audit-' + id, '/admin/logs?correlationId=' + encodeURIComponent(correlationId), 200);
    assert.equal(logs.total, 1); assert.equal(logs.items[0].action, action); assert.equal(logs.items[0].status, 'success');
    for (const secret of [credential.password, accounts.admins[0].password, rootToken, readOnlyToken]) assert.ok(!JSON.stringify(logs).includes(secret));
  }
  const report = { status: 'PASS', at: new Date().toISOString(), run, checks: results.length, results, created, syntheticOnly: true, existingAccountsAndRolesUnchanged: true, configurationRestored: true };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B4-core-management-http.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, syntheticOnly: true, configurationRestored: true }));
} catch (error) {
  const report = { status: 'FAIL', at: new Date().toISOString(), run, lastRequest, checks: results.length, results, created, errorType: error.name };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B4-core-management-http.json'), JSON.stringify(report, null, 2) + '\n');
  console.error(JSON.stringify({ status: 'FAIL', lastRequest, checksCompleted: results.length, errorType: error.name })); process.exitCode = 1;
} finally {
  if (configurationRestore) {
    let restored = false;
    try { await request('cleanup-restore-config', configurationRestore.path, 200, { method: 'PUT', body: configurationRestore.body }); restored = true; } catch { /* Version conflicts must never overwrite another writer. Keep a failed cleanup explicit. */ }
    const reportPath = resolve(root, '.artifacts/itrade-test/B4-core-management-http.json');
    const report = JSON.parse(readFileSync(reportPath));
    report.configurationRestored = restored; report.cleanup = restored ? 'restored-original-project-value' : 'blocked-requires-coordinator-review';
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  }
  writeFileSync(resolve(root, '.artifacts/itrade-test/B4-core-management-trace.jsonl'), trace.map(item => JSON.stringify(item)).join('\n') + '\n');
}
