// Root-only live shared-source transitions and isolated fault injection. No provider calls.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { withTestDatabase } from './test-database.mjs';
import { temporaryAuditFault } from './b11-publication-acceptance/temporary.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], stamp = 'b20life-' + randomUUID().slice(0, 8);
const base = '/client/plugins/ai-itrade/knowledge-index', share = '/client/plugins/ai-itrade/knowledge-sharing';
const kb = '/client/plugins/ai-itrade/enterprise-knowledge', qs = '?enterpriseId=' + a.id, checks = [], cleanup = [];
let stage = 'ready', seq = 0, failure, fault, customCleanup;
const pass = name => checks.push({ name, status: 'PASS' });
const get = async (path, actor = 0, status = 200) => (await h.client(actor, 'life_get_' + (++seq), path, status)).data;
const post = async (path, body, actor = 0, status = 201) => (await h.client(actor, 'life_post_' + (++seq), path, status,
  { method: 'POST', body: { enterpriseId: a.id, ...body } })).data;
const body = (source, expectedIndexVersion, key) => ({ source, expectedIndexVersion, requestKey: stamp + key });
async function publish(doc, revision, label) {
  let r = await post(share + '/requests', { documentId: doc.id, sourceRevision: revision, purpose: 'B20 synthetic index source ' + label,
    idempotencyKey: stamp + label });
  await post(share + '/requests/' + r.id + '/decision', { expectedRevision: r.revision, decision: 'approve', reason: 'Synthetic self-review rejected.' }, 0, 403);
  r = await post(share + '/requests/' + r.id + '/decision', { expectedRevision: r.revision, decision: 'approve', reason: 'Independent synthetic account checks exact version.' }, 1);
  return post(share + '/requests/' + r.id + '/publish', { expectedRevision: r.revision, idempotencyKey: stamp + label + '-pub' });
}
try {
  for (const actor of [0, 1, 2]) await h.login(actor);
  stage = 'shared-published-version';
  let doc = await post(kb + '/documents', { documentCode: stamp, title: 'B20 合成共享分块资料',
    content: 'SYNTHETIC solar battery warranty lasts ten years. Delivery requires human verification. No real market or compliance conclusion.' });
  const p1 = await publish(doc, 1, '-v1');
  const s1 = { kind: 'shared', documentId: doc.id, sourceRevision: 1, publicationId: p1.publication.id };
  const i1 = await post(base + '/builds', body(s1, null, '-index-v1'));
  assert.equal(i1.state, 'ready');
  const chunks = await get(base + '/indexes/' + i1.id + '/chunks' + qs, 2);
  assert.ok(chunks.items.length); assert.equal((await get(base + '/indexes/' + i1.id + qs, 2)).capabilities.rebuild, false);
  const q = '&query=solar%20battery';
  assert.ok((await get(base + '/search' + qs + q, 2)).items.some(x => x.indexId === i1.id));
  const original = doc.content;
  doc = await h.client(0, 'life_new_private_draft', kb + '/documents/' + doc.id, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedUpdatedAt: doc.updatedAt, content: original + '\nPRIVATE new draft: warranty is awaiting additional verification.' } }).then(r => r.data);
  const exact = await get(base + '/indexes/' + i1.id + '/chunks/' + chunks.items[0].id + qs, 2);
  assert.equal(exact.content, original.slice(exact.start, exact.end)); assert.ok(!exact.content.includes('PRIVATE'));
  pass('query-only-actual-shared-index-with-independent-approval-private-draft-does-not-change-published-source');
  stage = 'replace-withdraw';
  const p2 = await publish(doc, 2, '-v2');
  await get(base + '/indexes/' + i1.id + qs, 2, 404);
  assert.ok((await get(base + '/search' + qs + q, 2)).items.every(x => x.indexId !== i1.id));
  const s2 = { kind: 'shared', documentId: doc.id, sourceRevision: 2, publicationId: p2.publication.id };
  const i2 = await post(base + '/builds', body(s2, null, '-index-v2'));
  const r2 = await get(share + '/requests/' + p2.id + qs);
  await post(share + '/requests/' + p2.id + '/withdraw', { expectedRevision: r2.revision, reason: 'Synthetic B20 acceptance withdrawal', idempotencyKey: stamp + '-withdraw' });
  await get(base + '/indexes/' + i2.id + qs, 2, 404);
  assert.ok((await get(base + '/search' + qs + q, 2)).items.every(x => ![i1.id, i2.id].includes(x.indexId)));
  pass('actual-publication-replacement-and-withdrawal-reject-old-index-fragments-and-current-search');
  stage = 'audit-and-chunk-failure';
  const reference = JSON.parse(readFileSync(resolve(h.directory, 'B20-index-reference.json'), 'utf8')).samples[0];
  let candidate = (await get(base + '/sources' + qs + '&pageSize=100')).items.find(x => x.source.documentId === reference.source.source.documentId && x.source.kind === 'private');
  const auditKey = stamp + '-audit-denied', name = 'life_audit_fault', cid = h.invocation + '_' + name;
  fault = temporaryAuditFault(withTestDatabase, [cid], cleanup); await fault.install();
  await h.client(0, name, base + '/builds', 503, { method: 'POST', body: { enterpriseId: a.id, source: candidate.source,
    expectedIndexVersion: candidate.latestIndexVersion, requestKey: auditKey } });
  await fault.remove(); fault = null;
  assert.equal((await h.sql('SELECT id FROM ai_itrade_knowledge_index WHERE request_key=$1 AND actor_member_id=$2', [auditKey, h.actor(0).id])).rowCount, 0);
  const table = 'ai_itrade_knowledge_index_chunk', fn = 'b20_chunk_' + randomUUID().replaceAll('-', '').slice(0, 20), failKey = stamp + '-chunk-failed';
  assert.match(fn, /^[a-z][a-z0-9_]+$/);
  const args = [h.projectId, a.id, h.actor(0).id, failKey]; assert.ok(args.every(x => /^[A-Za-z0-9_.:-]{1,128}$/.test(x)));
  const identity = async () => (await h.sql(`SELECT p.oid::text AS oid,pg_get_functiondef(p.oid) AS definition FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=$1`, [fn])).rows;
  assert.equal((await identity()).length, 0);
  const row = { name: 'scoped-chunk-insert-fault', status: 'CLEANUP_REQUIRED' }; cleanup.push(row);
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF EXISTS (SELECT 1 FROM public.ai_itrade_knowledge_index i WHERE i.id=NEW.index_id AND i.project_id=TG_ARGV[0]
      AND i.enterprise_id=TG_ARGV[1] AND i.actor_member_id=TG_ARGV[2] AND i.request_key=TG_ARGV[3]) THEN
      RAISE EXCEPTION 'B20 scoped chunk write failure'; END IF; RETURN NEW; END $$`);
  const [created] = await identity(), hash = createHash('sha256').update(created.definition).digest('hex');
  customCleanup = async () => {
    const [same] = await identity(); assert.equal(same.oid, created.oid); assert.equal(createHash('sha256').update(same.definition).digest('hex'), hash);
    await h.sql(`DROP TRIGGER ${fn} ON public.${table}`); await h.sql(`DROP FUNCTION public.${fn}()`); row.status = 'REMOVED_EXACT';
  };
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.${table} FOR EACH ROW EXECUTE FUNCTION public.${fn}(${args.map(x => "'" + x + "'").join(',')})`);
  await post(base + '/builds', { source: candidate.source, expectedIndexVersion: candidate.latestIndexVersion, requestKey: failKey }, 0, 503);
  await customCleanup(); customCleanup = null;
  const failed = (await h.sql('SELECT id::text,state,index_version,active FROM ai_itrade_knowledge_index WHERE request_key=$1 AND actor_member_id=$2', [failKey, h.actor(0).id])).rows[0];
  assert.equal(failed.state, 'failed'); assert.equal(failed.active, false);
  assert.equal((await h.sql('SELECT id FROM ai_itrade_knowledge_index_chunk WHERE index_id=$1::uuid', [failed.id])).rowCount, 0);
  assert.ok((await get(base + '/search' + qs + '&query=' + encodeURIComponent(reference.query))).items.some(x => x.indexId === reference.index.id));
  candidate = (await get(base + '/sources' + qs + '&pageSize=100')).items.find(x => x.source.documentId === reference.source.source.documentId && x.source.kind === 'private');
  assert.equal(candidate.latestIndexVersion, failed.index_version);
  const recovered = await post(base + '/builds', body(candidate.source, candidate.latestIndexVersion, '-recovered'));
  assert.equal(recovered.state, 'ready'); assert.equal(recovered.indexVersion, failed.index_version + 1);
  assert.equal((await get(base + '/indexes/' + reference.index.id + qs)).active, false);
  pass('actual-audit-rollback-chunk-write-failure-zero-partial-chunks-old-index-retained-recovery-CAS-switch');
  stage = 'current-membership';
  const marker = new Date().toISOString();
  assert.equal((await h.sql(`UPDATE client_workspace_membership SET disabled_at=$3::timestamp
    WHERE workspace_id=$1 AND member_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL`, [a.workspaceId, h.actor(2).id, marker])).rowCount, 1);
  try { await get(base + '/sources' + qs, 2, 403); await get(base + '/indexes' + qs, 2, 403); }
  finally {
    assert.equal((await h.sql(`UPDATE client_workspace_membership SET disabled_at=NULL WHERE workspace_id=$1 AND member_id=$2
      AND disabled_at=$3::timestamp AND status='active' AND deleted_at IS NULL AND removed_at IS NULL`, [a.workspaceId, h.actor(2).id, marker])).rowCount, 1);
    cleanup.push({ name: 'exact-active-membership-pretest', status: 'RESTORED_EXACT_PRETEST' });
  }
  await get(base + '/sources' + qs, 2);
  pass('same-session-current-member-disabling-rejects-and-exact-temporary-state-is-restored');
} catch (error) { failure = { stage, reason: String(error.message).split('\n')[0].slice(0, 200) }; }
finally { try { await fault?.remove(); await customCleanup?.(); } catch { failure = { stage: 'cleanup', reason: 'EXACT_CLEANUP_FAILED' }; } }
const result = { status: failure ? 'FAIL' : 'PASS', ...failure, checks, requests: h.requests, cleanup, modelRequests: 0 };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-index-lifecycle-http.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, ...failure, checks: checks.length, requests: h.requests.length, modelRequests: 0 }));
if (failure) process.exitCode = 1;
