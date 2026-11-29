// Runtime dependencies and all private reads are deferred until main(['--execute']).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { temporaryChange } from './plan.mjs';

export function assertTarget(identity, values, owner, h) {
  const url = new URL(values.TEST_DATABASE_URL);
  assert.equal(url.protocol, 'postgresql:'); assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '55440');
  assert.equal(url.pathname, '/ai_itrade_test'); assert.equal(decodeURIComponent(url.username), 'ai_itrade_test');
  assert.equal(url.search, '?schema=public'); assert.equal(url.hash, ''); assert.ok(!values.DATABASE_URL);
  assert.equal(values.NEXT_PUBLIC_API_URL, 'http://127.0.0.1:4776/api'); assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
  assert.equal(values.APP_ENV, 'test'); assert.equal(identity.database, 'ai_itrade_test');
  assert.equal(identity.user, 'ai_itrade_test'); assert.equal(identity.sessionUser, 'ai_itrade_test'); assert.equal(identity.serverPort, 5432);
  assert.equal(owner.instanceId, h.owner.instanceId); assert.equal(owner.repository, h.root); assert.equal(owner.environment, 'test');
}
export const utcParameters = values => values.map(value => value instanceof Date ? value.toISOString().replace('Z', '') : value);
export async function createRuntime() {
  const [{ createB9TestHttp }, { withTestDatabase }, config, fs, cp] = await Promise.all([
    import('../b9-test-http.mjs'), import('../test-database.mjs'), import('../test-config.mjs'), import('node:fs'), import('node:child_process'),
  ]);
  const h = await createB9TestHttp();
  assert.equal(h.root, config.root); assert.equal(h.directory, config.directory);
  const artifact = resolve(h.root, '.artifacts/itrade-test/B10-questions-acceptance.json');
  cp.execFileSync('git', ['check-ignore', '--quiet', artifact], { cwd: h.root, stdio: 'ignore' });
  // Use the repository's original SQL builders and strict saved-recognition validator. No copied product implementation.
  const require = createRequire(resolve(h.root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(h.root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const source = resolve(h.root, 'apps/api/src/plugins/ai-itrade/business-overview');
  const { lockCohort } = require(resolve(source, 'cohort.ts'));
  const { metricRows } = require(resolve(source, 'metrics.ts'));
  const { recognitionRows, validRecognitions } = require(resolve(source, 'recognitions.ts'));
  const { Prisma } = require('@prisma/client');
  const referencePath = resolve(h.directory, 'B10-questions-reference.json');
  const journalName = 'B10-questions-acceptance-journal.json', journalPath = resolve(h.directory, journalName);
  let journal, databaseAttempted = false, databaseConnections = 0, sqlWrites = 0;
  const readPrivate = path => {
    config.assertPrivatePath(path); const info = fs.lstatSync(path);
    assert.ok(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o077) === 0);
    return JSON.parse(fs.readFileSync(path, 'utf8'));
  };
  if (fs.existsSync(journalPath)) {
    const old = readPrivate(journalPath); assert.equal(old.instanceId, h.owner.instanceId); assert.equal(old.projectId, h.projectId);
    assert.equal(old.phase, 'RESTORED', 'Previous compensation is unresolved; coordinator must inspect private journal');
  }
  async function withDatabase(operation) {
    databaseAttempted = true;
    return withTestDatabase(async (db, identity, values, owner) => {
      databaseConnections++;
      assertTarget(identity, values, owner, h);
      const query = async (statement, parameters = []) => {
        // Every DML, including finally compensation, rechecks THIS connection immediately before the write.
        if (/^\s*(UPDATE|DELETE|INSERT)\b/i.test(statement)) {
          const { rows: [current] } = await db.query(`SELECT current_database() AS database, current_user AS "user",
            session_user AS "sessionUser", inet_server_port() AS "serverPort"`);
          assertTarget(current, values, owner, h);
          sqlWrites++;
        }
        return db.query(statement, parameters);
      };
      return operation({ query });
    });
  }
  const rows = (sql, params = []) => withDatabase(async db => (await db.query(sql, params)).rows);
  const binding = async slot => (await rows(`SELECT q.record_id AS id,q.project_id AS "projectId",q.enterprise_id AS "enterpriseId",
    q.workspace_id AS "workspaceId",q.member_id AS "memberId",q.question_id AS "questionId",q.ai_run_id AS "runId",
    q.trace_id AS "traceId",q.idempotency_key AS "idempotencyKey",q.prompt_version AS "promptVersion",q.status,q.snapshot,q.answer,
    r.owner_member_id AS "ownerMemberId",r.kind,r.status AS "parentStatus",r.synthetic
    FROM ai_itrade_business_question q JOIN ai_itrade_scoped_record r ON r.id=q.record_id
      AND r.project_id=q.project_id AND r.enterprise_id=q.enterprise_id
    WHERE q.record_id=$1 AND q.project_id=$2 AND q.enterprise_id=$3`, [slot.id, h.projectId, slot.enterpriseId]))[0];
  async function scope(db, slot) {
    const { rows: found } = await db.query(`SELECT e.workspace_id AS "workspaceId",role.code
      FROM ai_itrade_enterprise e JOIN ai_itrade_member_home mh ON mh.project_id=e.project_id AND mh.member_id=$3
      JOIN ai_itrade_enterprise home ON home.id=mh.home_enterprise_id AND home.project_id=mh.project_id
      JOIN client_workspace_membership m ON m.workspace_id=home.workspace_id AND m.member_id=mh.member_id
      JOIN client_workspace_role role ON role.id=m.role_id AND role.workspace_id=m.workspace_id
      WHERE e.id=$1 AND e.project_id=$2 AND e.status='active' AND e.synthetic=true AND home.status='active'
        AND m.status='active' AND m.deleted_at IS NULL AND m.disabled_at IS NULL AND m.removed_at IS NULL
        AND role.status='active' AND role.deleted_at IS NULL`, [slot.enterpriseId, h.projectId, h.actor(slot.member).id]);
    assert.equal(found.length, 1); const role = { 'ai-itrade-admin': 'admin', 'ai-itrade-operator': 'operator', 'ai-itrade-user': 'user' }[found[0].code];
    assert.ok(role); return { projectId: h.projectId, enterpriseId: slot.enterpriseId, workspaceId: found[0].workspaceId,
      memberId: h.actor(slot.member).id, role, recordVisibility: role === 'user' ? 'own-or-assigned' : 'enterprise', synthetic: true };
  }
  const membershipRead = (db, s, memberId, lock = false) => db.query(`SELECT m.id,m.workspace_id AS "workspaceId",m.member_id AS "memberId",
    m.role_id AS "roleId",m.status,m.session_version AS "sessionVersion",m.updated_at::text AS "updatedAt",
    m.disabled_at::text AS "disabledAt",m.removed_at::text AS "removedAt",m.deleted_at::text AS "deletedAt"
    FROM client_workspace_membership m WHERE m.workspace_id=$1 AND m.member_id=$2${lock ? ' FOR SHARE OF m' : ''}`, [s.workspaceId, memberId]);
  const activeMembership = row => row && row.status === 'active' && row.disabledAt === null && row.removedAt === null && row.deletedAt === null;
  async function preflight(ref) {
    await withDatabase(async db => {
      const { rows: projects } = await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND status='active' AND deleted_at IS NULL", [h.projectId]);
      assert.equal(projects.length, 1);
      const { acceptance: a, slots } = ref, first = slots[0], assigned = slots.find(s => s.id === a.assignment.slotId);
      const peerScope = await scope(db, { ...assigned, member: a.ownerPeerMember }); assert.ok(['admin', 'operator'].includes(peerScope.role));
      const assignedScope = await scope(db, assigned); assert.equal(assignedScope.role, 'user');
      const { rows: forged } = await db.query('SELECT id FROM ai_itrade_enterprise WHERE id=$1', [a.forgedEnterpriseId]); assert.equal(forged.length, 0);
      const { rows: other } = await db.query(`SELECT e.id FROM ai_itrade_enterprise e JOIN ai_itrade_member_home home
        ON home.home_enterprise_id=e.id AND home.project_id=e.project_id WHERE e.id=$1 AND e.project_id=$2
        AND home.member_id=$3 AND e.status='active' AND e.synthetic=true`, [a.crossEnterpriseId, h.projectId, h.actor(a.crossEnterpriseMember).id]);
      assert.equal(other.length, 1);
      const { rows: crossGrant } = await db.query(`SELECT m.id FROM client_workspace_membership m JOIN ai_itrade_enterprise e ON e.workspace_id=m.workspace_id
        WHERE e.id=$1 AND e.project_id=$2 AND m.member_id=$3 AND m.status='active' AND m.deleted_at IS NULL
          AND m.disabled_at IS NULL AND m.removed_at IS NULL`, [first.enterpriseId, h.projectId, h.actor(a.crossEnterpriseMember).id]);
      assert.equal(crossGrant.length, 0, 'Cross-enterprise actor must have no active target membership');
      const ms = slots.find(s => s.id === a.membership.slotId), s = await scope(db, ms);
      const { rows: membership } = await membershipRead(db, s, a.membership.memberId); assert.equal(membership.length, 1); assert.ok(activeMembership(membership[0]));
      assert.ok((await binding(assigned)).snapshot.sourceRecordIds.includes(a.assignment.sourceRecordId));
      await assignmentOriginal(db, assigned, a.assignment.sourceRecordId);
    });
  }
  async function accounting() {
    return withDatabase(async db => {
      const { rows: [result] } = await db.query(`SELECT
        (SELECT count(*)::int FROM ai_agent_run WHERE project_id=$1) AS runs,
        (SELECT count(*)::int FROM ai_execution_trace WHERE project_id=$1) AS traces,
        (SELECT count(*)::int FROM ai_itrade_business_question WHERE project_id=$1) AS questions,
        (SELECT count(*)::int FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id WHERE b.project_id=$1) AS reservations,
        (SELECT coalesce(sum(q.charged_nanos),0)::text FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id WHERE b.project_id=$1) AS chargedNanos`, [h.projectId]);
      return result;
    });
  }
  async function originalRun(slot, detail) {
    const b = await binding(slot);
    const result = await rows(`SELECT ar.id,t.id AS "traceId" FROM ai_agent_run ar JOIN ai_execution_trace t
      ON t.job_id=ar.job_id AND t.project_id=ar.project_id WHERE ar.id=$1 AND ar.project_id=$2 AND ar.workspace_id=$3
      AND ar.member_id=$4 AND ar.agent_code='itrade-business-questions-v1' AND ar.status='succeeded'
      AND t.id=$5 AND t.status='succeeded' AND t.capability_code='text.generate'`,
    [slot.runId, h.projectId, b.workspaceId, h.actor(slot.member).id, detail.question.traceId]);
    assert.equal(result.length, 1);
  }
  async function history(slot) {
    const result = await rows(`SELECT q.record_id AS id FROM ai_itrade_business_question q
      JOIN ai_itrade_scoped_record r ON r.id=q.record_id AND r.project_id=q.project_id AND r.enterprise_id=q.enterprise_id
      JOIN ai_itrade_enterprise e ON e.id=q.enterprise_id AND e.project_id=q.project_id AND e.workspace_id=q.workspace_id
      WHERE q.project_id=$1 AND q.enterprise_id=$2 AND q.member_id=$3 AND r.owner_member_id=$3
        AND r.kind='business-question' AND r.status='active' AND r.synthetic=true AND e.status='active' AND e.synthetic=true
      ORDER BY q.created_at DESC,q.record_id DESC`, [h.projectId, slot.enterpriseId, h.actor(slot.member).id]);
    assert.ok(result.length <= 10000); return result.map(row => row.id);
  }
  async function recompute(slot, snapshot) {
    return withDatabase(async db => {
      await db.query('BEGIN');
      try {
        const s = await scope(db, slot); assert.equal(s.recordVisibility, snapshot.recordVisibility);
        // This adapter executes original Prisma SQL on real PG; it supplies no fabricated query results.
        s.tx = { $queryRaw: async (template, ...values) => {
          const query = Array.isArray(template) ? Prisma.sql(template, ...values) : template;
          // Prisma binds Date as UTC to these timestamp columns. pg's local Date serializer would shift it in Asia/Shanghai.
          return (await db.query(query.text, utcParameters(query.values))).rows;
        } };
        const cohort = await lockCohort(s), counts = {}, sources = new Set();
        for (const metric of ['marketing-tasks', 'marketing-results', 'trade-documents', 'recognized-documents', 'review-reports', 'campaign-drafts']) {
          const selected = metric === 'recognized-documents'
            ? validRecognitions(await s.tx.$queryRaw(recognitionRows(s, cohort, snapshot)))
            : await s.tx.$queryRaw(metricRows(s, cohort, metric, snapshot));
          counts[metric] = selected.length;
          if (snapshot.metrics.some(m => m.id === metric)) for (const row of selected) sources.add(row.recordId);
        }
        await db.query('COMMIT'); return { counts, sourceRecordIds: [...sources].sort() };
      } catch (error) { await db.query('ROLLBACK'); throw error; }
    });
  }
  function journalStart(kind, original) {
    assert.ok(!journal || journal.phase === 'RESTORED');
    journal = { invocation: h.invocation, kind, phase: 'PREPARED', original };
    h.persist(journalName, journal);
  }
  function journalFinish() { journal.phase = 'RESTORED'; h.persist(journalName, journal); }
  async function temporaryMembership(ref, action, onPhase = () => {}) {
    const selected = ref.acceptance.membership, slot = ref.slots.find(s => s.id === selected.slotId);
    return temporaryChange({
      prepare: () => withDatabase(async db => {
        onPhase('prepare');
        const s = await scope(db, slot), { rows: originals } = await membershipRead(db, s, selected.memberId);
        assert.equal(originals.length, 1); const original = originals[0]; assert.ok(activeMembership(original));
        const marker = new Date(Date.now() + 1000).toISOString().replace('T', ' ').replace('Z', '').replace(/0+$/, '').replace(/\.$/, '');
        assert.notEqual(marker, original.updatedAt);
        const state = { ...original, marker }; journalStart('membership', state); return state;
      }),
      apply: o => withDatabase(async db => {
        onPhase('apply');
        const result = await db.query(`UPDATE client_workspace_membership SET status='suspended',updated_at=$7::timestamp
          WHERE id=$1 AND workspace_id=$2 AND member_id=$3 AND role_id=$4 AND session_version=$5
            AND status='active' AND updated_at::text=$6 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL
          RETURNING updated_at::text AS marker`, [o.id, o.workspaceId, o.memberId, o.roleId, o.sessionVersion, o.updatedAt, o.marker]);
        assert.equal(result.rowCount, 1); assert.equal(Date.parse(result.rows[0].marker + 'Z'), Date.parse(o.marker + 'Z'));
        // PG text may omit trailing zeroes; use its exact returned marker for compensation.
        o.marker = result.rows[0].marker; journal.original = o; journal.phase = 'APPLIED'; h.persist(journalName, journal);
      }),
      restore: o => withDatabase(async db => {
        onPhase('restore');
        const { rows: current } = await membershipRead(db, o, o.memberId); assert.equal(current.length, 1);
        if (current[0].status === 'active' && current[0].updatedAt === o.updatedAt) { assert.deepEqual(current[0], Object.fromEntries(Object.entries(o).filter(([key]) => key !== 'marker'))); return; }
        const result = await db.query(`UPDATE client_workspace_membership SET status='active',updated_at=$6::timestamp
          WHERE id=$1 AND workspace_id=$2 AND member_id=$3 AND role_id=$4 AND session_version=$5
            AND status='suspended' AND updated_at::text=$7 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL`,
        [o.id, o.workspaceId, o.memberId, o.roleId, o.sessionVersion, o.updatedAt, o.marker]);
        assert.equal(result.rowCount, 1, 'Membership marker changed; do not restore another writer');
        const { rows: restored } = await membershipRead(db, o, o.memberId);
        assert.deepEqual(restored[0], Object.fromEntries(Object.entries(o).filter(([key]) => key !== 'marker')));
      }), complete: () => { journalFinish(); onPhase('restored'); },
    }, action);
  }
  async function assignmentOriginal(db, slot, sourceRecordId) {
    const s = await scope(db, slot); assert.equal(s.role, 'user');
    const { rows: membership } = await membershipRead(db, s, s.memberId); assert.equal(membership.length, 1); assert.ok(activeMembership(membership[0]));
    const { rows: found } = await db.query(`SELECT a.project_id AS "projectId",a.enterprise_id AS "enterpriseId",a.record_id AS "recordId",
      a.member_id AS "memberId",a.created_at::text AS "createdAt",r.owner_member_id AS "ownerMemberId",r.status,r.synthetic
      FROM ai_itrade_record_assignment a JOIN ai_itrade_scoped_record r ON r.id=a.record_id AND r.project_id=a.project_id AND r.enterprise_id=a.enterprise_id
      WHERE a.project_id=$1 AND a.enterprise_id=$2 AND a.record_id=$3 AND a.member_id=$4
        AND r.kind IN ('marketing-task','trade-document')`, [h.projectId, slot.enterpriseId, sourceRecordId, s.memberId]);
    assert.equal(found.length, 1); const row = found[0]; assert.equal(row.status, 'active'); assert.equal(row.synthetic, true);
    assert.notEqual(row.ownerMemberId, s.memberId); return { ...row, workspaceId: s.workspaceId, membership: membership[0] };
  }
  async function temporaryAssignment(ref, action, onPhase = () => {}) {
    const selected = ref.acceptance.assignment, slot = ref.slots.find(s => s.id === selected.slotId);
    const keys = o => [o.projectId, o.enterpriseId, o.recordId, o.memberId];
    return temporaryChange({
      prepare: () => withDatabase(async db => { onPhase('prepare'); const o = await assignmentOriginal(db, slot, selected.sourceRecordId); journalStart('assignment', o); return o; }),
      apply: o => withDatabase(async db => {
        onPhase('apply');
        const result = await db.query(`DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2
          AND record_id=$3 AND member_id=$4 AND created_at::text=$5 RETURNING created_at::text AS "createdAt"`, [...keys(o), o.createdAt]);
        assert.equal(result.rowCount, 1); assert.equal(result.rows[0].createdAt, o.createdAt);
        journal.phase = 'APPLIED'; h.persist(journalName, journal);
      }),
      restore: o => withDatabase(async db => {
        onPhase('restore');
        // Serialize checks and the compensating INSERT. No grant is invented and ON CONFLICT never overwrites.
        await db.query('BEGIN');
        try {
          const { rows: existing } = await db.query(`SELECT created_at::text AS "createdAt" FROM ai_itrade_record_assignment
            WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4 FOR UPDATE`, keys(o));
          if (journal.phase === 'PREPARED' && existing.length === 1 && existing[0].createdAt === o.createdAt) { await db.query('COMMIT'); return; }
          assert.equal(existing.length, 0, 'Concurrent assignment exists; never overwrite it');
          const { rows: parents } = await db.query(`SELECT owner_member_id AS "ownerMemberId",status,synthetic FROM ai_itrade_scoped_record
            WHERE project_id=$1 AND enterprise_id=$2 AND id=$3 FOR SHARE`, keys(o).slice(0, 3));
          assert.deepEqual(parents, [{ ownerMemberId: o.ownerMemberId, status: 'active', synthetic: true }]);
          const { rows: lifecycle } = await db.query(`SELECT u.id FROM member_user u JOIN client_workspace w ON w.id=$2
            JOIN ai_itrade_enterprise e ON e.workspace_id=w.id AND e.id=$3 AND e.project_id=$4
            WHERE u.id=$1 AND u.status='active' AND u.deleted_at IS NULL AND w.status='active' AND w.deleted_at IS NULL
              AND e.status='active' AND e.synthetic=true FOR SHARE OF u,w,e`, [o.memberId, o.workspaceId, o.enterpriseId, o.projectId]);
          assert.equal(lifecycle.length, 1);
          const { rows: members } = await membershipRead(db, o, o.memberId, true); assert.deepEqual(members, [o.membership]); assert.ok(activeMembership(members[0]));
          const restored = await db.query(`INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at)
            VALUES($1,$2,$3,$4,$5::timestamp) ON CONFLICT DO NOTHING RETURNING created_at::text AS "createdAt"`, [...keys(o), o.createdAt]);
          assert.equal(restored.rowCount, 1, 'Concurrent assignment insertion; leave it untouched'); assert.equal(restored.rows[0].createdAt, o.createdAt);
          await db.query('COMMIT');
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      }), complete: () => { journalFinish(); onPhase('restored'); },
    }, action);
  }
  async function writeEvidence(evidence) {
    const directory = resolve(h.root, '.artifacts/itrade-test');
    // Same non-symlink traversal rule as private data; public artifacts still receive mode 0600.
    for (let p = directory; p !== h.root; p = resolve(p, '..')) assert.ok(!fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink());
    assert.ok(!fs.lstatSync(artifact, { throwIfNoEntry: false })?.isSymbolicLink());
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); fs.chmodSync(artifact, 0o600);
  }
  return { h, readReference: () => readPrivate(referencePath), preflight, binding, accounting, originalRun, history, recompute,
    temporaryMembership, temporaryAssignment, writeEvidence,
    executionState: () => ({ sql: databaseConnections ? 'EXECUTED' : databaseAttempted ? 'NOT_CONFIRMED' : 'NOT_RUN',
      http: h.requests.length ? 'EXECUTED' : 'NOT_RUN', sqlWriteAttempts: sqlWrites }) };
}
