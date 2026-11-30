// Root-only live adapter. No private loading or external work on import.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
export async function assertOwnership() {
  return withTestDatabase(async (db, _identity, _values, owner) => {
    const rows = (await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL")).rows;
    assert.equal(rows.length, 1);
    return { instanceId: owner.instanceId, repository: root, projectId: rows[0].id, namespace: 'ai-itrade:test' };
  });
}
export async function loadContext({ ownership }) {
  assert.deepEqual(await assertOwnership(), ownership);
  const h = await createB16RootHttp(), refs = JSON.parse(readFileSync(resolve(directory, 'B16-client-refs.json'), 'utf8'));
  for (const k of ['instanceId', 'repository', 'projectId', 'namespace']) assert.equal(refs[k], ownership[k]);
  return { evidenceMode: 'LIVE_HTTP', sourceRoot: root, selectedCore: ['admin-core'],
    fixture: { ...h.fixture, marketing: { approve: refs.marketing.approve, return: refs.marketing.return },
      knowledge: { approve: { id: refs.knowledge.approve.id }, return: { id: refs.knowledge.return.id } } },
    http: h.http, persist: result => h.persist('B16-D-admin-core.json', { ...result, transportCalls: h.calls }),
  };
}
