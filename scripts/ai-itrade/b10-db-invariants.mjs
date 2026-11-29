// Root-only rollback checks against the reviewed isolated test target; no reset/truncate.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root } = await import('./test-config.mjs'), { withTestDatabase } = await import('./test-database.mjs');
const checks = [];
await withTestDatabase(async db => {
  const row = (await db.query("SELECT record_id FROM ai_itrade_business_question WHERE status='succeeded' LIMIT 1")).rows[0]; assert.ok(row);
  const attempts = [
    ['immutable-source', "UPDATE ai_itrade_business_question SET snapshot=jsonb_set(snapshot,'{days}','1') WHERE record_id=$1"],
    ['immutable-accepted-answer', "UPDATE ai_itrade_business_question SET answer=jsonb_set(answer,'{summary}','\"altered\"') WHERE record_id=$1"],
    ['history-delete-rejected', 'DELETE FROM ai_itrade_business_question WHERE record_id=$1'],
  ];
  await db.query('BEGIN');
  try {
    for (const [name, statement] of attempts) {
      await db.query('SAVEPOINT invariant'); let code;
      try { await db.query(statement, [row.record_id]); } catch (error) { code = error.code; }
      await db.query('ROLLBACK TO SAVEPOINT invariant'); assert.equal(code, 'P0001'); checks.push({ name, status: 'PASS', rolledBack: true });
    }
  } finally { await db.query('ROLLBACK'); }
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B10-db-invariants.json'), JSON.stringify({ status: 'PASS', checks, reset: false }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', checks: checks.length, committedMutations: 0 }));
