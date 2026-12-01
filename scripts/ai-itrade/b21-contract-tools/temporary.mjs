import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Only temporary denial of an already-active row. Never creates identity, permission or grant rows.
const states = Object.freeze({
  source: { table: 'ai_knowledge_document', field: 'status', before: 'active', after: 'disabled', timestamp: true },
  queryPermission: { table: 'client_workspace_role_permission', field: 'deleted_at', before: null },
  membership: { table: 'client_workspace_membership', field: 'disabled_at', before: null },
});

/** Pass ONLY root's original guarded h.sql. Importing this file never touches a database. */
export async function withTemporaryDenial(h, { kind, id, authorization }, operation, cleanup = []) {
  assert.equal(authorization, 'ROOT_ONLY_ORIGINAL_GUARDED_SQL', 'B21_ROOT_EXECUTION_REQUIRED');
  const state = states[kind]; assert.ok(state && typeof h.sql === 'function' && typeof operation === 'function');
  assert.match(id, /^[A-Za-z0-9_-]{1,128}$/);
  const { table, field } = state, marker = new Date().toISOString();
  const inspect = async () => {
    const r = await h.sql(`SELECT row_to_json(t)::jsonb AS snapshot FROM public.${table} t WHERE id=$1`, [id]);
    assert.equal(r.rowCount, 1, 'B21_EXACT_TEMPORARY_ROW_REQUIRED'); return r.rows[0].snapshot;
  };
  const before = await inspect(); assert.equal(before[field], state.before, 'B21_ONLY_CURRENT_ACTIVE_PRETEST_CAN_RESTORE');
  if (kind === 'source' || kind === 'membership') assert.equal(before.deleted_at, null, 'B21_HISTORICAL_ROWS_NEVER_RESTORED');
  if (kind === 'membership') {
    assert.equal(before.status, 'active'); assert.equal(before.removed_at, null);
  }
  const afterValue = state.after ?? marker;
  const row = { name: 'temporary-' + kind, marker: randomUUID(), status: 'NOT_CHANGED' }; cleanup.push(row);
  const set = state.timestamp ? `${field}=$2,updated_at=$3::timestamp` : `${field}=$2::timestamp`;
  const args = state.timestamp ? [id, afterValue, marker, JSON.stringify(before)] : [id, afterValue, JSON.stringify(before)];
  row.status = 'CHANGE_OUTCOME_UNKNOWN_STOP_AND_INSPECT';
  const changed = await h.sql(`UPDATE public.${table} t SET ${set} WHERE id=$1 AND row_to_json(t)::jsonb=$${args.length}::jsonb RETURNING row_to_json(t)::jsonb AS snapshot`, args);
  if (changed.rowCount === 0) row.status = 'NOT_CHANGED_CONCURRENT_PRETEST';
  assert.equal(changed.rowCount, 1, 'B21_PRETEST_CONCURRENT_CHANGE');
  const after = changed.rows[0].snapshot; row.status = 'RESTORE_REQUIRED';
  try { return await operation(); }
  finally {
    // Whole-row CAS refuses to undo another writer's change; no historical state can be resurrected.
    const restoreSet = state.timestamp ? `${field}=$2,updated_at=$3::timestamp` : `${field}=$2::timestamp`;
    const restoreArgs = state.timestamp ? [id, before[field], before.updated_at, JSON.stringify(after)] : [id, before[field], JSON.stringify(after)];
    const restored = await h.sql(`UPDATE public.${table} t SET ${restoreSet} WHERE id=$1 AND row_to_json(t)::jsonb=$${restoreArgs.length}::jsonb RETURNING row_to_json(t)::jsonb AS snapshot`, restoreArgs);
    assert.equal(restored.rowCount, 1, 'B21_RESTORE_CONCURRENT_CHANGE_DO_NOT_OVERWRITE');
    assert.deepEqual(restored.rows[0].snapshot, before, 'B21_RESTORE_MUST_MATCH_IMMEDIATE_PRETEST');
    row.status = 'RESTORED_EXACT_PRETEST';
  }
}
