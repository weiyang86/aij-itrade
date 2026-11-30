// Root-only actual authorization on the five saved synthetic result records, without generating anything.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), state = JSON.parse(readFileSync(resolve(directory, 'B12-languages-b12-five.json'), 'utf8'));
assert.equal(state.status, 'HTTP_CHAIN_VERIFIED');
const count = async () => (await h.sql(`SELECT count(*)::int AS n FROM ai_evaluation_budget_reservation q
  JOIN ai_evaluation_budget_run b ON b.id=q.run_id WHERE b.project_id=$1 AND b.run_key='application:2026-11'`, [h.projectId])).rows[0].n;
const checks = []; let stage = 'preflight';
try {
  for (const index of [0, 1, 2, 5]) await h.login(index);
  const before = await count();
  for (const [code, row] of Object.entries(state.rows)) {
    stage = code;
    const path = '/client/plugins/ai-itrade/marketing-generation/' + row.recordId + '/requests/' + row.generationId;
    const query = '?enterpriseId=' + state.context.enterpriseId;
    await h.anonymous('anon_' + code, path + query, 401);
    await h.client(2, 'foreign_user_' + code, path + query, 403);
    await h.client(5, 'foreign_enterprise_' + code, path + query, 403);
    await h.client(0, 'forged_enterprise_' + code, path + '?enterpriseId=' + h.fixture.enterprises[1].id, 403);
    const allowed = (await h.client(1, 'authorized_operator_' + code, path + query, 200)).data;
    assert.equal(allowed.generation.id, row.generationId); assert.equal(allowed.generation.language, row.language);
    const edited = allowed.versions.find(version => version.revision === 2);
    assert.ok(edited); assert.equal(edited.text, row.editIntent.text);
    await h.client(2, 'old_export_denied_' + code, path + '/versions/2/export' + query, 403);
    checks.push({ code, status: 'PASS', layer: 'actual owner/operator scope, anonymous and cross-user/enterprise refusal' });
  }
  assert.equal(await count(), before); checks.push({ name: 'original-request-slots-unchanged', status: 'PASS', before, after: before });
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
const result = { status: checks.length === 6 && checks.every(row => row.status === 'PASS') ? 'PASS' : 'FAIL', checks, requests: h.requests, modelRequests: 0 };
writeFileSync(resolve(root, '.artifacts/itrade-test/B12-language-denials.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, checks: checks.length, requests: h.requests.length, modelRequests: 0 }));
