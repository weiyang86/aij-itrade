import assert from 'node:assert/strict';

/** @typedef {{id:string,projectId:string,workspaceId:string,code:string,name:string,status:string,synthetic:boolean}} Enterprise */
/** @typedef {{id:string,username:string,email:string,nickname:string,status:string,deletedAt?:unknown}} Member */
/** @typedef {{id:string,workspaceId:string,memberId:string,roleId:string,status:string,deletedAt?:unknown,disabledAt?:unknown,removedAt?:unknown}} Membership */
/** @typedef {{id:string,projectId:string,enterpriseId:string,sourceKey:string,kind:string,title:string,sourceRef:string,ownerMemberId:string,synthetic:boolean,status:string}} RecordRow */
/** @typedef {{projectId:string,enterpriseId:string,recordId:string,memberId:string}} Assignment */
/** @typedef {{projectId:string,memberId:string,homeEnterpriseId:string}} Home */
/** @typedef {{id:string,workspaceId:string,code:string,name:string,isSystem:boolean,status:string,deletedAt?:unknown}} Role */
/** @typedef {{project:{id:string,code:string,environment:string,status:string,deletedAt?:unknown},workspaces:Array<{id:string,code:string,status:string,deletedAt?:unknown}>,members:Member[],roles:Role[],memberships:Membership[],permissions:Array<{id:string,code:string,status:string,deletedAt?:unknown}>,enterprises:Enterprise[],homes:Home[],records:RecordRow[],assignments:Assignment[]}} Snapshot */
/** @typedef {RecordRow & {assigneeMemberIds:string[]}} Mapping */
/** @typedef {{projectId:string,mappings:Mapping[]}} OwnershipRequest */
/** @typedef {{projectId:string,workspaces:Array<{id:string,code:string}>,members:Member[],roles:Role[],memberships:Membership[],enterprises:Enterprise[],homes:Home[],outsiderMemberId:string,legacyRoles:Array<{id:string,workspaceId:string,code:string,memberId:string}>,ownership:OwnershipRequest}} Fixture */
/** @typedef {{table:string,row:object}} Insert */
/** @typedef {{inserts:Insert[],transitions:Array<{id:string,fromRoleId:string,toRoleId:string}>,unchanged:number}} SeedPlan */

/** @param {unknown} value @param {string} label @returns {asserts value is string} */
function nonempty(value, label) { assert.ok(typeof value === 'string' && value.length > 0 && value.trim() === value, label); }
/** @template T @param {T[]} rows @param {(row:T)=>string} key @param {string} label */
function unique(rows, key, label) {
  const map = new Map();
  for (const row of rows) { const k = key(row); nonempty(k, label); assert.ok(!map.has(k), 'Duplicate ' + label); map.set(k, row); }
  return map;
}
/** @param {object} actual @param {object} expected @param {string[]} keys */
function matches(actual, expected, keys) {
  for (const key of keys) assert.deepEqual(Reflect.get(actual, key), Reflect.get(expected, key), 'Conflicting ' + key);
}
/** @param {{status:string,deletedAt?:unknown,disabledAt?:unknown,removedAt?:unknown}} row */
function active(row) { assert.ok(row.status === 'active' && !row.deletedAt && !row.disabledAt && !row.removedAt, 'Inactive synthetic identity or mapping'); }
/** @param {string[]} items */
function normalized(items) { unique(items, x => x, 'assignee'); return [...items].sort(); }

/** No I/O: explicit mappings only, never infer enterprise/owner from array order.
 * @param {OwnershipRequest} request @param {Snapshot} snapshot
 */
export function planOwnership(request, snapshot) {
  assert.ok(request && typeof request === 'object', 'Missing explicit request');
  assert.ok(Object.keys(request).every(x => ['projectId', 'mappings'].includes(x)), 'Unknown request field');
  nonempty(request.projectId, 'Missing project');
  assert.equal(snapshot.project.id, request.projectId, 'Wrong project'); active(snapshot.project);
  assert.ok(Array.isArray(request.mappings), 'Missing explicit mappings');
  const enterprises = unique(snapshot.enterprises, x => x.id, 'enterprise id');
  unique(snapshot.enterprises, x => x.projectId + ':' + x.code, 'enterprise code');
  unique(snapshot.enterprises, x => x.projectId + ':' + x.workspaceId, 'enterprise Workspace');
  const members = unique(snapshot.members, x => x.id, 'member');
  const workspaces = unique(snapshot.workspaces, x => x.id, 'Workspace');
  const roles = unique(snapshot.roles, x => x.id, 'role');
  const memberships = unique(snapshot.memberships, x => x.workspaceId + ':' + x.memberId, 'membership');
  const existing = unique(snapshot.records, x => x.projectId + ':' + x.sourceKey, 'source_key');
  const ids = unique(snapshot.records, x => x.id, 'record id');
  unique(snapshot.assignments, x => x.recordId + ':' + x.memberId, 'record assignment');
  unique(request.mappings, x => x.sourceKey, 'requested source_key');
  unique(request.mappings, x => x.id, 'requested record id');
  /** @type {RecordRow[]} */ const records = [];
  /** @type {Assignment[]} */ const assignments = [];
  let unchanged = 0;
  for (const mapping of request.mappings) {
    assert.ok(Object.keys(mapping).every(x => ['id', 'projectId', 'enterpriseId', 'sourceKey', 'kind', 'title', 'sourceRef', 'ownerMemberId', 'synthetic', 'status', 'assigneeMemberIds'].includes(x)), 'Unknown mapping field');
    for (const key of ['id', 'enterpriseId', 'sourceKey', 'sourceRef', 'ownerMemberId', 'kind', 'title']) nonempty(Reflect.get(mapping, key), 'Missing mapping ' + key);
    assert.equal(mapping.projectId, request.projectId, 'Cross-project mapping');
    assert.equal(mapping.synthetic, true, 'Only synthetic records allowed'); assert.equal(mapping.status, 'active');
    assert.ok(mapping.sourceKey.startsWith('b3-c1:v1:'), 'Unknown synthetic source_key');
    assert.equal(mapping.sourceRef, 'urn:ai-itrade:synthetic:b3-c1:v1:' + mapping.sourceKey.slice('b3-c1:v1:'.length), 'Unverifiable synthetic source_ref');
    const enterprise = enterprises.get(mapping.enterpriseId); assert.ok(enterprise, 'Unknown enterprise');
    assert.equal(enterprise.projectId, request.projectId, 'Cross-project enterprise'); active(enterprise);
    assert.equal(enterprise.synthetic, true, 'Non-synthetic enterprise');
    const sourcePrefix = 'b3-c1:v1:' + enterprise.code + ':';
    assert.ok(mapping.sourceKey.startsWith(sourcePrefix) && mapping.sourceKey.length > sourcePrefix.length, 'Source enterprise mapping mismatch');
    const workspace = workspaces.get(enterprise.workspaceId); assert.ok(workspace, 'Unknown enterprise Workspace'); active(workspace);
    assert.ok(Array.isArray(mapping.assigneeMemberIds), 'Missing explicit assignees');
    const assignees = normalized(mapping.assigneeMemberIds);
    for (const memberId of [mapping.ownerMemberId, ...assignees]) {
      const member = members.get(memberId); assert.ok(member, 'Unknown member'); active(member);
      const membership = memberships.get(enterprise.workspaceId + ':' + memberId);
      assert.ok(membership, 'Missing enterprise membership'); active(membership);
      const role = roles.get(membership.roleId); assert.ok(role, 'Unknown membership role'); active(role);
      assert.equal(role.workspaceId, enterprise.workspaceId, 'Cross-Workspace role');
      assert.ok(['ai-itrade-admin', 'ai-itrade-operator', 'ai-itrade-user'].includes(role.code), 'Unknown product role code');
    }
    const byKey = existing.get(request.projectId + ':' + mapping.sourceKey), byId = ids.get(mapping.id);
    if (byKey || byId) {
      assert.ok(byKey && byId && byKey === byId, 'Conflicting record id/source_key');
      matches(byKey, mapping, ['id', 'projectId', 'enterpriseId', 'sourceKey', 'kind', 'title', 'sourceRef', 'ownerMemberId', 'synthetic', 'status']);
      const current = snapshot.assignments.filter(x => x.recordId === mapping.id);
      for (const assignment of current) matches(assignment, mapping, ['projectId', 'enterpriseId']);
      assert.deepEqual(normalized(current.map(x => x.memberId)), assignees, 'Existing reassignment refused');
      unchanged++;
    } else {
      assert.ok(!snapshot.assignments.some(x => x.recordId === mapping.id), 'Orphan assignment conflict');
      const row = { ...mapping }; Reflect.deleteProperty(row, 'assigneeMemberIds');
      records.push(row);
      assignments.push(...assignees.map(memberId => ({ projectId: request.projectId, enterpriseId: mapping.enterpriseId, recordId: mapping.id, memberId })));
    }
  }
  return { records, assignments, unchanged };
}

/** Pure first-seed and repeat plan. Existing grants are deliberately never repaired.
 * @param {Fixture} fixture @param {Snapshot} snapshot @returns {SeedPlan}
 */
export function planSeed(fixture, snapshot) {
  assert.equal(snapshot.project.id, fixture.projectId, 'Wrong project');
  matches(snapshot.project, { code: 'ai-itrade-test', environment: 'test' }, ['code', 'environment']); active(snapshot.project);
  /** @type {SeedPlan} */ const plan = { inserts: [], transitions: [], unchanged: 0 };
  /** @type {Snapshot} */ const projected = structuredClone(snapshot);
  const workspaceMap = unique(snapshot.workspaces, x => x.id, 'Workspace');
  unique(snapshot.workspaces, x => x.code, 'Workspace code');
  for (const wanted of fixture.workspaces) { const row = workspaceMap.get(wanted.id); assert.ok(row, 'Missing base Workspace'); matches(row, wanted, ['id', 'code']); active(row); }
  const permissions = unique(snapshot.permissions, x => x.code, 'permission');
  const read = permissions.get('workspace.context.read'); assert.ok(read, 'Missing registered read permission'); active(read);
  /** @param {string} table @param {object} row */
  const insert = (table, row) => plan.inserts.push({ table, row });
  const members = unique(projected.members, x => x.id, 'member');
  const emails = unique(projected.members, x => x.email, 'email');
  const usernames = unique(projected.members, x => x.username, 'username');
  for (const wanted of fixture.members) {
    const row = members.get(wanted.id), email = emails.get(wanted.email), username = usernames.get(wanted.username);
    if (row || email || username) {
      assert.ok(row && row === email && row === username, 'Unknown existing account identity');
      matches(row, wanted, ['id', 'email', 'username']); active(row); plan.unchanged++;
    } else {
      // Only the three additional B accounts can be created here.
      assert.ok(!fixture.homes.some(x => x.memberId === wanted.id && x.homeEnterpriseId === fixture.enterprises[0].id), 'Missing base member');
      insert('members', wanted); projected.members.push(wanted); members.set(wanted.id, wanted); emails.set(wanted.email, wanted); usernames.set(wanted.username, wanted);
    }
  }
  const roleIds = unique(projected.roles, x => x.id, 'role id');
  const roles = unique(projected.roles, x => x.workspaceId + ':' + x.code, 'role code');
  for (const wanted of fixture.roles) {
    const row = roleIds.get(wanted.id), byCode = roles.get(wanted.workspaceId + ':' + wanted.code);
    if (row || byCode) { assert.ok(row && row === byCode, 'Unknown existing role identity'); matches(row, wanted, ['id', 'workspaceId', 'code', 'isSystem']); active(row); plan.unchanged++; }
    else {
      assert.ok(!fixture.memberships.filter(x => x.roleId === wanted.id).some(x => snapshot.homes.some(h => h.projectId === fixture.projectId && h.memberId === x.memberId)), 'Missing established role; refusing revoked access repair');
      insert('roles', wanted); projected.roles.push(wanted); roleIds.set(wanted.id, wanted); roles.set(wanted.workspaceId + ':' + wanted.code, wanted);
      insert('grants', { roleId: wanted.id, permissionId: read.id });
    }
  }
  const memberships = unique(projected.memberships, x => x.workspaceId + ':' + x.memberId, 'membership');
  for (const wanted of fixture.memberships) {
    const row = memberships.get(wanted.workspaceId + ':' + wanted.memberId);
    if (!row) {
      assert.ok(!snapshot.homes.some(x => x.projectId === fixture.projectId && x.memberId === wanted.memberId), 'Missing established membership; refusing revoked access repair');
      insert('memberships', wanted); projected.memberships.push(wanted); memberships.set(wanted.workspaceId + ':' + wanted.memberId, wanted); continue;
    }
    active(row);
    if (row.roleId !== wanted.roleId) {
      const legacy = fixture.legacyRoles.filter(x => x.workspaceId === row.workspaceId && x.memberId === row.memberId && x.id === row.roleId);
      assert.equal(legacy.length, 1, 'Unknown existing membership role');
      const role = roleIds.get(row.roleId); assert.ok(role, 'Missing legacy role');
      matches(role, legacy[0], ['id', 'workspaceId', 'code']); assert.equal(role.isSystem, true); active(role);
      // A legacy identity may be migrated once, never after a home has been established.
      assert.ok(!snapshot.homes.some(x => x.projectId === fixture.projectId && x.memberId === row.memberId), 'Existing role reassignment refused');
      plan.transitions.push({ id: row.id, fromRoleId: row.roleId, toRoleId: wanted.roleId }); row.roleId = wanted.roleId;
    } else plan.unchanged++;
  }
  const enterpriseIds = unique(projected.enterprises, x => x.id, 'enterprise id');
  const enterpriseCodes = unique(projected.enterprises, x => x.projectId + ':' + x.code, 'enterprise code');
  const enterpriseSpaces = unique(projected.enterprises, x => x.projectId + ':' + x.workspaceId, 'enterprise Workspace');
  for (const wanted of fixture.enterprises) {
    const row = enterpriseIds.get(wanted.id), byCode = enterpriseCodes.get(wanted.projectId + ':' + wanted.code), bySpace = enterpriseSpaces.get(wanted.projectId + ':' + wanted.workspaceId);
    if (row || byCode || bySpace) { assert.ok(row && row === byCode && row === bySpace, 'Conflicting enterprise mapping'); matches(row, wanted, Object.keys(wanted)); active(row); plan.unchanged++; }
    else { insert('enterprises', wanted); projected.enterprises.push(wanted); }
  }
  const homes = unique(projected.homes, x => x.projectId + ':' + x.memberId, 'member home');
  assert.ok(!homes.has(fixture.projectId + ':' + fixture.outsiderMemberId), 'Outsider must have no product home');
  for (const wanted of fixture.homes) {
    const row = homes.get(wanted.projectId + ':' + wanted.memberId);
    if (row) { matches(row, wanted, ['projectId', 'memberId', 'homeEnterpriseId']); plan.unchanged++; }
    else {
      assert.ok(!snapshot.enterprises.some(x => x.id === wanted.homeEnterpriseId), 'Missing established home; refusing revoked access repair');
      insert('homes', wanted); projected.homes.push(wanted);
    }
  }
  const ownership = planOwnership(fixture.ownership, projected);
  for (const row of ownership.records) insert('records', row);
  for (const row of ownership.assignments) insert('assignments', row);
  plan.unchanged += ownership.unchanged;
  return plan;
}

/** @typedef {{inserted:number,transitioned:number,unchanged:number}} ApplyResult */
/** A caller's stale/modified plan is never trusted: rebuild it under the repository lock.
 * @param {{transaction:(operation:(repository:{snapshot:()=>Promise<Snapshot>,insert:(table:string,row:object)=>Promise<void>,transition:(row:SeedPlan['transitions'][number])=>Promise<void>})=>Promise<ApplyResult>)=>Promise<ApplyResult>}} repository
 * @param {(snapshot:Snapshot)=>SeedPlan} build
 */
export async function applyPlan(repository, build) {
  return repository.transaction(async tx => {
    const plan = build(await tx.snapshot());
    for (const item of plan.inserts) await tx.insert(item.table, item.row);
    for (const transition of plan.transitions) await tx.transition(transition);
    return { inserted: plan.inserts.length, transitioned: plan.transitions.length, unchanged: plan.unchanged };
  });
}
