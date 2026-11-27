import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Only these fixed identifiers can reach SQL. Every data value uses a parameter.
const tables = Object.freeze({
  members: { name: 'member_user', fields: { id: 'id', username: 'username', email: 'email', nickname: 'nickname', status: 'status', passwordHash: 'password_hash' } },
  roles: { name: 'client_workspace_role', fields: { id: 'id', workspaceId: 'workspace_id', code: 'code', name: 'name', isSystem: 'is_system', status: 'status' } },
  grants: { name: 'client_workspace_role_permission', fields: { id: 'id', roleId: 'role_id', permissionId: 'permission_id' } },
  memberships: { name: 'client_workspace_membership', fields: { id: 'id', workspaceId: 'workspace_id', memberId: 'member_id', roleId: 'role_id', status: 'status' } },
  enterprises: { name: 'ai_itrade_enterprise', fields: { id: 'id', projectId: 'project_id', workspaceId: 'workspace_id', code: 'code', name: 'name', status: 'status', synthetic: 'synthetic' } },
  homes: { name: 'ai_itrade_member_home', fields: { projectId: 'project_id', memberId: 'member_id', homeEnterpriseId: 'home_enterprise_id' } },
  records: { name: 'ai_itrade_scoped_record', fields: { id: 'id', projectId: 'project_id', enterpriseId: 'enterprise_id', sourceKey: 'source_key', kind: 'kind', title: 'title', sourceRef: 'source_ref', ownerMemberId: 'owner_member_id', synthetic: 'synthetic', status: 'status' } },
  assignments: { name: 'ai_itrade_record_assignment', fields: { projectId: 'project_id', enterpriseId: 'enterprise_id', recordId: 'record_id', memberId: 'member_id' } }
});

export function createRepository(client, fixtureOrFactory, { hashMember, ownershipRequest } = {}) {
  let inTransaction = false;
  const rows = async (sql, values) => (await client.query(sql, values)).rows;
  const api = {
    async transaction(operation) {
      assert.equal(inTransaction, false, 'Nested transaction forbidden');
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED'); inTransaction = true;
      try {
        // Compatible with the protected base seed; table locks also fence external writers.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ai-itrade-test-seed']);
        await client.query(`LOCK TABLE public.project_profile, public.client_workspace, public.member_user,
          public.client_workspace_role, public.client_workspace_permission, public.client_workspace_role_permission,
          public.client_workspace_membership, public.ai_itrade_enterprise, public.ai_itrade_member_home,
          public.ai_itrade_scoped_record, public.ai_itrade_record_assignment IN SHARE ROW EXCLUSIVE MODE`);
        const result = await operation(api); await client.query('COMMIT'); return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { inTransaction = false; }
    },
    async snapshot() {
      assert.ok(inTransaction, 'Snapshot must be transaction locked');
      const fixture = typeof fixtureOrFactory === 'function' ? await fixtureOrFactory() : fixtureOrFactory;
      const memberIds = [...fixture.members.map(x => x.id), fixture.outsiderMemberId];
      const workspaceIds = fixture.workspaces.map(x => x.id);
      const enterpriseIds = fixture.enterprises.map(x => x.id);
      const recordIds = [...fixture.ownership.mappings.map(x => x.id), ...(ownershipRequest?.mappings ?? []).map(x => x.id)];
      const projects = await rows('SELECT id,code,environment,status,deleted_at AS "deletedAt" FROM public.project_profile WHERE id=$1', [fixture.projectId]);
      assert.equal(projects.length, 1, 'Missing base project');
      const workspaces = await rows('SELECT id,code,status,deleted_at AS "deletedAt" FROM public.client_workspace WHERE id=ANY($1::text[]) OR code=ANY($2::text[])', [workspaceIds, fixture.workspaces.map(x => x.code)]);
      // Read no password hashes or authentication secrets into snapshots/plans.
      const members = await rows('SELECT id,username,email,nickname,status,deleted_at AS "deletedAt" FROM public.member_user WHERE id=ANY($1::text[]) OR email=ANY($2::text[]) OR username=ANY($3::text[])', [memberIds, fixture.members.map(x => x.email), fixture.members.map(x => x.username)]);
      const roles = await rows('SELECT id,workspace_id AS "workspaceId",code,name,is_system AS "isSystem",status,deleted_at AS "deletedAt" FROM public.client_workspace_role WHERE workspace_id=ANY($1::text[]) OR id=ANY($2::text[])', [workspaceIds, [...fixture.roles.map(x => x.id), ...fixture.legacyRoles.map(x => x.id)]]);
      const memberships = await rows('SELECT id,workspace_id AS "workspaceId",member_id AS "memberId",role_id AS "roleId",status,deleted_at AS "deletedAt",disabled_at AS "disabledAt",removed_at AS "removedAt" FROM public.client_workspace_membership WHERE workspace_id=ANY($1::text[])', [workspaceIds]);
      const permissions = await rows('SELECT id,code,status,deleted_at AS "deletedAt" FROM public.client_workspace_permission WHERE code=$1', ['workspace.context.read']);
      const enterprises = await rows('SELECT id,project_id AS "projectId",workspace_id AS "workspaceId",code,name,status,synthetic FROM public.ai_itrade_enterprise WHERE project_id=$1 OR id=ANY($2::text[])', [fixture.projectId, enterpriseIds]);
      const homes = await rows('SELECT project_id AS "projectId",member_id AS "memberId",home_enterprise_id AS "homeEnterpriseId" FROM public.ai_itrade_member_home WHERE project_id=$1', [fixture.projectId]);
      const records = await rows('SELECT id,project_id AS "projectId",enterprise_id AS "enterpriseId",source_key AS "sourceKey",kind,title,source_ref AS "sourceRef",owner_member_id AS "ownerMemberId",synthetic,status FROM public.ai_itrade_scoped_record WHERE project_id=$1 OR id=ANY($2::text[])', [fixture.projectId, recordIds]);
      const assignments = await rows('SELECT project_id AS "projectId",enterprise_id AS "enterpriseId",record_id AS "recordId",member_id AS "memberId" FROM public.ai_itrade_record_assignment WHERE project_id=$1 OR record_id=ANY($2::text[])', [fixture.projectId, recordIds]);
      return { project: projects[0], workspaces, members, roles, memberships, permissions, enterprises, homes, records, assignments };
    },
    async insert(kind, row) {
      assert.ok(inTransaction, 'Insert must be transaction locked');
      assert.ok(Object.hasOwn(tables, kind), 'Unknown insert table');
      const spec = tables[kind], data = { ...row };
      if (kind === 'members') { assert.equal(typeof hashMember, 'function', 'Missing new account hasher'); data.passwordHash = await hashMember(data.id); }
      if (kind === 'grants') data.id = randomUUID();
      for (const key of Object.keys(data)) assert.ok(Object.hasOwn(spec.fields, key), 'Unknown insert field');
      const keys = Object.keys(data), columns = keys.map(k => spec.fields[k]);
      // updated_at lacks a SQL default on the existing Prisma-owned core tables.
      const timestamps = ['members', 'roles', 'grants', 'memberships', 'enterprises', 'records'].includes(kind) ? ',updated_at' : '';
      const verified = kind === 'members' ? ',email_verified_at,password_changed_at' : '';
      const placeholders = keys.map((_, i) => '$' + (i + 1)).join(',');
      const result = await client.query(`INSERT INTO public.${spec.name} (${columns.join(',')}${timestamps}${verified}) VALUES (${placeholders}${timestamps ? ',CURRENT_TIMESTAMP' : ''}${verified ? ',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP' : ''})`, keys.map(k => data[k]));
      assert.equal(result.rowCount, 1, 'Insert was not applied');
    },
    async transition({ id, fromRoleId, toRoleId }) {
      assert.ok(inTransaction, 'Transition must be transaction locked');
      const result = await client.query('UPDATE public.client_workspace_membership SET role_id=$1,session_version=session_version+1,updated_at=CURRENT_TIMESTAMP WHERE id=$2 AND role_id=$3 AND status=$4 AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL', [toRoleId, id, fromRoleId, 'active']);
      assert.equal(result.rowCount, 1, 'Membership changed while applying');
    }
  };
  return api;
}
