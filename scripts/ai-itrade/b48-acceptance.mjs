// Root-only original isolated-test acceptance. Never copied into the portable toolkit.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { directory, loadTestState } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { privateJsonRead, privateJsonWrite } from './migration/private-io.mjs';
import { createClient } from './migration/http.mjs';

const action = process.argv[2]; assert.ok(['prepare', 'verify'].includes(action));
const h = await createB9TestHttp(), { values, owner } = loadTestState();
const work = resolve(directory, '../migrations/B48'), opening = resolve(work, 'opening.json');
await mkdir(work, { recursive: true, mode: 0o700 });
const tables = ['ai_itrade_marketing_task', 'ai_itrade_marketing_task_version', 'ai_itrade_marketing_plan', 'ai_itrade_marketing_plan_version',
  'ai_itrade_marketing_generation', 'ai_itrade_marketing_result_version', 'ai_itrade_marketing_generation_plan_binding', 'ai_itrade_campaign', 'ai_itrade_campaign_publication', 'ai_itrade_lead',
  'ai_itrade_trade_document', 'ai_itrade_trade_document_version', 'ai_itrade_business_question', 'ai_knowledge_document', 'ai_knowledge_document_version', 'ai_itrade_industry_batch', 'ai_itrade_industry_row'];
const originals = {};
for (const table of tables) originals[table] = (await h.sql('SELECT md5(to_jsonb(t)::text) AS hash FROM public.' + table + ' t ORDER BY hash')).rows.map(row => row.hash);
const budgets = (await h.sql('SELECT id,run_key,used_nanos::text,limit_nanos::text FROM ai_evaluation_budget_run WHERE project_id=$1 AND kind=\'application\' ORDER BY id', [h.projectId])).rows;
const reservations = (await h.sql('SELECT id,status,reserved_nanos::text,charged_nanos::text FROM ai_evaluation_budget_reservation WHERE run_id = ANY($1::text[]) ORDER BY id', [budgets.map(row => row.id)])).rows;
const runs = (await h.sql('SELECT id,md5(snapshot::text) AS hash,expires_at,content_purged_at FROM ai_agent_run WHERE project_id=$1 ORDER BY id', [h.projectId])).rows;
const account = JSON.parse(JSON.stringify({ budgets, reservations, runs }));
if (action === 'prepare') {
  await privateJsonWrite(opening, { instanceId: owner.instanceId, originals, account });
  const credentials = readSyntheticCredentials().clients[0];
  await privateJsonWrite(resolve(work, 'credentials.json'), { email: credentials.email, password: credentials.password });
  // Existing A grants include knowledge management; cross-B context alone is
  // deliberately insufficient. Add new namespaced records in A, preserve originals.
  for (const [name, enterprise] of [['source', h.fixture.enterprises[0]], ['own-target', h.fixture.enterprises[0]], ['denied-target', h.fixture.enterprises[1]]]) {
    const path = resolve(work, name + '-profile.json');
    await privateJsonWrite(path, { apiBaseUrl: values.NEXT_PUBLIC_API_URL, webOrigin: values.WEB_URL, environment: 'test', enterpriseId: enterprise.id, expectedActorId: credentials.id, credentialsFile: 'credentials.json', requestIntervalMs: 300 });
    const transport = await createClient(path), context = await transport.readContext();
    assert.equal(context.enterprise.synthetic, true); assert.equal(context.enterprise.rights.operate, true);
  }
  console.log(JSON.stringify({ status: 'PREPARED', privateDirectory: work, originalTables: tables.length, originalModelRequests: reservations.length }));
} else {
  const before = await privateJsonRead(opening); assert.equal(before.instanceId, owner.instanceId);
  const additions = {};
  for (const [table, hashes] of Object.entries(before.originals)) {
    const remaining = [...originals[table]];
    for (const hash of hashes) { const i = remaining.indexOf(hash); assert.ok(i >= 0, 'Original row modified: ' + table); remaining.splice(i, 1); }
    additions[table] = remaining.length;
  }
  assert.deepEqual(account.budgets, before.account.budgets); assert.deepEqual(account.reservations, before.account.reservations);
  assert.equal(account.runs.length, before.account.runs.length);
  for (const row of before.account.runs) {
    const after = account.runs.find(item => item.id === row.id); assert.ok(after);
    assert.ok(after.hash === row.hash || after.hash === null && after.content_purged_at && new Date(after.expires_at) <= new Date(after.content_purged_at), 'Original Run modified');
  }
  const runtime = JSON.parse(await readFile('.artifacts/itrade-test/runtime.json', 'utf8'));
  const result = { status: 'PASS', database: 'original guarded isolated test', originalTablesPreserved: tables.length, additions, originalModelRequests: reservations.length, newModelRequests: 0, billingPreserved: true, runtimeSourceSha: runtime.sourceSha };
  await privateJsonWrite('.artifacts/itrade-test/B48/preservation.json', result, { replace: true });
  console.log(JSON.stringify(result));
}
