// Root-only synthetic record fixture. No role/function grants are changed.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs'), h = await createB9TestHttp();
await h.login(0); await h.login(2);
const enterpriseId = h.fixture.enterprises[0].id, memberId = h.actor(2).id;
const file = resolve(h.directory, 'B10-assigned-source-fixture.json');
let ref = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
if (!ref) {
  const template = (await h.client(0, 'fixture_template', '/client/plugins/ai-itrade/marketing-tasks/f2efae22-c5cf-493e-96e1-b225222e0556?enterpriseId=' + enterpriseId, 200)).data;
  const record = (await h.client(0, 'fixture_create', '/client/plugins/ai-itrade/marketing-tasks', 201, { method: 'POST', body: {
    enterpriseId, step: 1, draft: { ...template.draft, product: 'B10 explicit assignment synthetic fixture' },
  } })).data;
  ref = { recordId: record.id, enterpriseId, memberId, createdBy: h.actor(0).id, assigned: false };
  h.persist('B10-assigned-source-fixture.json', ref);
}
assert.equal(ref.enterpriseId, enterpriseId); assert.equal(ref.memberId, memberId);
const path = '/client/plugins/ai-itrade/marketing-tasks/' + ref.recordId + '?enterpriseId=' + enterpriseId;
if (!ref.assigned) {
  await h.client(2, 'before_explicit_assignment', path, 403);
  const result = await h.sql(`INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at)
    SELECT r.project_id,r.enterprise_id,r.id,$3,CURRENT_TIMESTAMP FROM ai_itrade_scoped_record r
    JOIN ai_itrade_enterprise e ON e.id=r.enterprise_id AND e.project_id=r.project_id
    JOIN client_workspace_membership m ON m.workspace_id=e.workspace_id AND m.member_id=$3
    WHERE r.id=$1 AND r.project_id=$2 AND r.enterprise_id=$4 AND r.owner_member_id=$5 AND r.kind='marketing-task'
      AND r.status='active' AND r.synthetic=true AND e.status='active' AND e.synthetic=true
      AND m.status='active' AND m.deleted_at IS NULL AND m.disabled_at IS NULL AND m.removed_at IS NULL
    ON CONFLICT DO NOTHING RETURNING record_id`, [ref.recordId,h.projectId,memberId,enterpriseId,ref.createdBy]);
  assert.equal(result.rowCount, 1); ref.assigned = true; h.persist('B10-assigned-source-fixture.json', ref);
}
await h.client(2, 'after_explicit_assignment', path, 200);
console.log(JSON.stringify({ status: 'PASS', syntheticRecordId: ref.recordId, before: 403, after: 200, roleAndFunctionGrantsChanged: false, newModelCalls: 0 }));
