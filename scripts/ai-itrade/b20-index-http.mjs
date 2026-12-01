// Root-only REAL HTTP/SQL acceptance. No model call, grant creation or historic source reactivation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
const resume = process.argv[3] === '--resume-state';
assert.deepEqual(process.argv.slice(2), resume ? ['--execute', '--resume-state'] : ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const require = createRequire(resolve(h.root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(h.root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { knowledgeTerms } = require(resolve(h.root, 'apps/api/src/plugins/aij-ai/ai-knowledge-retrieval.ts'));
const base = '/client/plugins/ai-itrade/knowledge-index', kb = '/client/plugins/ai-itrade/enterprise-knowledge';
const qs = '?enterpriseId=' + a.id, stamp = 'b20-' + randomUUID().slice(0, 8), checks = [], samples = [], cleanup = [];
let stage = 'ready', sequence = 0, failure;
let reusedCoreEvidence = null;
if (resume) {
  const prior = JSON.parse(readFileSync(resolve(h.root, '.artifacts/itrade-test/B20-index-http.json'), 'utf8'));
  assert.equal(prior.status, 'FAIL'); assert.equal(prior.stage, 'source-version-CAS-and-inactivation');
  assert.equal(prior.samples.length, 6); assert.equal(prior.checks.length, 2);
  samples.push(...prior.samples); checks.push(...prior.checks);
  reusedCoreEvidence = { retainedFailure: prior.reason, resolved: 'Fixture documentCode normalized to the original lowercase whitelist',
    successfulRequests: prior.requests.filter(r => r.pass), failedFixtureRequests: prior.requests.filter(r => !r.pass) };
}
const pass = name => checks.push({ name, status: 'PASS' });
const get = async (suffix, status = 200, actor = 0) => (await h.client(actor, 'index_' + (++sequence), base + suffix, status)).data;
const post = async (body, status = 201, actor = 0) => (await h.client(actor, 'build_' + (++sequence), base + '/builds', status, { method: 'POST', body })).data;
const buildBody = (source, version, key) => ({ enterpriseId: a.id, source, requestKey: key, expectedIndexVersion: version });
const owner = async id => (await h.client(0, 'owner_' + (++sequence), kb + '/documents/' + id + qs, 200)).data;
const create = async (label, content) => (await h.client(0, 'create_' + (++sequence), kb + '/documents', 201, { method: 'POST', body: {
  enterpriseId: a.id, documentCode: stamp + '-' + label.toLowerCase(), title: 'B20 纯合成 ' + label, content } })).data;
const patch = async (doc, body) => (await h.client(0, 'update_' + (++sequence), kb + '/documents/' + doc.id, 200,
  { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: doc.updatedAt, ...body } })).data;
async function withoutQuery(operation) {
  const [g] = (await h.sql(`SELECT g.id,g.updated_at::text AS stamp FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code='workspace.knowledge.query' AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(0).id, a.workspaceId])).rows;
  assert.ok(g); const marker = new Date().toISOString(), row = { name: 'query-revocation', status: 'CLEANUP_REQUIRED' }; cleanup.push(row);
  assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.stamp])).rowCount, 1);
  try { await operation(); } finally {
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.stamp])).rowCount, 1);
    row.status = 'RESTORED_EXACT_PRETEST';
  }
}
try {
  const ready = await h.anonymous('b20_ready', '/ready', 200); assert.equal(ready.data.status, 'ready'); assert.equal(ready.data.reason, 'READY');
  for (const actor of [0, 1, 2, 4]) await h.login(actor);
  if (!resume) {
  stage = 'six-current-sources';
  const sources = await get('/sources' + qs + '&pageSize=100');
  assert.ok(sources.items.length && sources.total === sources.items.length);
  const selected = [
    ['compliance', 'cmx2nhm40000bnf7jba9ucgtz'], ['compliance', 'cmx3a1lfe000wnfr2zc24o437'],
    ['overseas-market', 'cmx2nhkn10006nf7j989lz9u1'], ['overseas-market', 'cmx3a1j1w000gnfr229iq0c1s'],
    ['trade-operations', 'cmx3a1k9u000onfr2eb5eg3rs'],
    ['trade-operations', sources.items.find(s => s.source.kind === 'private' && s.fileId && s.pages.length)?.source.documentId],
  ];
  assert.ok(selected.every(x => x[1]), 'A current own PDF with qualified original file metadata is required');
  for (const [theme, id] of selected) {
    const selector = sources.items.find(s => s.source.kind === 'private' && s.source.documentId === id); assert.ok(selector);
    const original = await owner(id), body = buildBody(selector.source, selector.latestIndexVersion, stamp + '-' + samples.length);
    const built = await post(body); assert.equal(built.state, 'ready'); assert.equal(built.active, true); assert.ok(built.chunkCount > 0);
    assert.equal(built.source.sourceRevision, selector.source.sourceRevision);
    const replay = await post(body); assert.equal(replay.id, built.id); assert.equal(replay.idempotentReplay, true);
    await post({ ...body, expectedIndexVersion: built.indexVersion }, 409);
    const chunks = await get('/indexes/' + built.id + '/chunks' + qs + '&pageSize=100');
    assert.equal(chunks.items.length, built.chunkCount); assert.equal(chunks.total, built.chunkCount);
    for (const chunk of chunks.items) {
      const source = await get('/indexes/' + built.id + '/chunks/' + chunk.id + qs);
      assert.equal(source.content, original.content.slice(source.start, source.end));
      for (const range of source.pages) assert.ok(selector.pages.some(p => p.page === range.page && range.start >= p.start && range.end <= p.end));
    }
    const query = knowledgeTerms(original.content).slice(0, 2).join(' '); assert.ok(query);
    const search = await get('/search' + qs + '&pageSize=100&query=' + encodeURIComponent(query));
    assert.ok(search.items.some(x => x.indexId === built.id), 'Actual lexical hit required for ' + theme);
    assert.ok(search.items.every(x => x.matchingTerms.length >= 2));
    const stored = (await h.sql(`SELECT i.state,i.active,i.chunk_count,count(c.id)::int AS chunks
      FROM ai_itrade_knowledge_index i LEFT JOIN ai_itrade_knowledge_index_chunk c ON c.index_id=i.id WHERE i.id=$1::uuid GROUP BY i.id`, [built.id])).rows[0];
    assert.deepEqual(stored, { state: 'ready', active: true, chunk_count: built.chunkCount, chunks: built.chunkCount });
    samples.push({ theme, source: selector, index: built, query, chunks: chunks.items });
  }
  pass('three-themes-two-current-sources-each-real-DB-build-idempotency-slice-and-actual-lexical-hit');
  stage = 'pagination-and-auth';
  const list = await get('/indexes' + qs + '&pageSize=1'); assert.ok(list.total >= 6); assert.equal(list.items.length, 1);
  const empty = await get('/indexes' + qs + '&page=10000&pageSize=1'); assert.equal(empty.total, list.total); assert.deepEqual(empty.items, []);
  assert.deepEqual((await get('/search' + qs + '&query=' + encodeURIComponent('不存在的量子传送条款'))).items, []);
  await h.anonymous('index_anon', base + '/indexes' + qs, 401);
  await h.anonymous('index_anon_build', base + '/builds', 401, { method: 'POST', body: buildBody(samples[0].source.source, samples[0].index.indexVersion, stamp + '-anon') });
  await get('/indexes?enterpriseId=' + b.id, 403);
  await get('/indexes' + qs, 403, 4);
  await get('/indexes/' + samples[0].index.id + qs, 404, 1);
  const other = await get('/search' + qs + '&query=' + encodeURIComponent(samples[0].query), 200, 1);
  assert.ok(other.items.every(x => !samples.some(s => s.index.id === x.indexId)));
  await get('/sources' + qs, 200, 2); await get('/sources' + qs + '&purpose=manage', 403, 2);
  await post(buildBody(samples[0].source.source, samples[0].index.indexVersion, stamp + '-queryonly'), 403, 2);
  await withoutQuery(async () => { await get('/indexes' + qs, 403); await get('/indexes/' + samples[0].index.id + qs, 403);
    await get('/indexes/' + samples[0].index.id + '/chunks/' + samples[0].chunks[0].id + qs, 403); });
  pass('real-paging-empty-anonymous-cross-enterprise-cross-author-query-only-and-current-revocation');
  }
  stage = 'source-version-CAS-and-inactivation';
  let doc = await create('version-CAS', 'SYNTHETIC solar battery warranty lasts ten years.\n\n' + 'Delivery verification requires an order number. '.repeat(30) + '😀 End.');
  let source = { kind: 'private', documentId: doc.id, sourceRevision: 1, publicationId: null };
  const v1 = await post(buildBody(source, null, stamp + '-version1')); assert.ok(v1.chunkCount > 1);
  doc = await patch(doc, { content: doc.content + '\nNew private version requires human review.' });
  const updated = (await get('/sources' + qs + '&pageSize=100')).items.find(s => s.source.documentId === doc.id && s.source.kind === 'private');
  assert.equal(updated.source.sourceRevision, 2); assert.equal(updated.latestIndexVersion, v1.indexVersion);
  await get('/indexes/' + v1.id + qs, 409);
  source = updated.source;
  const v2 = await post(buildBody(source, updated.latestIndexVersion, stamp + '-version2')); assert.equal(v2.indexVersion, 2);
  const race = await Promise.all([post(buildBody(source, 2, stamp + '-race-a'), [201, 409]), post(buildBody(source, 2, stamp + '-race-b'), [201, 409])]);
  assert.equal(race.filter(x => x?.state === 'ready').length, 1);
  const beforeStop = await owner(doc.id); await patch(beforeStop, { status: 'inactive' });
  await get('/indexes/' + v2.id + qs, 404);
  assert.ok((await get('/indexes' + qs + '&pageSize=100')).items.every(x => x.source.documentId !== doc.id));
  pass('real-multichunk-UTF16-source-update-safe-CAS-concurrent-rebuild-and-source-inactive-rejection');
  stage = 'relogin-and-original-audit';
  await h.login(0, true);
  const reread = await get('/indexes/' + samples[0].index.id + qs); assert.equal(reread.id, samples[0].index.id);
  const audits = (await h.sql("SELECT action,status FROM audit_log WHERE module='ai-itrade-business' AND action LIKE 'enterprise-knowledge.index-%' AND request_summary->>'correlationId'=ANY($1::text[])", [h.requests.map(r => r.correlationId)])).rows;
  assert.ok(audits.some(x => x.action === 'enterprise-knowledge.index-build' && x.status === 'success'));
  assert.ok(audits.some(x => x.status === 'failed'));
  h.persist('B20-index-reference.json', { enterpriseId: a.id, samples, inactiveTestDocumentId: doc.id });
  pass('relogin-current-source-retrieval-original-success-and-denial-audit-CID');
} catch (error) { failure = { stage, reason: String(error.message).split('\n')[0].slice(0, 180) }; }
const result = { status: failure ? 'FAIL' : 'PASS', ...failure, checks, requests: h.requests, cleanup, samples, reusedCoreEvidence,
  modelRequests: 0, sourceBodiesRemainOriginalOwner: true, vectors: 'NOT_IMPLEMENTED' };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-index-http.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, ...failure, checks: checks.length, requests: h.requests.length, modelRequests: 0 }));
if (failure) process.exitCode = 1;
