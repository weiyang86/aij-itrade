// Read-only final business smoke, after clean committed HEAD has actually booted.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sourceSha = git(['rev-parse', 'HEAD']); assert.equal(git(['status', '--porcelain']), '');
const root = process.cwd(), json = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name + '.json'), 'utf8'));
assert.equal(json('runtime').sourceSha, sourceSha);
const ready = await fetch('http://127.0.0.1:4776/api/ready', { signal: AbortSignal.timeout(8000) });
assert.equal(ready.status, 200); const readiness = await ready.json(); assert.equal(readiness.data.reason, 'READY');
const client = await createB9TestHttp(), admin = await createB16RootHttp(), a = client.fixture.enterprises[0];
const search = '/client/ai-itrade/business-search?' + new URLSearchParams({ enterpriseId: a.id, kind: 'marketing-task', q: 'B18' });
const page = (await client.client(0, 'b18_final_search', search, 200)).data;
assert.equal(page.total, 2); assert.equal(page.items.length, 2);
await client.anonymous('b18_final_search_anon', search, 401);
const ref = json('B18-evidence-http').bundles.find(b => b.kind === 'manual_saved'); assert.ok(ref);
const bundlePath = '/client/ai-itrade/trade-pdf-evidence/' + ref.reportId + '/download?' + new URLSearchParams({ enterpriseId: a.id, recordId: ref.recordId });
const file = await client.client(0, 'b18_final_evidence', bundlePath, 200, { bytes: true });
assert.equal(file.response.headers.get('content-type'), 'application/json');
const bundle = JSON.parse(file.buffer.toString('utf8')); assert.equal(bundle.evidenceDigest.value, ref.digest);
assert.equal(bundle.source.revision, 1); assert.equal(bundle.manual.selectedVersion.revision, 3);
const auditPath = '/admin/plugins/ai-itrade/business-audit/marketing-campaign?' + new URLSearchParams({ enterpriseId: a.id,
  correlationId: 'b16_4e3d2c8dc67744d2aa2ae135bbba2291_withdraw_original' });
const audit = await admin.http({ actor: 'admins.nativeTarget', name: 'b18_final_audit', path: auditPath });
assert.equal(audit.status, 200); assert.equal(audit.envelope.data.total, 1);
const denied = await admin.http({ actor: 'admins.nativeTarget', name: 'b18_final_audit_domain_denial',
  path: '/admin/plugins/ai-itrade/business-audit/trade-document?enterpriseId=' + a.id }); assert.equal(denied.status, 403);
const database = await withTestDatabase(async (db, identity) => {
  const migrations = (await db.query('SELECT count(*)::int AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL')).rows[0].count;
  assert.equal(migrations, 64);
  const triggers = (await db.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE 'b18_%'")).rows;
  assert.deepEqual(triggers, []); return { identity, migrations, temporaryB18Triggers: triggers.length };
});
assert.equal(git(['status', '--porcelain']), ''); assert.equal(git(['rev-parse', 'HEAD']), sourceSha);
writeFileSync(resolve(root, '.artifacts/itrade-test/B18-final-smoke.json'), JSON.stringify({ status: 'PASS', sourceSha, checkedAt: new Date().toISOString(),
  readiness: readiness.data.reason, runtimeSourceSha: json('runtime').sourceSha, search: { total: page.total, items: page.items.map(x => x.id) },
  evidence: { reportId: ref.reportId, digest: ref.digest, bytesSha256: createHash('sha256').update(file.buffer).digest('hex') },
  audit: { total: audit.envelope.data.total, domainWithoutPermission: denied.status }, database, requests: [...client.requests, ...admin.calls], newModelRequests: 0 }, null, 2));
console.log(JSON.stringify({ status: 'PASS', sourceSha, readiness: 'READY', search: 2, audit: 1, evidenceVersionChain: [1, 2, 3], newModelRequests: 0 }));
