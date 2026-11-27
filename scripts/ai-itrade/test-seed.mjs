import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, paths, profile, privateJson, loadTestState } from './test-config.mjs';
import { withTestDatabase, migrateTestDatabase } from './test-database.mjs';
import pluginPolicy from '../plugin-policy.cjs';
import rbacPolicy from '../rbac-policy.cjs';
import menuPolicy from '../menu-policy.cjs';
import auditPolicy from '../audit-policy.cjs';
const require = createRequire(resolve(root, 'apps/api/package.json'));
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

function credentials(owner) {
  if (!existsSync(paths.credentials)) {
    const account = (kind, index) => ({ id: randomUUID(), username: `itrade-${kind}-${index + 1}`, password: 'Q9-' + randomBytes(32).toString('hex'), roleId: randomUUID() });
    privateJson(paths.credentials, { version: 1, instanceId: owner.instanceId, repository: root, database: profile.database,
      admins: ['管理员', '运营人员', '未授权人员'].map((name, i) => ({ ...account('admin', i), realName: '合成测试' + name, superAdmin: i === 0 })),
      clients: ['管理员', '运营人员', '普通用户', '外部人员'].map((name, i) => ({ ...account('client', i), nickname: '合成测试' + name, email: `itrade-client-${i + 1}@example.test` })),
      organizationId: randomUUID(), projectId: randomUUID(), workspaceIds: [randomUUID(), randomUUID()],
      note: 'Synthetic test accounts only; seed preserves existing passwords, statuses and grants.' }, true);
  }
  const saved = JSON.parse(readFileSync(paths.credentials, 'utf8'));
  assert.equal(saved.instanceId, owner.instanceId); assert.equal(saved.repository, root); assert.equal(saved.database, profile.database);
  assert.equal(saved.admins.length, 3); assert.equal(saved.clients.length, 4);
  return saved;
}

export async function seedTestDatabase() {
  await migrateTestDatabase('status');
  return withTestDatabase(async (_connection, identity, values, owner) => {
    const saved = credentials(owner), prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
    let created = 0;
    try {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-itrade-test-seed'))`;
        async function ensure(delegate, where, data, identityKeys) {
          const existing = await delegate.findUnique({ where });
          if (existing) { for (const key of identityKeys) assert.equal(existing[key], data[key], 'Synthetic namespace collision: ' + key); return existing; }
          created++; return delegate.create({ data });
        }
        const organization = await ensure(tx.organizationProfile, { code: 'ai-itrade-test' }, { id: saved.organizationId, code: 'ai-itrade-test', name: 'AI-iTrade 合成测试组织' }, ['id', 'code']);
        await ensure(tx.projectProfile, { code: 'ai-itrade-test' }, { id: saved.projectId, code: 'ai-itrade-test', name: 'AI-iTrade 国际数字贸易智脑（测试）', organizationId: organization.id, environment: 'test' }, ['id', 'organizationId', 'environment']);
        const definitions = [pluginPolicy.PLUGIN_MANAGEMENT_DEFINITION, ...rbacPolicy.RBAC_DEFINITIONS, menuPolicy.MENU_DEFINITION, auditPolicy.AUDIT_DEFINITION];
        for (const d of definitions) await ensure(tx.sysPermission, { permissionCode: d.code }, { permissionCode: d.code, permissionName: d.name, resourceType: 'api', module: 'core', action: d.action, apiPath: d.path }, ['resourceType', 'module', 'action', 'apiPath']);
        for (const [i, account] of saved.admins.entries()) {
          const role = await ensure(tx.sysRole, { roleCode: account.username }, { id: account.roleId, roleCode: account.username, roleName: account.realName, dataScope: 'all' }, ['id', 'roleCode']);
          const existing = await tx.sysUser.findUnique({ where: { username: account.username } });
          const user = await ensure(tx.sysUser, { username: account.username }, { id: account.id, username: account.username, realName: account.realName, isSuperAdmin: account.superAdmin,
            passwordHash: existing?.passwordHash ?? await bcrypt.hash(account.password, 12) }, ['id', 'username']);
          await tx.sysUserRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
          assert.equal(i === 0, account.superAdmin);
        }
        const clients = [];
        for (const account of saved.clients) {
          const existing = await tx.memberUser.findUnique({ where: { email: account.email } });
          clients.push(await ensure(tx.memberUser, { email: account.email }, { id: account.id, username: account.username, email: account.email, nickname: account.nickname,
            passwordHash: existing?.passwordHash ?? await bcrypt.hash(account.password, 12), emailVerifiedAt: new Date(), passwordChangedAt: new Date() }, ['id', 'email', 'username']));
        }
        const permission = await ensure(tx.clientWorkspacePermission, { code: 'workspace.context.read' }, { code: 'workspace.context.read', name: 'Workspace context read' }, ['code']);
        for (let w = 0; w < 2; w++) {
          const workspace = await ensure(tx.clientWorkspace, { code: `ai-itrade-test-${w + 1}` }, { id: saved.workspaceIds[w], code: `ai-itrade-test-${w + 1}`,
            name: ['青川国际贸易（合成测试空间）', '海外分部（隔离测试空间）'][w], createdByMemberId: clients[w === 0 ? 0 : 3].id, creationIdempotencyKey: 'itrade-test-' + owner.instanceId + '-' + w }, ['id', 'createdByMemberId', 'creationIdempotencyKey']);
          for (const i of w === 0 ? [0, 1, 2] : [3]) {
            const role = await ensure(tx.clientWorkspaceRole, { workspaceId_code: { workspaceId: workspace.id, code: 'test-role-' + i } },
              { id: saved.clients[i].roleId, workspaceId: workspace.id, code: 'test-role-' + i, name: ['管理员', '运营人员', '普通用户', '外部人员'][i], isSystem: true }, ['id', 'workspaceId', 'code']);
            await tx.clientWorkspaceRolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } }, create: { roleId: role.id, permissionId: permission.id }, update: {} });
            await tx.clientWorkspaceMembership.upsert({ where: { workspaceId_memberId: { workspaceId: workspace.id, memberId: clients[i].id } },
              create: { workspaceId: workspace.id, memberId: clients[i].id, roleId: role.id }, update: {} });
          }
        }
      }, { timeout: 20000 });
      return { status: 'SYNTHETIC_SEED_VERIFIED', identity, recordsCreated: created, admins: saved.admins.map(a => ({ username: a.username })), clients: saved.clients.map(a => ({ email: a.email })),
        workspaceIds: saved.workspaceIds, credentialFile: paths.credentials, passwordsReset: false, pluginResourcesRegistered: false };
    } finally { await prisma.$disconnect(); }
  });
}

// Explicit synthetic operator authorization is separate from plugin installation, which never grants roles.
export async function grantSyntheticOperator() {
  return withTestDatabase(async (_client, identity, values, owner) => {
    const saved = credentials(owner), prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
    try {
      await prisma.$transaction(async tx => {
        const permission = await tx.sysPermission.findUnique({ where: { permissionCode: 'plugin.ai-itrade.project.view' } });
        const menu = await tx.sysMenu.findUnique({ where: { path: '/admin/plugins/ai-itrade' } });
        assert.ok(permission?.status === 'active' && menu?.pluginCode === 'ai-itrade' && !menu.deletedAt, 'Plugin must register its own resources before explicit grants');
        await tx.sysRolePermission.upsert({ where: { roleId_permissionId: { roleId: saved.admins[1].roleId, permissionId: permission.id } }, create: { roleId: saved.admins[1].roleId, permissionId: permission.id }, update: {} });
      });
      return { status: 'EXPLICIT_SYNTHETIC_OPERATOR_GRANT', identity, username: saved.admins[1].username };
    } finally { await prisma.$disconnect(); }
  });
}
export function readSyntheticCredentials() { const { owner } = loadTestState(); return credentials(owner); }
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { assert.equal(process.argv.length, 3); assert.ok(['seed', 'grant-operator'].includes(process.argv[2])); console.log(JSON.stringify(await (process.argv[2] === 'seed' ? seedTestDatabase() : grantSyntheticOperator()))); }
  catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] ?? 'seed failed' })); process.exitCode = 1; }
}
