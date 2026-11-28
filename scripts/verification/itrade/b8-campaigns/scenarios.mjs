import assert from 'node:assert/strict';
import { query } from './contract.mjs';

// Runtime-only, coordinator-reviewed opt-in. Never adds a grant or revives a pre-existing revoked row.
export async function fixtureScenarios(ctx) {
  const { sql, base, accounts, memberships, source, id, writer, operates, read, patch, create, postBody,
    request, cp, a, registerCleanup, cleanup, pass } = ctx;
  const assignment = [base.projectId, a.id, source.taskId, accounts[2].id];
  const slot = async () => (await sql(`SELECT project_id,enterprise_id,record_id,member_id,created_at FROM ai_itrade_record_assignment
    WHERE record_id=$1 AND member_id=$2`, [source.taskId, accounts[2].id])).rows;
  assert.deepEqual(await slot(), []);
  const parent = (await sql(`SELECT id FROM ai_itrade_scoped_record WHERE id=$1 AND project_id=$2 AND enterprise_id=$3
    AND synthetic=true AND status='active' AND kind='marketing-task' AND owner_member_id=$4`,
  [source.taskId, base.projectId, a.id, accounts[0].id])).rows;
  assert.equal(parent.length, 1);
  const insertedAt = new Date();
  const assignmentCleanup = registerCleanup(async () => {
    const rows = await slot();
    if (!rows.length) return;
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].project_id, rows[0].enterprise_id, rows[0].record_id, rows[0].member_id], assignment);
    assert.equal(rows[0].created_at.getTime(), insertedAt.getTime());
    assert.equal((await sql(`DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3
      AND member_id=$4 AND created_at=$5`, [...assignment, insertedAt])).rowCount, 1);
    assert.deepEqual(await slot(), []);
  });
  try {
    // INSERT ... SELECT rechecks synthetic parent and active identity at the exact mutation boundary.
    const result = await sql(`INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at)
      SELECT r.project_id,r.enterprise_id,r.id,m.id,$5 FROM ai_itrade_scoped_record r JOIN member_user m ON m.id=$4
      WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.id=$3 AND r.synthetic=true AND r.status='active'
      AND r.kind='marketing-task' AND m.status='active' AND m.deleted_at IS NULL RETURNING created_at`, [...assignment, insertedAt]);
    assert.equal(result.rowCount, 1); assert.equal(result.rows[0].created_at.getTime(), insertedAt.getTime());
    await read('assigned-user-read', 2, source, id);
    const body = postBody(source), resultDraft = await create('assigned-user-create', 2, source, body, operates(2) ? 201 : 403, operates(2) ? 'parent' : 'untrusted');
    if (operates(2)) await patch('assigned-user-update', 2, source, resultDraft.campaign.id, 1);
    else await patch('assigned-user-no-operate', 2, source, id, 2, 403, {}, 'untrusted');
  } finally { await cleanup(assignmentCleanup); }
  await read('assignment-withdrawn', 2, source, id, [403, 404]); pass('assignment', { recordId: source.taskId });

  const membership = memberships.get(writer);
  for (const [label, permission] of [['view', 'workspace.context.read'], ['operate', 'plugin.ai-itrade.enterprise.operate']]) {
    const rows = (await sql(`SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id
      JOIN client_workspace_role r ON r.id=g.role_id WHERE g.role_id=$1 AND p.code=$2 AND p.status='active' AND p.deleted_at IS NULL
      AND r.workspace_id=$3 AND r.status='active' AND r.deleted_at IS NULL`, [membership.role_id, permission, a.workspaceId])).rows;
    assert.equal(rows.length, 1); assert.equal(rows[0].deleted_at, null);
    const grant = rows[0], marker = new Date();
    const restore = registerCleanup(async () => {
      const current = (await sql('SELECT deleted_at FROM client_workspace_role_permission WHERE id=$1 AND role_id=$2', [grant.id, membership.role_id])).rows;
      assert.equal(current.length, 1);
      if (current[0].deleted_at === null) return;
      assert.equal(current[0].deleted_at.getTime(), marker.getTime());
      // Restore only this run's marker, only an originally active grant, only the original synthetic role.
      assert.equal((await sql(`UPDATE client_workspace_role_permission g SET deleted_at=NULL FROM client_workspace_role r
        WHERE g.id=$1 AND g.role_id=$2 AND g.deleted_at=$3 AND r.id=g.role_id AND r.workspace_id=$4
        AND r.status='active' AND r.deleted_at IS NULL`, [grant.id, membership.role_id, marker, a.workspaceId])).rowCount, 1);
    });
    try {
      assert.equal((await sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND role_id=$3 AND deleted_at IS NULL',
        [marker, grant.id, membership.role_id])).rowCount, 1);
      if (label === 'view') await read('view-grant-withdrawn', writer, source, id, 403, 'untrusted');
      else {
        await patch('operate-grant-withdrawn', writer, source, id, 2, 403, {}, 'untrusted');
        await create('operate-grant-create-withdrawn', writer, source, postBody(source), 403, 'untrusted');
        await read('view-survives-operate-withdrawal', writer, source, id);
      }
    } finally { await cleanup(restore); }
  }
  pass('revoked-grants');

  const before = (await sql(`SELECT status,session_version,updated_at,disabled_at,removed_at,deleted_at FROM client_workspace_membership
    WHERE id=$1 AND member_id=$2 AND workspace_id=$3 AND role_id=$4`,
  [membership.id, accounts[writer].id, a.workspaceId, membership.role_id])).rows;
  assert.equal(before.length, 1); assert.equal(before[0].status, 'active');
  for (const key of ['disabled_at', 'removed_at', 'deleted_at']) assert.equal(before[0][key], null);
  const marker = new Date(Math.max(Date.now(), before[0].updated_at.getTime() + 1));
  const restoreMembership = registerCleanup(async () => {
    const current = (await sql('SELECT status,updated_at FROM client_workspace_membership WHERE id=$1', [membership.id])).rows;
    assert.equal(current.length, 1);
    if (current[0].status === before[0].status && current[0].updated_at.getTime() === before[0].updated_at.getTime()) return;
    assert.equal(current[0].status, 'disabled'); assert.equal(current[0].updated_at.getTime(), marker.getTime());
    // Never restore a token, session version, deleted/removed/disabled timestamp or an old session.
    assert.equal((await sql(`UPDATE client_workspace_membership SET status=$1,updated_at=$7 WHERE id=$2 AND member_id=$3 AND workspace_id=$4
      AND role_id=$5 AND status='disabled' AND session_version=$6 AND updated_at=$8 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL`,
    [before[0].status, membership.id, accounts[writer].id, a.workspaceId, membership.role_id, before[0].session_version, before[0].updated_at, marker])).rowCount, 1);
  });
  try {
    assert.equal((await sql(`UPDATE client_workspace_membership SET status='disabled',updated_at=$6 WHERE id=$1 AND member_id=$2 AND workspace_id=$3
      AND role_id=$4 AND status='active' AND session_version=$5 AND updated_at=$7 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL`,
    [membership.id, accounts[writer].id, a.workspaceId, membership.role_id, before[0].session_version, marker, before[0].updated_at])).rowCount, 1);
    await request('inactive-membership-list', cp + query(a.id), 403, { member: writer }, { action: 'marketing-task.campaign-list', trust: 'collection' });
    await read('inactive-membership-detail', writer, source, id, 403, 'untrusted');
  } finally { await cleanup(restoreMembership); }
  await read('membership-restored-read', writer, source, id); pass('inactive-membership');
}

export async function auditFaultScenario(ctx) {
  const { sql, base, a, source, id, writer, create, patch, postBody, read, current, run, requests,
    registerCleanup, cleanup, pass } = ctx;
  const object = 'b8_campaign_fault_' + run.slice(-12).replaceAll('-', '');
  assert.match(object, /^[a-z0-9_]{1,63}$/);
  const literal = value => "'" + value.replaceAll("'", "''") + "'";
  const cids = [run + '-' + requests.length, run + '-' + (requests.length + 1)];
  const absent = await sql(`SELECT 1 FROM pg_proc WHERE proname=$1 UNION ALL SELECT 1 FROM pg_trigger WHERE tgname=$1`, [object]);
  assert.equal(absent.rowCount, 0);
  const before = (await sql(`SELECT (SELECT count(*)::int FROM ai_itrade_campaign WHERE project_id=$1 AND enterprise_id=$2 AND source_record_id=$3) AS campaigns,
    (SELECT count(*)::int FROM ai_itrade_campaign_version v JOIN ai_itrade_campaign c ON c.id=v.campaign_id
      WHERE c.project_id=$1 AND c.enterprise_id=$2 AND c.source_record_id=$3) AS versions`, [base.projectId, a.id, source.taskId])).rows[0];
  const restore = registerCleanup(async () => {
    const functions = (await sql('SELECT p.oid,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=\'public\' AND p.proname=$1', [object])).rows;
    const triggers = (await sql(`SELECT t.tgfoid,t.tgrelid::regclass::text AS target FROM pg_trigger t WHERE t.tgname=$1`, [object])).rows;
    if (!functions.length) { assert.equal(triggers.length, 0); return; }
    assert.equal(functions.length, 1); assert.ok(functions[0].definition.includes(cids[0]) && functions[0].definition.includes(source.taskId));
    assert.ok(triggers.length <= 1);
    if (triggers.length) {
      assert.equal(triggers[0].tgfoid, functions[0].oid); assert.ok(['audit_log', 'public.audit_log'].includes(triggers[0].target));
      await sql('DROP TRIGGER ' + object + ' ON public.audit_log');
    }
    await sql('DROP FUNCTION public.' + object + '()');
  });
  try {
    // Only the original successful AuditLog inserts for these exact two requests can fail.
    // Matching project, enterprise, parent, action, method, CID and a real synthetic parent bounds the DDL.
    await sql('CREATE FUNCTION public.' + object + '() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF '
      + "NEW.module='ai-itrade-business' AND NEW.status='success' AND NEW.resource_type='marketing-task' AND NEW.resource_id=" + literal(source.taskId)
      + " AND NEW.request_summary->>'projectId'=" + literal(base.projectId) + " AND NEW.request_summary->>'enterpriseId'=" + literal(a.id)
      + " AND ((NEW.action='marketing-task.campaign-create' AND NEW.method='POST' AND NEW.request_summary->>'correlationId'=" + literal(cids[0])
      + ") OR (NEW.action='marketing-task.campaign-update' AND NEW.method='PATCH' AND NEW.request_summary->>'correlationId'=" + literal(cids[1]) + '))'
      + ' AND EXISTS (SELECT 1 FROM ai_itrade_scoped_record r WHERE r.id=NEW.resource_id AND r.project_id=' + literal(base.projectId)
      + ' AND r.enterprise_id=' + literal(a.id) + " AND r.synthetic=true AND r.kind='marketing-task') THEN RAISE EXCEPTION 'synthetic campaign audit unavailable'; END IF; RETURN NEW; END; $$");
    await sql('CREATE TRIGGER ' + object + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + object + '()');
    await create('audit-fault-create', writer, source, postBody(source), 503);
    await patch('audit-fault-update', writer, source, id, 2, 503);
    const after = (await sql(`SELECT (SELECT count(*)::int FROM ai_itrade_campaign WHERE project_id=$1 AND enterprise_id=$2 AND source_record_id=$3) AS campaigns,
      (SELECT count(*)::int FROM ai_itrade_campaign_version v JOIN ai_itrade_campaign c ON c.id=v.campaign_id
        WHERE c.project_id=$1 AND c.enterprise_id=$2 AND c.source_record_id=$3) AS versions`, [base.projectId, a.id, source.taskId])).rows[0];
    assert.deepEqual(after, before);
    assert.equal((await sql(`SELECT 1 FROM audit_log WHERE status='success' AND request_summary->>'correlationId'=ANY($1::text[])`, [cids])).rowCount, 0);
  } finally { await cleanup(restore); }
  assert.deepEqual(await read('after-audit-fault-rollback', writer, source, id), current);
  pass('audit-fault', { recordId: source.taskId, campaignId: id, counts: before });
}
