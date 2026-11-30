// Root-only READ-ONLY checks. Existing publication history is immutable and is never rewritten.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0];
const checks = []; let stage = 'preflight', sequence = 0;
const rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
try {
  await h.login(0);
  const [row] = await rows(`SELECT id,published_at FROM ai_itrade_campaign_publication WHERE project_id=$1 AND enterprise_id=$2
    AND workspace_id=$3 AND status='withdrawn' AND synthetic=true ORDER BY id LIMIT 1`, [h.projectId, a.id, a.workspaceId]);
  assert.ok(row);
  const lowerMillisecond = new Date(row.published_at).getTime();
  assert.ok(Date.now() - lowerMillisecond < 86400000, 'Read-only source must fit the original 24h asOf contract');
  async function visible(name, asOf, expected) {
    const result = (await h.client(0, name, '/client/plugins/ai-itrade/business-overview/publication-records?'
      + new URLSearchParams({ enterpriseId: a.id, days: '7', asOf, v: '2', page: '1', pageSize: '100' }), 200)).data;
    assert.ok(result.total <= 100);
    assert.equal(result.items.some(item => item.id === row.id), expected);
    checks.push({ name, status: 'PASS', actualTotal: result.total, asOf, targetPresent: expected });
  }
  stage = 'existing-withdrawn-publication-millisecond-boundary';
  await visible('before_publication_' + (++sequence), new Date(lowerMillisecond - 1).toISOString(), false);
  await visible('publication_lower_millisecond_' + (++sequence), new Date(lowerMillisecond).toISOString(), false);
  await visible('after_publication_' + (++sequence), new Date(lowerMillisecond + 1).toISOString(), true);
  const [binding] = await rows("SELECT tgenabled FROM pg_trigger WHERE tgname='ai_itrade_campaign_publication_binding' AND tgrelid='public.ai_itrade_campaign_publication'::regclass");
  assert.equal(binding.tgenabled, 'O'); checks.push({ name: 'original-immutable-publication-binding-retained', status: 'PASS' });
} catch (error) { checks.push({ name: stage, status: 'FAIL', failureCode: error.code ?? error.name }); process.exitCode = 1; }
finally {
  const result = { status: checks.some(row => row.status === 'FAIL') ? 'FAIL' : 'PASS', checks, requests: h.requests,
    newModelRequests: 0, databaseWrites: 0, publiclyAccessibleFixtureCreated: false, modifiedActivePublication: false,
    notRun: ['exact inclusive-from API fixture: no seven-day-old immutable publication fixture', 'malformed workspace/synthetic history fixture: original immutable binding rejects mutations'],
    priorFixtureAttempts: 'Rejected atomically by original 55000 immutable binding; original rows and enabled trigger confirmed unchanged; no bypass or pending cleanup' };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B12-overview-boundaries.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, checks: checks.length, requests: h.requests.length, newModelRequests: 0 }));
}
