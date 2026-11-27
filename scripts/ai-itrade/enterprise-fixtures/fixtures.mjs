import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const provenance = Object.freeze({ wave: 'B3-C1', version: 1, source: 'pure-synthetic-authored-20261127',
  note: '本波手写纯合成企业/归属样例，不来自客户资料、Foundation审计或模型账本。' });
/** @param {string} instanceId @param {string} label */
export function stableId(instanceId, label) {
  const hex = createHash('sha256').update('ai-itrade:enterprise-fixtures:v1:' + instanceId + ':' + label).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Public synthetic identities only; password generation belongs to the protected seed.
 * @param {string} instanceId
 */
export function additionalAccountIdentities(instanceId) {
  return ['admin', 'operator', 'user'].map(kind => ({ kind, id: stableId(instanceId, 'account-b-' + kind),
    username: 'itrade-enterprise-b-' + kind, email: 'itrade-enterprise-b-' + kind + '@example.test', nickname: '纯合成企业B ' + kind }));
}

/** @param {{instanceId:string,projectId:string,workspaceIds:string[],clients:Array<{id:string,roleId:string,username:string,email:string,nickname:string}>}} base
 * @param {{clients:Array<{id:string,username:string,email:string,nickname:string}>}} extra
 * @returns {import('./plan.mjs').Fixture}
 */
export function buildFixture(base, extra) {
  assert.equal(base.clients.length, 4, 'Expected unchanged four base accounts'); assert.equal(base.workspaceIds.length, 2);
  assert.equal(extra.clients.length, 3, 'Expected independent three B accounts');
  /** @param {string} label */
  const id = label => stableId(base.instanceId, label);
  const roles = ['admin', 'operator', 'user'];
  const members = [...base.clients.slice(0, 3), ...extra.clients].map(({ id, username, email, nickname }) => ({ id, username, email, nickname, status: 'active' }));
  assert.equal(new Set([...base.clients, ...extra.clients].map(x => x.id)).size, 7, 'Account ids must be distinct');
  assert.equal(new Set(base.workspaceIds).size, 2, 'Workspace ids must be distinct');
  const enterprises = base.workspaceIds.map((workspaceId, index) => ({ id: id('enterprise-' + index), projectId: base.projectId, workspaceId,
    code: 'ai-itrade-synthetic-' + ['a', 'b'][index], name: ['青川国际贸易（纯合成企业A）', '海外分部（纯合成企业B）'][index], status: 'active', synthetic: true }));
  const workspaceRoles = enterprises.flatMap(e => roles.map(role => ({ id: id('role-' + e.workspaceId + '-' + role), workspaceId: e.workspaceId,
    code: 'ai-itrade-' + role, name: 'AI-iTrade ' + role, isSystem: true, status: 'active' })));
  const memberships = enterprises.flatMap((e, index) => members.slice(index * 3, index * 3 + 3).map((m, role) => ({ id: id('membership-' + e.workspaceId + '-' + m.id), workspaceId: e.workspaceId,
    memberId: m.id, roleId: workspaceRoles[index * 3 + role].id, status: 'active' })));
  memberships.push({ id: id('membership-admin-a-cross-b'), workspaceId: enterprises[1].workspaceId, memberId: members[0].id, roleId: workspaceRoles[3].id, status: 'active' });
  const homes = members.map((member, i) => ({ projectId: base.projectId, memberId: member.id, homeEnterpriseId: enterprises[i < 3 ? 0 : 1].id }));
  const mappings = enterprises.flatMap((enterprise, index) => ['user-own', 'operator-assigned-user', 'operator-private'].map((sample, i) => ({
    id: id('record-' + enterprise.code + '-' + sample), projectId: base.projectId, enterpriseId: enterprise.id,
    sourceKey: 'b3-c1:v1:' + enterprise.code + ':' + sample,
    kind: ['trade-compliance', 'overseas-market', 'trade-operations'][i],
    title: ['用户本人贸易合规样例', '运营持有并明确分派用户的海外市场样例', '仅运营私有的贸易经营样例'][i],
    sourceRef: 'urn:ai-itrade:synthetic:b3-c1:v1:' + enterprise.code + ':' + sample,
    ownerMemberId: members[index * 3 + (i === 0 ? 2 : 1)].id,
    assigneeMemberIds: i === 1 ? [members[index * 3 + 2].id] : [], synthetic: true, status: 'active'
  })));
  return { projectId: base.projectId, workspaces: base.workspaceIds.map((id, i) => ({ id, code: 'ai-itrade-test-' + (i + 1) })), members,
    roles: workspaceRoles, memberships, enterprises, homes, outsiderMemberId: base.clients[3].id,
    legacyRoles: base.clients.slice(0, 3).map((m, i) => ({ id: m.roleId, workspaceId: base.workspaceIds[0], memberId: m.id, code: 'test-role-' + i })),
    ownership: { projectId: base.projectId, mappings } };
}
