// Root-only original sharing/build owners, synthetic exact saved PDF. No model execution.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), file = resolve(h.root, '.artifacts/itrade-test/B21-shared-source-intent.json');
assert.equal(existsSync(file), false, 'Inspect prior original sharing intent before any recovery');
const refPath = resolve(h.root, '.artifacts/itrade-test/B21-reference.json'), ref = JSON.parse(readFileSync(refPath, 'utf8'));
const a = h.fixture.enterprises[0], pdf = ref.indexes.find(i => i.source.kind === 'private' && i.title.includes('PDF')); assert.ok(pdf);
await h.login(0); await h.login(1); await h.login(2); assert.notEqual(h.actor(0).id, h.actor(1).id);
const stamp = 'b21-shared-' + randomUUID(), base = '/client/plugins/ai-itrade/knowledge-sharing';
const write = value => writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
let step = 'prepared', sequence = 0;
const post = (actor, path, body) => h.client(actor, 'b21_share_' + (++sequence), path, 201,
  { method: 'POST', body: { enterpriseId: a.id, ...body } }).then(r => r.data);
const intent = { source: pdf.source, key: stamp, state: step, independentSyntheticIdentity: true, newModelRequests: 0 };
write(intent);
const request = await post(0, base + '/requests', { documentId: pdf.source.documentId, sourceRevision: pdf.source.sourceRevision,
  purpose: 'B21 synthetic exact PDF chunk retrieval question', idempotencyKey: stamp });
intent.requestId = request.id; intent.state = 'request-saved'; write(intent);
const decided = await post(1, base + '/requests/' + request.id + '/decision', { expectedRevision: request.revision,
  decision: 'approve', reason: 'Separate synthetic reviewer checked exact saved PDF version, no real-person acceptance claim.' });
const published = await post(0, base + '/requests/' + request.id + '/publish', { expectedRevision: decided.revision, idempotencyKey: stamp + '-publish' });
intent.publicationId = published.publication.id; intent.state = 'published'; write(intent);
const shared = { ...pdf.source, kind: 'shared', publicationId: published.publication.id };
const index = await post(0, '/client/plugins/ai-itrade/knowledge-index/builds', { source: shared, expectedIndexVersion: null, requestKey: stamp + '-index' });
assert.equal(index.state, 'ready');
const queryOnly = await h.client(2, 'b21_share_query_only', '/client/plugins/ai-itrade/indexed-knowledge-questions/indexes?enterpriseId=' + a.id + '&pageSize=100', 200);
assert.ok(queryOnly.data.items.some(i => i.id === index.id));
const permissions = (await h.sql(`SELECT p.code FROM client_workspace_membership m JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
  JOIN client_workspace_permission p ON p.id=g.permission_id AND p.status='active' AND p.deleted_at IS NULL
  WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL
    AND p.code IN ('workspace.knowledge.query','workspace.ai.execute','workspace.ai.read')`, [h.actor(1).id, a.workspaceId])).rows.map(r => r.code);
ref.shared = { requestId: request.id, publicationId: published.publication.id, indexId: index.id, source: shared,
  reviewerActor: 1, reviewerCanExecute: ['workspace.ai.execute', 'workspace.ai.read', 'workspace.knowledge.query'].every(p => permissions.includes(p)) };
ref.privatePdf = { indexId: pdf.id, source: pdf.source };
writeFileSync(refPath, JSON.stringify(ref, null, 2), { mode: 0o600 });
intent.indexId = index.id; intent.state = 'COMPLETE'; write(intent);
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B21-shared-source.json'), JSON.stringify({ status: 'PASS', requests: h.requests,
  reference: ref.shared, distinctSyntheticIdentities: true, humanIndependentReviewClaim: false, newModelRequests: 0 }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', indexId: index.id, reviewerCanExecute: ref.shared.reviewerCanExecute, newModelRequests: 0 }));
