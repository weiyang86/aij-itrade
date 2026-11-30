// Coordinator-only preparation: exact isolated project, fresh synthetic identities,
// original grant writer. Never resets a password, permission, status or revoked grant.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory, privateJson, loadTestState } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { stableId, buildFixture } from './enterprise-fixtures/fixtures.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const require = createRequire(resolve(root, 'apps/api/package.json'));
process.env.TS_NODE_PROJECT = resolve(root, 'apps/api/tsconfig.json'); require('ts-node/register');
const { PrismaClient } = require('@prisma/client'), bcrypt = require('bcryptjs');
const { AdminWorkspaceGrantsService } = require(resolve(root, 'apps/api/src/client-workspaces/admin-workspace-grants.service.ts'));
const file = resolve(directory, 'B16-actors.json');
const { owner } = loadTestState(), base = readSyntheticCredentials();
const f = buildFixture(base, JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8')));
const kinds = ['requester', 'reviewer', 'target', 'returnTarget', 'staleTarget', 'faultTarget', 'nativeTarget', 'outsider'];
const existing = existsSync(file), saved = existing ? JSON.parse(readFileSync(file, 'utf8')) : {
  instanceId: owner.instanceId, repository: root, projectId: base.projectId, namespace: 'ai-itrade:test',
  enterprises: { a: f.enterprises[0], b: f.enterprises[1] },
  admins: Object.fromEntries(kinds.map(kind => [kind, { id: stableId(owner.instanceId, 'b16-admin-' + kind),
    roleId: stableId(owner.instanceId, 'b16-role-' + kind), username: 'itrade-b16-' + kind.toLowerCase(),
    realName: 'B16 纯合成 ' + kind, password: 'It16!' + randomBytes(24).toString('base64url') }])),
};
assert.equal(saved.instanceId, owner.instanceId); assert.equal(saved.repository, root); assert.equal(saved.projectId, base.projectId);
assert.equal(saved.namespace, 'ai-itrade:test');
const newCodes = ['view', 'request', 'review'].map(action => 'plugin.ai-itrade.admin-access.' + action);
const common = ['admin.workspace.read', 'plugin.ai-itrade.enterprise-ledger.view'];
const maintainer = [...common, 'admin.workspace.manage', 'admin.workspace.grant.manage', ...newCodes];
// Persist once before a transaction, so an interrupted seed can be retried WITHOUT
// losing the generated credentials. Existing files and database identities must agree.
if (!existing) privateJson(file, saved, true);
const result = await withTestDatabase(async (_db, identity, values) => {
  const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
  const changes = [];
  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
      assert.ok(await tx.projectProfile.findFirst({ where: { id: base.projectId, code: 'ai-itrade-test', environment: 'test', status: 'active', deletedAt: null } }));
      for (const code of ['admin.workspace.read', 'admin.workspace.manage', 'admin.workspace.grant.manage', ...newCodes]) {
        let p = await tx.sysPermission.findUnique({ where: { permissionCode: code } });
        if (!p) {
          p = await tx.sysPermission.create({ data: { id: stableId(owner.instanceId, 'b16-permission-' + code), permissionCode: code,
            permissionName: 'B16 ' + code, resourceType: 'api', module: code.startsWith('plugin.') ? 'admin-access-review' : 'client-workspaces',
            action: code.split('.').at(-1) } }); changes.push('new-permission:' + code);
        }
        assert.equal(p.status, 'active', 'Never restore a stopped permission');
      }
      for (const kind of kinds) {
        const a = saved.admins[kind], codes = kind === 'requester' || kind === 'reviewer' ? maintainer : kind === 'outsider' ? [] : common;
        let role = await tx.sysRole.findUnique({ where: { roleCode: a.username } });
        const roleExisted = !!role;
        if (!role) { role = await tx.sysRole.create({ data: { id: a.roleId, roleCode: a.username, roleName: a.realName } }); changes.push('new-role:' + kind); }
        assert.equal(role.id, a.roleId); assert.equal(role.status, 'active'); assert.equal(role.deletedAt, null);
        const assignments = await tx.sysUserRole.findMany({ where: { roleId: a.roleId } });
        assert.ok(assignments.every(g => g.userId === a.id), 'Only this exact synthetic identity may own the role');
        let user = await tx.sysUser.findUnique({ where: { username: a.username } });
        if (!user) {
          user = await tx.sysUser.create({ data: { id: a.id, username: a.username, realName: a.realName,
            passwordHash: await bcrypt.hash(a.password, 12), isSuperAdmin: false } }); changes.push('new-user:' + kind);
        }
        assert.equal(user.id, a.id); assert.equal(user.status, 'active'); assert.equal(user.deletedAt, null); assert.equal(user.isSuperAdmin, false);
        assert.ok(await bcrypt.compare(a.password, user.passwordHash), 'Never reset an existing password');
        const links = await tx.sysUserRole.findMany({ where: { userId: a.id } });
        if (!links.length && !roleExisted) await tx.sysUserRole.create({ data: { userId: a.id, roleId: a.roleId } });
        else assert.deepEqual(links.map(g => g.roleId), [a.roleId], 'Do not restore or replace existing role links');
        const granted = await tx.sysRolePermission.findMany({ where: { roleId: a.roleId }, include: { permission: true } });
        if (roleExisted) assert.deepEqual(granted.map(g => g.permission.permissionCode).sort(), [...codes].sort(), 'Never restore revoked role permissions');
        else for (const code of codes) {
          const p = await tx.sysPermission.findUniqueOrThrow({ where: { permissionCode: code } });
          assert.equal(p.status, 'active'); await tx.sysRolePermission.create({ data: { roleId: a.roleId, permissionId: p.id } });
        }
      }
      const original = new AdminWorkspaceGrantsService(undefined, { get: key => key === 'environment' ? 'test' : undefined }, undefined);
      for (const kind of ['requester', 'reviewer']) {
        const result = await original.initializeB16SyntheticMaintainer(tx, { projectId: base.projectId, namespace: saved.namespace,
          workspaceId: f.enterprises[0].workspaceId, sysUserId: saved.admins[kind].id, correlationId: 'b16-initialize-' + randomUUID() });
        if (result.created) changes.push('original-owner-new-maintainer:' + kind);
      }
      if (changes.length) await tx.auditLog.create({ data: { module: 'ai-itrade-admin', action: 'test.b16.fixtures.register', status: 'success',
        resourceType: 'synthetic-b16-fixtures', method: 'POST', path: 'local/ai-itrade/test/b16-fixtures',
        requestSummary: { correlationId: 'b16-fixtures-' + randomUUID(), projectId: base.projectId, changes } } });
    }, { timeout: 30000 });
    return { status: 'PASS', identity, changes, fixturePath: file, credentialsReported: false, historyRestored: false,
      freshMaintainers: ['requester', 'reviewer'].map(kind => ({ id: saved.admins[kind].id, mode: 'manage', workspaceId: f.enterprises[0].workspaceId })),
      otherAdminGrantsModified: 0 };
  } finally { await prisma.$disconnect(); }
});
console.log(JSON.stringify(result));
