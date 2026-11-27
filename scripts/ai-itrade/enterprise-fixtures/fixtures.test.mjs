import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { additionalAccountIdentities, buildFixture, stableId } from './fixtures.mjs';
import { applyPlan, planOwnership, planSeed } from './plan.mjs';
import { createRepository } from './repository.mjs';

// Deliberately fake, non-secret identities. No test reads local test configuration.
const base = { instanceId: 'fake-instance', projectId: 'project-test', workspaceIds: ['workspace-A', 'workspace-B'],
  clients: ['admin', 'operator', 'user', 'outsider'].map((name, i) => ({ id: 'base-' + i, roleId: 'legacy-' + i, username: 'fake-' + name, email: name + '@example.test', nickname: '合成' + name })) };
const extra = { clients: ['admin', 'operator', 'user'].map((name, i) => ({ id: 'extra-' + i, username: 'fake-b-' + name, email: 'b-' + name + '@example.test', nickname: '合成B' + name })) };
const fixture = buildFixture(base, extra);
function initial() {
  return { project: { id: base.projectId, code: 'ai-itrade-test', environment: 'test', status: 'active' },
    workspaces: fixture.workspaces.map(x => ({ ...x, status: 'active' })),
    members: base.clients.map(x => ({ ...x, status: 'active', passwordHash: 'preserved-' + x.id })),
    roles: base.clients.map((x, i) => ({ id: x.roleId, workspaceId: base.workspaceIds[i === 3 ? 1 : 0], code: 'test-role-' + i, name: x.nickname, isSystem: true, status: 'active' })),
    memberships: base.clients.map((x, i) => ({ id: 'membership-' + i, workspaceId: base.workspaceIds[i === 3 ? 1 : 0], memberId: x.id, roleId: x.roleId, status: 'active', sessionVersion: 0 })),
    permissions: [{ id: 'context-read', code: 'workspace.context.read', status: 'active' }],
    enterprises: [], homes: [], records: [], assignments: [], grants: [{ roleId: 'unrelated-role', permissionId: 'unrelated-permission' }] };
}
function fakeRepository(state = initial(), failAt = -1) {
  return { state, operations: [], async transaction(operation) {
    const next = structuredClone(this.state), operations = [];
    const result = await operation({ snapshot: async () => structuredClone(next),
      insert: async (table, row) => { if (operations.length === failAt) throw new Error('fake insert failure'); operations.push({ table, row }); next[table].push(structuredClone(row)); },
      transition: async row => { const target = next.memberships.find(x => x.id === row.id); assert.equal(target.roleId, row.fromRoleId); target.roleId = row.toRoleId; target.sessionVersion++; operations.push({ transition: row }); }
    });
    this.state = next; this.operations.push(...operations); return result;
  } };
}
async function seeded() { const repo = fakeRepository(); await applyPlan(repo, snapshot => planSeed(fixture, snapshot)); return repo.state; }
function ownershipPlan(request, snapshot) {
  const result = planOwnership(request, snapshot);
  return { inserts: [...result.records.map(row => ({ table: 'records', row })), ...result.assignments.map(row => ({ table: 'assignments', row }))], transitions: [], unchanged: result.unchanged };
}

test('stable identifiers, explicit project/Workspace, six synthetic sources and unchanged base', () => {
  const identities = additionalAccountIdentities('fake-instance'); assert.equal(identities.length, 3); assert.ok(!JSON.stringify(identities).includes('password'));
  assert.deepEqual(additionalAccountIdentities('fake-instance'), identities);
  const before = structuredClone(base); assert.deepEqual(buildFixture(base, extra), fixture); assert.deepEqual(base, before);
  assert.equal(stableId('same', 'same'), stableId('same', 'same')); assert.notEqual(stableId('same', 'A'), stableId('same', 'B'));
  assert.equal(fixture.enterprises.length, 2); assert.equal(fixture.ownership.mappings.length, 6);
  assert.equal(new Set(fixture.ownership.mappings.map(x => x.sourceKey)).size, 6);
  for (const enterprise of fixture.enterprises) {
    const rows = fixture.ownership.mappings.filter(x => x.enterpriseId === enterprise.id);
    assert.equal(rows.length, 3); assert.ok(rows.every(x => x.synthetic && x.sourceRef.includes('synthetic:b3-c1')));
    assert.equal(rows[0].assigneeMemberIds.length, 0); assert.equal(rows[1].assigneeMemberIds.length, 1); assert.equal(rows[2].assigneeMemberIds.length, 0);
    assert.equal(rows[1].ownerMemberId, rows[2].ownerMemberId); assert.notEqual(rows[0].ownerMemberId, rows[1].ownerMemberId);
  }
  assert.ok(!fixture.homes.some(x => x.memberId === base.clients[3].id));
  assert.ok(fixture.memberships.some(x => x.memberId === base.clients[0].id && x.workspaceId === base.workspaceIds[1]));
});

test('pure seed plans no mutation and only three legacy role transitions', () => {
  const state = initial(), before = structuredClone(state); const plan = planSeed(fixture, state);
  assert.deepEqual(state, before); assert.equal(plan.transitions.length, 3); assert.equal(plan.inserts.filter(x => x.table === 'members').length, 3);
  assert.equal(plan.inserts.filter(x => x.table === 'grants').length, 6);
  assert.ok(plan.inserts.filter(x => x.table === 'grants').every(x => x.row.permissionId === 'context-read'));
  assert.ok(!JSON.stringify(plan).includes('password')); assert.equal(plan.inserts.length, 35);
});

test('fake repository repeat creates zero, preserves password/status, outsider and unrelated grants', async () => {
  const repository = fakeRepository(), before = structuredClone(repository.state);
  const first = await applyPlan(repository, snapshot => planSeed(fixture, snapshot)); assert.equal(first.inserted, 35); assert.equal(first.transitioned, 3);
  const saved = structuredClone(repository.state);
  const repeat = await applyPlan(repository, snapshot => planSeed(fixture, snapshot)); assert.equal(repeat.inserted, 0); assert.equal(repeat.transitioned, 0); assert.deepEqual(repository.state, saved);
  for (const member of before.members) assert.deepEqual(repository.state.members.find(x => x.id === member.id), member);
  assert.deepEqual(repository.state.memberships.find(x => x.memberId === base.clients[3].id), before.memberships[3]);
  assert.ok(repository.state.grants.some(x => x.roleId === 'unrelated-role'));
  assert.equal(repository.state.memberships[0].sessionVersion, 1);
});

test('revoked grants are never restored by repeat', async () => {
  const repository = fakeRepository(await seeded()); repository.state.grants = [];
  const result = await applyPlan(repository, snapshot => planSeed(fixture, snapshot)); assert.equal(result.inserted, 0); assert.deepEqual(repository.state.grants, []);
});

test('fake transaction rolls back all mutations on application failure', async () => {
  const repository = fakeRepository(initial(), 4), before = structuredClone(repository.state);
  await assert.rejects(applyPlan(repository, snapshot => planSeed(fixture, snapshot)), /fake insert failure/); assert.deepEqual(repository.state, before);
});

const seedRejections = [
  ['wrong project', s => { s.project.id = 'other'; }],
  ['wrong environment', s => { s.project.environment = 'development'; }],
  ['inactive Workspace', s => { s.workspaces[0].status = 'disabled'; }],
  ['wrong Workspace code', s => { s.workspaces[0].code = 'other'; }],
  ['missing base member', s => { s.members.shift(); }],
  ['identity collision', s => { s.members[0].id = 'unknown'; }],
  ['inactive base member', s => { s.members[1].status = 'disabled'; }],
  ['deleted base member', s => { s.members[2].deletedAt = 'now'; }],
  ['unknown role', s => { s.memberships[0].roleId = 'unknown'; }],
  ['legacy role identity mismatch', s => { s.roles[0].code = 'unexpected'; }],
  ['inactive legacy role', s => { s.roles[0].status = 'disabled'; }],
  ['disabled membership', s => { s.memberships[0].disabledAt = 'now'; }],
  ['removed membership', s => { s.memberships[0].removedAt = 'now'; }],
  ['duplicate membership', s => { s.memberships.push(structuredClone(s.memberships[0])); }],
  ['missing read permission', s => { s.permissions = []; }],
  ['disabled read permission', s => { s.permissions[0].status = 'disabled'; }],
  ['unknown B identity', s => { s.members.push({ ...fixture.members[3], id: 'unknown' }); }],
  ['enterprise collision', s => { s.enterprises.push({ ...fixture.enterprises[0], id: 'other' }); }],
  ['outsider home', s => { s.homes.push({ projectId: fixture.projectId, memberId: fixture.outsiderMemberId, homeEnterpriseId: fixture.enterprises[1].id }); }]
];
for (const [name, change] of seedRejections) test('seed refuses ' + name + ' before writes', async () => {
  const state = initial(); change(state); const repository = fakeRepository(state), before = structuredClone(state);
  await assert.rejects(applyPlan(repository, snapshot => planSeed(fixture, snapshot))); assert.deepEqual(repository.state, before); assert.equal(repository.operations.length, 0);
});

test('established mappings cannot be reassigned or recreated after access removal', async () => {
  for (const change of [s => { s.memberships.shift(); }, s => { s.roles = s.roles.filter(x => x.id !== fixture.roles[0].id); },
    s => { s.memberships[0].roleId = base.clients[0].roleId; }, s => { s.homes[0].homeEnterpriseId = fixture.enterprises[1].id; }, s => { s.homes.shift(); },
    s => { s.enterprises[0].status = 'disabled'; }, s => { s.members[4].status = 'disabled'; }]) {
    const state = await seeded(); change(state); assert.throws(() => planSeed(fixture, state));
  }
});

test('ownership planning is repeatable, exact, nonmutating and preserves ordering independence', async () => {
  const state = await seeded(), before = structuredClone(state);
  const plan = planOwnership(fixture.ownership, state); assert.equal(plan.unchanged, 6); assert.equal(plan.records.length, 0); assert.deepEqual(state, before);
  state.enterprises.reverse(); state.memberships.reverse(); state.members.reverse();
  assert.deepEqual(planOwnership(fixture.ownership, state), plan);
});

const ownershipRejections = [
  ['missing mappings', r => { delete r.mappings; }],
  ['missing enterprise mapping', r => { delete r.mappings[0].enterpriseId; }],
  ['missing owner mapping', r => { delete r.mappings[0].ownerMemberId; }],
  ['missing explicit assignees', r => { delete r.mappings[0].assigneeMemberIds; }],
  ['unknown metadata', r => { r.mappings[0].password = 'fake-value'; }],
  ['duplicate same source key', r => { r.mappings.push(structuredClone(r.mappings[0])); }],
  ['conflicting same source key', r => { r.mappings.push({ ...r.mappings[0], enterpriseId: fixture.enterprises[1].id }); }],
  ['duplicate record id', r => { r.mappings[1].id = r.mappings[0].id; }],
  ['wrong request project', r => { r.projectId = 'other'; }],
  ['cross-project record', r => { r.mappings[0].projectId = 'other'; }],
  ['unknown enterprise', r => { r.mappings[0].enterpriseId = 'unknown'; }],
  ['unknown owner', r => { r.mappings[0].ownerMemberId = 'unknown'; }],
  ['owner outside enterprise', r => { r.mappings[0].ownerMemberId = extra.clients[2].id; }],
  ['unknown assignee', r => { r.mappings[0].assigneeMemberIds = ['unknown']; }],
  ['cross-enterprise assignee', r => { r.mappings[0].assigneeMemberIds = [extra.clients[2].id]; }],
  ['duplicate assignee', r => { r.mappings[1].assigneeMemberIds.push(r.mappings[1].assigneeMemberIds[0]); }],
  ['non-synthetic row', r => { r.mappings[0].synthetic = false; }],
  ['unverifiable source', r => { r.mappings[0].sourceRef = 'customer-source'; }],
  ['source enterprise mismatch', r => { r.mappings[0].sourceKey = 'b3-c1:v1:other:user-own'; r.mappings[0].sourceRef = 'urn:ai-itrade:synthetic:b3-c1:v1:other:user-own'; }],
  ['unknown source key', r => { r.mappings[0].sourceKey = 'external'; }],
  ['existing owner reassignment', r => { r.mappings[0].ownerMemberId = base.clients[1].id; }],
  ['existing enterprise reassignment', r => { r.mappings[0].enterpriseId = fixture.enterprises[1].id; }],
  ['existing assignment addition', r => { r.mappings[0].assigneeMemberIds = [base.clients[1].id]; }],
  ['existing assignment removal', r => { r.mappings[1].assigneeMemberIds = []; }],
  ['existing content conflict', r => { r.mappings[0].title = 'changed'; }]
];
for (const [name, change] of ownershipRejections) test('ownership refuses ' + name + ' atomically', async () => {
  const request = structuredClone(fixture.ownership), repository = fakeRepository(await seeded()); change(request);
  const before = structuredClone(repository.state);
  await assert.rejects(applyPlan(repository, snapshot => ownershipPlan(request, snapshot))); assert.deepEqual(repository.state, before); assert.equal(repository.operations.length, 0);
});

test('ownership rejects duplicate/cross-project stored facts without first fallback', async () => {
  for (const change of [s => { s.enterprises.push(structuredClone(s.enterprises[0])); },
    s => { s.enterprises[0].projectId = 'other'; }, s => { s.records[0].projectId = 'other'; },
    s => { s.records.push({ ...s.records[0], id: 'other' }); }, s => { s.assignments.push(structuredClone(s.assignments[0])); },
    s => { s.assignments[0].enterpriseId = fixture.enterprises[1].id; }, s => { s.assignments[0].projectId = 'other'; },
    s => { s.workspaces[0].status = 'disabled'; }, s => { s.roles.find(x => x.id === fixture.roles[2].id).code = 'unknown'; },
    s => { s.roles.find(x => x.id === fixture.roles[2].id).workspaceId = fixture.workspaces[1].id; }]) {
    const state = await seeded(); change(state); assert.throws(() => planOwnership(fixture.ownership, state));
  }
});

test('repository guards mutations and parameterizes values with a finite fake SQL client', async () => {
  const calls = [];
  const client = { async query(sql, values) { calls.push({ sql, values }); return { rowCount: 1, rows: [] }; } };
  const repository = createRepository(client, fixture);
  await assert.rejects(repository.insert('records', fixture.ownership.mappings[0]), /transaction locked/);
  await repository.transaction(async tx => {
    const row = { ...fixture.ownership.mappings[0] }; delete row.assigneeMemberIds;
    row.title = "synthetic'); DROP TABLE member_user;--";
    await tx.insert('records', row);
    await assert.rejects(tx.insert('records;DROP TABLE anything', row), /Unknown insert table/);
    await tx.transition({ id: 'member-1', fromRoleId: 'legacy-1', toRoleId: 'new-role' });
  });
  assert.match(calls[0].sql, /^BEGIN/); assert.match(calls[1].sql, /advisory_xact_lock/); assert.match(calls[2].sql, /LOCK TABLE/);
  const insert = calls.find(x => x.sql.startsWith('INSERT'));
  assert.ok(!insert.sql.includes('DROP')); assert.ok(insert.values.some(x => String(x).includes('DROP'))); assert.ok(insert.sql.includes('$1'));
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('repository rolls SQL transaction back on refusal', async () => {
  const calls = [], repository = createRepository({ async query(sql) { calls.push(sql); return { rowCount: 1, rows: [] }; } }, fixture);
  await assert.rejects(repository.transaction(async () => { throw new Error('refused'); }), /refused/);
  assert.equal(calls.at(-1), 'ROLLBACK'); assert.ok(!calls.includes('COMMIT'));
});

test('module import has no database/config entry or secret output', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', 'await import("./scripts/ai-itrade/enterprise-fixtures/main.mjs")'], { cwd: new URL('../../../', import.meta.url), encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr); assert.equal(result.stdout, ''); assert.equal(result.stderr, '');
});
