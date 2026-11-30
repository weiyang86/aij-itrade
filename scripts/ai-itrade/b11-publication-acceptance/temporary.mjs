import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

const identifier = value => { assert.match(value, /^[a-z][a-z0-9_]{1,62}$/); return value; };
const digest = value => createHash('sha256').update(value).digest('hex');

/** Every invocation enters the ORIGINAL target/container/volume/SQL identity guard, then uses ONE client. */
export async function transaction(withTestDatabase, operation) {
  return withTestDatabase(async db => {
    await db.query('BEGIN');
    try { const result = await operation(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}

async function guardAssignmentParent(db, b) {
  const { rows } = await db.query(`SELECT r.id FROM project_profile p
    JOIN ai_itrade_enterprise e ON e.project_id=p.id
    JOIN client_workspace w ON w.id=e.workspace_id
    JOIN ai_itrade_scoped_record r ON r.project_id=p.id AND r.enterprise_id=e.id
    JOIN member_user m ON m.id=$4
    JOIN client_workspace_membership ms ON ms.workspace_id=w.id AND ms.member_id=m.id
    JOIN client_workspace_role role ON role.id=ms.role_id AND role.workspace_id=w.id
    WHERE p.id=$1 AND p.code='ai-itrade-test' AND p.environment='test' AND p.status='active' AND p.deleted_at IS NULL
      AND e.id=$2 AND e.workspace_id=$3 AND e.status='active' AND e.synthetic=true
      AND w.status='active' AND w.deleted_at IS NULL
      AND r.id=$5 AND r.kind='marketing-task' AND r.status='active' AND r.synthetic=true AND r.owner_member_id<>m.id
      AND m.status='active' AND m.deleted_at IS NULL AND ms.status='active'
      AND ms.deleted_at IS NULL AND ms.disabled_at IS NULL AND ms.removed_at IS NULL
      AND role.status='active' AND role.deleted_at IS NULL AND role.code='ai-itrade-user'
    FOR SHARE OF p,e,w,m,ms,role FOR UPDATE OF r`, [b.projectId, b.enterpriseId, b.workspaceId, b.memberId, b.recordId]);
  assert.equal(rows.length, 1, 'B11_SYNTHETIC_ASSIGNMENT_PARENT_REQUIRED');
}

/** Existing assignment is NEVER modified or restored. Original schema has a composite PK, no invented ID. */
export function temporaryAssignment(withTestDatabase, binding, cleanup) {
  const b = Object.freeze({ ...binding, createdAt: new Date().toISOString() });
  let attempted = false, committed = false, finished = false;
  const row = { name: 'original-parent-assignment', status: 'NOT_CREATED', binding: b };
  cleanup.push(row);
  return {
    async insert() {
      assert.equal(attempted, false);
      await transaction(withTestDatabase, async db => {
        await guardAssignmentParent(db, b);
        const existing = await db.query('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [b.recordId, b.memberId]);
        assert.equal(existing.rowCount, 0, 'B11_EXISTING_ASSIGNMENT_MUST_NOT_BE_OVERWRITTEN');
        attempted = true; row.status = 'CLEANUP_REQUIRED';
        const result = await db.query(`INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at)
          VALUES($1,$2,$3,$4,$5::timestamp) RETURNING created_at::text AS marker`,
        [b.projectId, b.enterpriseId, b.recordId, b.memberId, b.createdAt]);
        assert.equal(result.rowCount, 1);
      });
      committed = true;
    },
    async remove() {
      if (!attempted || finished) return;
      try {
        await transaction(withTestDatabase, async db => {
          await guardAssignmentParent(db, b);
          const result = await db.query(`DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2
            AND record_id=$3 AND member_id=$4 AND created_at=$5::timestamp`,
          [b.projectId, b.enterpriseId, b.recordId, b.memberId, b.createdAt]);
          assert.ok(committed ? result.rowCount === 1 : [0, 1].includes(result.rowCount), 'B11_ASSIGNMENT_CLEANUP_MISMATCH');
          const remaining = await db.query('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [b.recordId, b.memberId]);
          assert.equal(remaining.rowCount, 0, 'B11_ASSIGNMENT_CHANGED_DO_NOT_DELETE');
        });
        finished = true; row.status = 'REMOVED_EXACT';
      } catch (error) { row.status = 'FAIL'; throw error; }
    },
  };
}

export function temporaryAuditFault(withTestDatabase, correlationIds, cleanup, { module = 'ai-itrade-business' } = {}) {
  assert.ok(correlationIds.length > 0 && correlationIds.every(cid => /^[A-Za-z0-9_-]{1,128}$/.test(cid)));
  assert.ok(['ai-itrade-business', 'ai-itrade-admin', 'ai-itrade', 'configuration', 'client-workspaces'].includes(module));
  const name = identifier('b11v_audit_' + randomUUID().replaceAll('-', '').slice(0, 24));
  const row = { name: 'cid-scoped-audit-fault', objectName: name, correlationIds: [...correlationIds], status: 'NOT_CREATED' };
  cleanup.push(row);
  let attempted = false, committed = false, finished = false, identity;
  async function inspect(db) {
    const { rows: functions } = await db.query(`SELECT p.oid::text AS oid,pg_get_functiondef(p.oid) AS definition
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=$1`, [name]);
    const { rows: triggers } = await db.query(`SELECT t.oid::text AS oid,t.tgfoid::text AS function_oid,pg_get_triggerdef(t.oid) AS definition
      FROM pg_trigger t WHERE t.tgrelid='public.audit_log'::regclass AND t.tgname=$1`, [name]);
    return { functions, triggers };
  }
  return {
    async install() {
      assert.equal(attempted, false);
      await transaction(withTestDatabase, async db => {
        const before = await inspect(db); assert.equal(before.functions.length + before.triggers.length, 0);
        attempted = true; row.status = 'CLEANUP_REQUIRED';
        await db.query(`CREATE FUNCTION public.${name}() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF NEW.module='${module}' AND NEW.status='success'
              AND (NEW.request_summary->>'correlationId')=ANY(TG_ARGV) THEN
              RAISE EXCEPTION 'B11 scoped acceptance audit fault' USING ERRCODE='P0001';
            END IF;
            RETURN NEW;
          END $$`);
        // All values are generated IDs validated above; PostgreSQL utility statements have no bind slots.
        await db.query(`CREATE TRIGGER ${name} BEFORE INSERT ON public.audit_log FOR EACH ROW
          EXECUTE FUNCTION public.${name}(${correlationIds.map(cid => "'" + cid + "'").join(',')})`);
        const after = await inspect(db); assert.equal(after.functions.length, 1); assert.equal(after.triggers.length, 1);
        assert.equal(after.triggers[0].function_oid, after.functions[0].oid);
        identity = { functionOid: after.functions[0].oid, triggerOid: after.triggers[0].oid,
          functionHash: digest(after.functions[0].definition), triggerHash: digest(after.triggers[0].definition) };
        row.identity = identity;
      });
      committed = true;
    },
    async remove() {
      if (!attempted || finished) return;
      try {
        await transaction(withTestDatabase, async db => {
          const current = await inspect(db);
          if (!current.functions.length && !current.triggers.length) {
            assert.equal(committed, false, 'B11_FAULT_OBJECTS_REMOVED_BY_ANOTHER_WRITER'); return;
          }
          assert.ok(identity, 'B11_FAULT_IDENTITY_UNKNOWN_DO_NOT_DROP');
          assert.equal(current.functions.length, 1); assert.equal(current.triggers.length, 1);
          assert.deepEqual({ functionOid: current.functions[0].oid, triggerOid: current.triggers[0].oid,
            functionHash: digest(current.functions[0].definition), triggerHash: digest(current.triggers[0].definition) }, identity);
          await db.query(`DROP TRIGGER ${name} ON public.audit_log`);
          await db.query(`DROP FUNCTION public.${name}()`);
          const after = await inspect(db); assert.equal(after.functions.length + after.triggers.length, 0);
        });
        finished = true; row.status = 'REMOVED_EXACT';
      } catch (error) { row.status = 'FAIL'; throw error; }
    },
  };
}
