// SQL rejection evidence uses rollback-only savepoints in the guarded test DB, no persistent fixture mutations.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const reference = JSON.parse(readFileSync(resolve(directory, 'B17-pdf-reference.json'), 'utf8')), first = reference.imports[0].item;
const evidence = await withTestDatabase(async (db, identity) => {
  const checks = [];
  await db.query('BEGIN');
  try {
    const record = (await db.query('SELECT * FROM ai_itrade_trade_pdf_import WHERE id=$1', [first.id])).rows[0]; assert.ok(record);
    const keys = Object.keys(record), copy = { ...record };
    const insert = row => db.query('INSERT INTO ai_itrade_trade_pdf_import (' + keys.join(',') + ') VALUES (' + keys.map((_, i) => '$' + (i + 1)).join(',') + ')', keys.map(k => k === 'page_ranges' ? JSON.stringify(row[k]) : row[k]));
    async function reject(name, operation, code = '23514') {
      await db.query('SAVEPOINT negative_case');
      try { await operation(); assert.fail(name + ': accepted'); }
      catch (error) { assert.equal(error.code, code, name + ': exact SQL rejection'); checks.push({ name, status: 'PASS', sqlState: error.code, evidence: 'ROLLBACK_ONLY_SQL' }); }
      finally { await db.query('ROLLBACK TO SAVEPOINT negative_case'); await db.query('RELEASE SAVEPOINT negative_case'); }
    }
    for (const [name, sql, parameters] of [
      ['other-file-config-key', 'UPDATE file_asset SET project_id=$1 WHERE id=$2', ['other-project', record.file_asset_id]],
      ['project-environment-mismatch', 'UPDATE project_profile SET environment=$1 WHERE id=$2', ['wrong-environment', record.project_id]],
      ['project-inactive', 'UPDATE project_profile SET status=$1 WHERE id=$2', ['disabled', record.project_id]],
      ['project-deleted', 'UPDATE project_profile SET deleted_at=now() WHERE id=$1', [record.project_id]],
      ['organization-inactive', 'UPDATE organization_profile SET status=$1 WHERE id=(SELECT organization_id FROM project_profile WHERE id=$2)', ['disabled', record.project_id]],
      ['organization-deleted', 'UPDATE organization_profile SET deleted_at=now() WHERE id=(SELECT organization_id FROM project_profile WHERE id=$1)', [record.project_id]],
      ['file-wrong-owner', 'UPDATE file_asset SET owner_id=$1 WHERE id=$2', ['b17-other-owner', record.file_asset_id]],
      ['file-wrong-uploader', 'UPDATE file_asset SET uploader_id=$1 WHERE id=$2', ['b17-other-uploader', record.file_asset_id]],
      ['file-workspace-scoped', 'UPDATE file_asset SET workspace_id=$1 WHERE id=$2', [record.workspace_id, record.file_asset_id]],
      ['file-plugin-scoped', 'UPDATE file_asset SET plugin_code=$1 WHERE id=$2', ['ai-itrade', record.file_asset_id]],
      ['file-inactive', 'UPDATE file_asset SET status=$1 WHERE id=$2', ['missing', record.file_asset_id]],
      ['file-deleted', 'UPDATE file_asset SET deleted_at=now() WHERE id=$1', [record.file_asset_id]],
      ['file-not-pdf', 'UPDATE file_asset SET mime_type=$1 WHERE id=$2', ['text/plain', record.file_asset_id]],
      ['file-zero-size', 'UPDATE file_asset SET size=0 WHERE id=$1', [record.file_asset_id]],
      ['file-over-size', 'UPDATE file_asset SET size=5242881 WHERE id=$1', [record.file_asset_id]],
    ]) await reject(name, async () => { await db.query(sql, parameters); await insert(copy); });
    for (const [key, value] of Object.entries({ member_id: 'b17-wrong-member', enterprise_id: 'b17-wrong-enterprise', workspace_id: 'b17-wrong-workspace',
      source_revision: 999999, document_type: 'invoice', checksum: '0'.repeat(64) }))
      await reject('wrong-' + key, () => insert({ ...copy, [key]: value }));
    await reject('immutable-update', () => db.query('UPDATE ai_itrade_trade_pdf_import SET source_revision=2 WHERE id=$1', [first.id]), '55000');
    await reject('immutable-delete', () => db.query('DELETE FROM ai_itrade_trade_pdf_import WHERE id=$1', [first.id]), '55000');
    await reject('immutable-truncate', () => db.query('TRUNCATE ai_itrade_trade_pdf_import'), '55000');
    return { status: 'PASS', identity, checks, persistedMutations: 0, firstLiveImport: first.id };
  } finally { await db.query('ROLLBACK'); }
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B17-project-scope-check.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ status: evidence.status, checks: evidence.checks.length, persistedMutations: 0 }));
