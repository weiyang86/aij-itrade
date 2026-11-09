import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import * as sdk from '../../packages/sdk/dist/index.mjs';
const path = resolve('apps/web/app/components/client-document-generation-access.ts'), out = {};
const code = ts.transpileModule(readFileSync(path, 'utf8'), { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const local = createRequire(path);
new Function('require', 'exports', code)(name => name === '@aij/sdk' ? sdk : local(name), out);
const { createDocumentGenerationAccess } = out;
const agentId = '22222222-2222-4222-8222-222222222222';
function fixture(execute = false) {
  const permissions = ['workspace.documents.read', 'workspace.documents.manage', 'workspace.ai.read', 'workspace.ai.assets.read', ...(execute ? ['workspace.ai.execute'] : [])].sort();
  const identity = { memberId: 'member-a', workspaceId: 'space-a', roleId: 'role-a', roleCode: 'OWNER', sessionGeneration: 'a'.repeat(64), permissions, validationKey: JSON.stringify(['role-a', 'OWNER', permissions]) };
  const f = { permissions, calls: [], hook: null,
    agent: { id: agentId, name: 'Current original Agent', revision: 2, enabled: true, inputFields: ['source', 'instruction'], outputFormat: 'text', modelCode: 'text-model', modelRevision: 3, catalogVersion: 7 },
    publication: { agentId, revision: 2, publishedRevision: 2, publicationVersion: 4, published: true, dependencyReadiness: { ready: true, reason: 'ready' } },
    models: { catalogVersion: 7, items: [{ code: 'text-model', name: 'Current model', revision: 3, capability: 'text' }] },
    versions: { items: [{ id: 'original-version-2', agentId, revision: 2, modelCode: 'text-model', modelRevision: 3, catalogVersion: 7 }], nextCursor: null } };
  const ref = { agentId, agentRevision: 2, agentVersionId: 'original-version-2', agentPublicationEpoch: 4, modelCode: 'text-model', modelRevision: 3, catalogVersion: 7 };
  const request = async (route, options = {}) => {
    f.calls.push({ route, method: options.method ?? 'GET' }); assert.ok(options.signal instanceof AbortSignal);
    if (f.hook) await f.hook(route);
    if (route === '/client/auth/me') return { id: identity.memberId };
    if (route === '/client/workspaces/context') return { ...identity, permissions: f.permissions };
    if (route.endsWith('/publication')) return structuredClone(f.publication);
    if (route.endsWith('/model-options')) return structuredClone(f.models);
    if (route.endsWith('/versions?limit=1')) return structuredClone(f.versions);
    assert.equal(route, '/client/ai/personal-agents/' + agentId); return structuredClone(f.agent);
  };
  const access = createDocumentGenerationAccess({ request, peekAuth: () => identity, peekSaved: () => null, onScopeRejected: () => {} });
  f.inspect = () => access.assets.inspect({ memberId: identity.memberId, workspaceId: identity.workspaceId }, agentId, new AbortController().signal, ref);
  return f;
}
test('current pinned application reads metadata without execute permission or a new execution preview', async () => {
  for (const execute of [false, true]) {
    const f = fixture(execute), result = await f.inspect(); assert.equal(result.availability, 'ready');
    assert.ok(f.calls.every(c => c.method === 'GET' && !c.route.includes('run-preview') && !c.route.includes('document-generations')));
    assert.ok(f.calls.some(c => c.route.endsWith('/versions?limit=1')));
  }
});
test('original read adapter rejects every changed publication/version/model pin', async t => {
  const mutations = {
    unpublished: f => { f.publication.published = false; f.publication.publishedRevision = null; f.publication.publicationVersion++; },
    republishedEpoch: f => { f.publication.publicationVersion += 2; },
    disabled: f => { f.agent.enabled = false; },
    incompatible: f => { f.agent.inputFields = ['text']; },
    revision: f => { f.agent.revision++; },
    modelCode: f => { f.agent.modelCode = 'another-model'; },
    modelRevision: f => { f.agent.modelRevision++; },
    catalog: f => { f.models.catalogVersion++; },
    modelOptionRevision: f => { f.models.items[0].revision++; },
    versionId: f => { f.versions.items[0].id = 'another-version'; },
    versionOwner: f => { f.versions.items[0].agentId = '33333333-3333-4333-8333-333333333333'; },
    versionRevision: f => { f.versions.items[0].revision++; },
    versionCatalog: f => { f.versions.items[0].catalogVersion++; },
    versionModel: f => { f.versions.items[0].modelCode = 'another-model'; },
    missingVersion: f => { f.versions.items = []; }
  };
  for (const [name, mutate] of Object.entries(mutations)) await t.test(name, async () => { const f = fixture(); mutate(f); await assert.rejects(f.inspect(), error => error.status === 409); });
});
test('late current permission loss after immutable version read is rejected by original Auth owner', async () => {
  const f = fixture(); f.hook = async route => { if (route.endsWith('/versions?limit=1')) f.permissions = []; };
  await assert.rejects(f.inspect(), error => error.status === 403);
});
