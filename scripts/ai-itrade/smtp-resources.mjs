import assert from 'node:assert/strict';
import { withTestDatabase } from './test-database.mjs';

const mode = process.argv[2]; assert.ok(['apply', 'check'].includes(mode)); assert.equal(process.argv.length, 3);
const ref = 'env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD';
await withTestDatabase(async client => {
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ai-itrade-b5-smtp'))");
    const { rows } = await client.query('SELECT id,provider,status,deleted_at FROM secret_reference WHERE ref=$1 FOR UPDATE', [ref]);
    let created = 0;
    if (rows.length) {
      assert.equal(rows[0].provider, 'env'); assert.equal(rows[0].status, 'active'); assert.equal(rows[0].deleted_at, null, 'Refusing to restore a disabled/deleted reference');
    } else if (mode === 'apply') {
      await client.query('INSERT INTO secret_reference(id,ref,provider,description,status,updated_at) VALUES($1,$2,$3,$4,$5,now())',
        ['ai-itrade-b5-test-smtp-ref', ref, 'env', 'B5 isolated loopback SMTP synthetic inbox only; value remains project-private', 'active']);
      created = 1;
    } else throw new Error('Project SMTP reference is not registered');
    await client.query('COMMIT');
    console.log(JSON.stringify({ status: 'PASS', mode, created, database: 'ai_itrade_test', secretValuesPersisted: false, grantsChanged: false }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
});
