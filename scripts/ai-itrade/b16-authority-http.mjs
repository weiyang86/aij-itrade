// Root-only extra authority cases; preserve the two usable maintainers.
// One fresh synthetic requester is permanently revoked through the ORIGINAL owner.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory, loadTestState, privateJson } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const file = resolve(directory, 'B16-actors.json'), actors = JSON.parse(readFileSync(file, 'utf8')), { owner } = loadTestState();
assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root);
const require = createRequire(resolve(root, 'apps/api/package.json')); process.env.TS_NODE_PROJECT = resolve(root, 'apps/api/tsconfig.json'); require('ts-node/register');
const { PrismaClient } = require('@prisma/client'), bcrypt = require('bcryptjs');
const { AdminWorkspaceGrantsService } = require(resolve(root, 'apps/api/src/client-workspaces/admin-workspace-grants.service.ts'));
let fresh = false;
if (!actors.admins.driftRequester) {
  actors.admins.driftRequester = { id: stableId(owner.instanceId, 'b16-grant-drift-requester'), roleId: stableId(owner.instanceId, 'b16-grant-drift-role'),
    username: 'itrade-b16-driftrequester', realName: 'B16 纯合成授权撤销申请人', password: 'It16!' + randomBytes(24).toString('base64url') };
  privateJson(file, actors); fresh = true;
}
const actor = actors.admins.driftRequester, a = actors.enterprises.a;
await withTestDatabase(async (_db, _identity, values) => {
  const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
  try { await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
    if (!await tx.sysUser.findUnique({ where: { id: actor.id } })) {
      assert.ok(fresh, 'Do not recreate a removed fixture');
      await tx.sysRole.create({ data: { id: actor.roleId, roleCode: actor.username, roleName: actor.realName } });
      await tx.sysUser.create({ data: { id: actor.id, username: actor.username, realName: actor.realName, passwordHash: await bcrypt.hash(actor.password, 12),
        userRoles: { create: { roleId: actor.roleId } } } });
      for (const code of ['admin.workspace.read', 'admin.workspace.manage', 'admin.workspace.grant.manage', 'plugin.ai-itrade.admin-access.view', 'plugin.ai-itrade.admin-access.request']) {
        const p = await tx.sysPermission.findUniqueOrThrow({ where: { permissionCode: code } }); assert.equal(p.status, 'active');
        await tx.sysRolePermission.create({ data: { roleId: actor.roleId, permissionId: p.id } });
      }
    }
    const original = new AdminWorkspaceGrantsService(undefined, { get: () => 'test' }, undefined);
    await original.initializeB16SyntheticMaintainer(tx, { namespace: actors.namespace, projectId: actors.projectId, workspaceId: a.workspaceId,
      sysUserId: actor.id, correlationId: 'b16-drift-initialize-' + randomUUID() });
  }, { timeout: 20000 }); } finally { await prisma.$disconnect(); }
});
const h = await createB16RootHttp(), checks = [], cleanup = [], access = '/admin/plugins/ai-itrade/admin-access-review'; let n = 0, stage = 'ready';
async function send(label, actor, path, expected, method = 'GET', body) {
  const r = await h.http({ name: label + '_' + (++n), actor, path, method, ...(body === undefined ? {} : { body }) });
  assert.equal(r.status, expected, label + ': HTTP ' + r.status); return r;
}
let stopped = false;
try {
  await send('ready', 'anonymous', '/ready', 200);
  stage = 'original-applicant-grant-revoked';
  const r = (await send('drift_request', 'admins.driftRequester', access + '/requests', 201, 'POST', {
    enterpriseId: a.id, targetSysUserId: h.fixture.admins.faultTarget.id, reason: '真实原授权撤销后不可批准或退回。', idempotencyKey: 'b16_drift_' + randomUUID(),
  })).envelope.data;
  const grants = (await send('original_grant_read', 'admins.requester', '/admin/workspaces/' + a.workspaceId + '/admin-grants?page=1&pageSize=100', 200)).envelope.data;
  const grant = grants.items.find(row => row.user.id === actor.id)?.grant; assert.equal(grant?.mode, 'manage'); assert.equal(grant?.status, 'active');
  await send('original_revoke_applicant', 'admins.requester', '/admin/workspaces/' + a.workspaceId + '/admin-grants/' + actor.id, 200, 'PATCH', { mode: null, expectedVersion: grant.version });
  for (const decision of ['approve', 'return']) await send('revoked_applicant_' + decision, 'admins.reviewer', access + '/requests/' + r.id + '/decision?enterpriseId=' + a.id, 404, 'POST', {
    expectedRevision: 1, decision, reason: '原申请人已撤销企业维护范围。', idempotencyKey: 'b16_' + randomUUID(),
  });
  cleanup.push({ name: 'fresh-drift-requester', status: 'PERMANENTLY_REVOKED_ORIGINAL_OWNER_NO_RESTORE' });
  checks.push({ id: stage, status: 'PASS', realOwner: true });

  stage = 'original-account-status-and-old-session';
  // The D target is a newly created B16 active synthetic identity whose read grant
  // is already revoked. No original stopped/historical account is activated.
  const targetId = h.fixture.admins.target.id;
  const before = (await send('original_target_status', 'admins.baseSupervisor', '/admin/users/' + targetId, 200)).envelope.data; assert.equal(before.status, 'active');
  await send('target_old_session_live', 'admins.target', '/auth/me', 200);
  await send('original_account_stop', 'admins.baseSupervisor', '/admin/users/' + targetId + '/status', 200, 'PATCH', { enabled: false }); stopped = true;
  await send('stopped_old_session', 'admins.target', '/auth/me', 401);
  await send('stopped_target_review_api', 'admins.target', access + '/enterprises', 401);
  await send('restore_own_synthetic_test_status', 'admins.baseSupervisor', '/admin/users/' + targetId + '/status', 200, 'PATCH', { enabled: true }); stopped = false;
  await send('enabled_does_not_revive_old_session', 'admins.target', '/auth/me', 401);
  cleanup.push({ name: 'new-b16-target-status', status: 'ORIGINAL_OWNER_REENABLED_OWN_TEST_CHANGE_OLD_SESSIONS_STAY_REVOKED' });
  checks.push({ id: stage, status: 'PASS', realOwner: true });
  const result = { status: 'PASS', checks, cleanup, requests: h.calls, newModelRequests: 0 };
  h.persist('B16-authority-http.json', result); writeFileSync(resolve(root, '.artifacts/itrade-test/B16-authority-http.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.calls.length, originalMaintainersPreserved: true }));
} catch (error) {
  h.persist('B16-authority-http-failure.json', { status: 'FAIL', stage, checks, cleanup, requests: h.calls });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code || error.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  if (stopped) await send('cleanup_own_test_status', 'admins.baseSupervisor', '/admin/users/' + h.fixture.admins.target.id + '/status', 200, 'PATCH', { enabled: true });
}
