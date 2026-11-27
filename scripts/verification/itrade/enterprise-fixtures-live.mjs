import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';
import { main, enterpriseAccountsPath } from '../../ai-itrade/enterprise-fixtures/main.mjs';
import { buildFixture } from '../../ai-itrade/enterprise-fixtures/fixtures.mjs';

const require = createRequire(resolve(root, 'apps/api/package.json')), bcrypt = require('bcryptjs');
const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
const fixture = buildFixture(base, extra), results = [], output = resolve(root, '.artifacts/itrade-test');
mkdirSync(output, { recursive: true });
async function fingerprint() {
  return withTestDatabase(async db => {
    const members = await db.query('SELECT id,password_hash,status FROM member_user WHERE id=ANY($1::text[]) ORDER BY id', [base.clients.map(x => x.id)]);
    const ownership = await db.query('SELECT id,project_id,enterprise_id,source_key,owner_member_id FROM ai_itrade_scoped_record WHERE project_id=$1 ORDER BY id', [base.projectId]);
    const assignments = await db.query('SELECT record_id,member_id FROM ai_itrade_record_assignment WHERE project_id=$1 ORDER BY record_id,member_id', [base.projectId]);
    return JSON.stringify([members.rows, ownership.rows, assignments.rows]);
  });
}
try {
  assert.equal(base.clients.length, 4); assert.equal(extra.clients.length, 3);
  await withTestDatabase(async db => {
    const { rows } = await db.query('SELECT id,password_hash,status FROM member_user WHERE id=ANY($1::text[])', [base.clients.map(x => x.id)]);
    for (const account of base.clients) {
      const saved = rows.find(x => x.id === account.id); assert.equal(saved?.status, 'active'); assert.ok(await bcrypt.compare(account.password, saved.password_hash));
    }
  });
  results.push({ id: 'four-base-identities-and-passwords-preserved', pass: true });
  const before = await fingerprint();
  const repeated = await main('seed'); assert.equal(repeated.inserted, 0); assert.equal(repeated.transitioned, 0);
  assert.equal(await fingerprint(), before); results.push({ id: 'real-seed-idempotence-and-base-hashes-unchanged', pass: true });
  const concurrent = await Promise.all([main('seed'), main('seed')]);
  for (const value of concurrent) { assert.equal(value.inserted, 0); assert.equal(value.transitioned, 0); }
  assert.equal(await fingerprint(), before); results.push({ id: 'two-connections-concurrent-seed-no-duplicates', pass: true });
  const apply = await main('apply'); assert.equal(apply.inserted, 0); results.push({ id: 'ownership-apply-idempotence', pass: true });
  const cases = [
    ['owner-reassignment-rejected', request => { request.mappings[0].ownerMemberId = base.clients[1].id; }],
    ['enterprise-reassignment-rejected', request => { request.mappings[0].enterpriseId = fixture.enterprises[1].id; }],
    ['duplicate-source-rejected', request => { request.mappings.push(structuredClone(request.mappings[0])); }],
    ['unknown-member-rejected', request => { request.mappings[0].assigneeMemberIds = ['unknown-member']; }],
    ['cross-project-request-rejected', request => { request.projectId = 'foreign-project'; }]
  ];
  for (const [id, mutate] of cases) {
    const request = structuredClone(fixture.ownership); mutate(request);
    await assert.rejects(main('apply', request)); assert.equal(await fingerprint(), before); results.push({ id, pass: true });
  }
  const roleId = fixture.roles[0].id;
  const grant = await withTestDatabase(async db => (await db.query('SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2', [roleId, 'workspace.context.read'])).rows[0]);
  assert.ok(grant); assert.equal(grant.deleted_at, null);
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=NOW() WHERE id=$1', [grant.id]));
    await main('seed');
    const row = await withTestDatabase(async db => (await db.query('SELECT deleted_at FROM client_workspace_role_permission WHERE id=$1', [grant.id])).rows[0]);
    assert.ok(row.deleted_at); results.push({ id: 'seed-does-not-restore-revoked-grant', pass: true });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [grant.deleted_at, grant.id])); }
  const membership = await withTestDatabase(async db => (await db.query('SELECT id,status,disabled_at FROM client_workspace_membership WHERE workspace_id=$1 AND member_id=$2', [base.workspaceIds[0], base.clients[0].id])).rows[0]);
  assert.ok(membership);
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_membership SET status=$1,disabled_at=NOW() WHERE id=$2', ['disabled', membership.id]));
    await assert.rejects(main('seed'));
    const row = await withTestDatabase(async db => (await db.query('SELECT status FROM client_workspace_membership WHERE id=$1', [membership.id])).rows[0]);
    assert.equal(row.status, 'disabled'); results.push({ id: 'seed-rejects-disabled-membership-without-reactivation', pass: true });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_membership SET status=$1,disabled_at=$2 WHERE id=$3', [membership.status, membership.disabled_at, membership.id])); }
  assert.equal(await fingerprint(), before);
  writeFileSync(resolve(output, 'B3-fixtures-live.json'), JSON.stringify({ status: 'PASS', checks: results.length, results, syntheticOnly: true, testedRevocationsRestored: true }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, testedRevocationsRestored: true }));
} catch (error) {
  writeFileSync(resolve(output, 'B3-fixtures-live.json'), JSON.stringify({ status: 'FAIL', results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
}
