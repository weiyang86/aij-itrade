import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const results = [], base = readSyntheticCredentials();
const output = resolve(root, '.artifacts/itrade-test'); mkdirSync(output, { recursive: true });
try {
  await withTestDatabase(async client => {
    await client.query('BEGIN');
    try {
      const names = ['ai_itrade_enterprise', 'ai_itrade_member_home', 'ai_itrade_scoped_record', 'ai_itrade_record_assignment'];
      const { rows } = await client.query('SELECT tablename FROM pg_tables WHERE schemaname=\'public\' AND tablename=ANY($1::text[])', [names]);
      assert.equal(rows.length, 4); results.push({ id: 'four-business-ownership-tables', pass: true });
      const project1 = randomUUID(), project2 = randomUUID(), ea = randomUUID(), eb = randomUUID(), record = randomUUID();
      for (const project of [project1, project2]) await client.query('INSERT INTO project_profile(id,organization_id,code,name,environment,updated_at) VALUES($1,$2,$3,$4,\'test\',NOW())', [project, base.organizationId, 'itrade-storage-probe-' + project, '合成隔离约束探针']);
      const enterprise = 'INSERT INTO ai_itrade_enterprise(id,project_id,workspace_id,code,name,synthetic,updated_at) VALUES($1,$2,$3,$4,$5,true,NOW())';
      await client.query(enterprise, [ea, project1, base.workspaceIds[0], 'probe-a', '合成探针企业A']);
      await client.query(enterprise, [eb, project2, base.workspaceIds[1], 'probe-b', '合成探针企业B']);
      async function rejects(id, code, sql, args) {
        await client.query('SAVEPOINT expected_rejection');
        let observed;
        try { await client.query(sql, args); } catch (error) { observed = error.code; }
        await client.query('ROLLBACK TO SAVEPOINT expected_rejection');
        assert.equal(observed, code, id); results.push({ id, expectedPostgresCode: code, pass: true });
      }
      await rejects('duplicate-project-enterprise-code', '23505', enterprise, [randomUUID(), project1, base.workspaceIds[1], 'probe-a', '重复代码拒绝']);
      await rejects('duplicate-project-workspace-mapping', '23505', enterprise, [randomUUID(), project1, base.workspaceIds[0], 'probe-c', '重复映射拒绝']);
      await rejects('home-cross-project-fk', '23503', 'INSERT INTO ai_itrade_member_home(project_id,member_id,home_enterprise_id) VALUES($1,$2,$3)', [project1, base.clients[0].id, eb]);
      const scopedRecord = 'INSERT INTO ai_itrade_scoped_record(id,project_id,enterprise_id,source_key,kind,title,source_ref,owner_member_id,synthetic,updated_at) VALUES($1,$2,$3,$4,\'probe\',\'合成归属探针\',\'synthetic:test\',$5,true,NOW())';
      await rejects('record-cross-project-fk', '23503', scopedRecord, [record, project1, eb, 'probe-1', base.clients[0].id]);
      await client.query(scopedRecord, [record, project1, ea, 'probe-1', base.clients[0].id]);
      await rejects('duplicate-project-source-attribution', '23505', scopedRecord, [randomUUID(), project1, ea, 'probe-1', base.clients[0].id]);
      await rejects('assignment-cross-enterprise-fk', '23503', 'INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [project2, eb, record, base.clients[1].id]);
      await rejects('assignment-unknown-member-fk', '23503', 'INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [project1, ea, record, randomUUID()]);
      await client.query('INSERT INTO ai_itrade_member_home(project_id,member_id,home_enterprise_id) VALUES($1,$2,$3)', [project1, base.clients[0].id, ea]);
      await client.query('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [project1, ea, record, base.clients[1].id]);
      results.push({ id: 'valid-home-and-explicit-record-assignment', pass: true });
    } finally { await client.query('ROLLBACK'); }
  });
  writeFileSync(resolve(output, 'B3-storage.json'), JSON.stringify({ status: 'PASS', checks: results.length, results, allProbeWritesRolledBack: true }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, allProbeWritesRolledBack: true }));
} catch (error) {
  writeFileSync(resolve(output, 'B3-storage.json'), JSON.stringify({ status: 'FAIL', results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
}
