// Root-only actual original API/PG/public SDK/production UI and native driver.
import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as sdk from '../../packages/sdk/dist/index.mjs';
import { createWorkflowRuntimeFixture } from './personal-workflow-runtime-fixture.mjs';
import { prepareW21UiHost } from './w21-ui-host.mjs';
import { runGenerationApplicationScenarios, GENERATION_APPLICATION_SCENARIO_GROUPS } from './client-document-generation-application-scenarios.mjs';
import { createProductionGenerationDriver } from './generation-application-production-driver.mjs';

test('AF237 six actual business groups with original save unknown/CAS and real native DOM/RAM cleanup', { timeout: 3600000 }, async () => {
  assert.equal(process.env.AIJ_AF237_ROOT_ACCEPTANCE, 'true');
  const artifact = process.env.AIJ_AF237_ROOT_ARTIFACT; assert.match(artifact, /W26\/AF237-live-[A-Za-z0-9]+$/);
  let f, host, driver, storage, failure, phase = 'SETUP';
  const diagnostic = process.env.AIJ_AF237_DIAGNOSTIC_GROUP;
  const targetedExplicitAck = process.env.AIJ_AF239_EXPLICIT_UNKNOWN_ACK === 'true';
  if (diagnostic) assert.ok(['unknown', 'privacy', 'save-recovery-and-cas'].includes(diagnostic));
  const proof = { task: 'AF-237', status: 'RUNNING', mode: diagnostic ? 'DIAGNOSTIC_ONLY' : 'FULL', groups: [], ownerAcceptance: 'PENDING', model: 'COUNTED_SYNTHETIC_LOOPBACK_ONLY' };
  const save = () => writeFile(join(artifact, 'proof.json'), JSON.stringify({ ...proof, phase }, null, 2), { mode: 0o600 });
  try {
    host = await prepareW21UiHost('AF-237', artifact);
    f = await createWorkflowRuntimeFixture('AF-237', { testBrowserOrigin: host.origin, storageEnabled: true, documentExport: { approvedImage: 'sha256:b2322ac98afa484dd6722fc3e19775fca9c0bc8e360e9843b9dd0da663a602c1', dockerCliPath: '/usr/local/bin/docker' } });
    host.attach(f.baseUrl.replace(/\/api$/, ''));
    storage = f.app.get(f.requireApi('files/local-storage.adapter.js').LocalStorageAdapter);
    await f.request('PATCH', 'client/ai/personal-agents/' + f.agent.id, { body: { ...f.content, expectedRevision: 1, inputFields: ['source', 'instruction'] } }); await f.mutateAgent('publish');
    const raw = sdk.createClientApi(() => f.baseUrl), request = (path, options = {}) => raw(path, { ...options, headers: { ...Object.fromEntries(new Headers(options.headers)), cookie: f.cookies[0], origin: host.origin, connection: 'close' } });
    const documents = sdk.createPersonalDocumentsClient(request), sections = sdk.createPersonalDocumentSectionsClient(request);
    const boundary = await documents.create(f.workspace, { code: 'af237-sdk-boundary', name: 'AF237 original composer limits', body: '# Keep\nHeader\n## Final\nTail' });
    const index = await sections.get(f.workspace, boundary.id, boundary.revision);
    const compose = (sectionId, replacement) => sdk.composePersonalDocumentSectionDraft({ document: boundary, index, sectionId, replacement });
    await assert.rejects(compose(index.sections[0].id, 'WORKFLOW_SYNTHETIC_OUTPUT'));
    await assert.rejects(compose(index.sections.at(-1).id, '\u0000'));
    await assert.rejects(compose(index.sections.at(-1).id, '\ud800'));
    const remaining = 65536 - new TextEncoder().encode(boundary.body.slice(0, index.sections.at(-1).start)).length;
    const replacement = '界'.repeat(Math.floor(remaining / 3)) + 'x'.repeat(remaining % 3);
    assert.ok(replacement.length < 64000);
    assert.equal(new TextEncoder().encode((await compose(index.sections.at(-1).id, replacement)).body).length, 65536);
    await assert.rejects(compose(index.sections.at(-1).id, replacement + 'x'));
    assert.equal((await documents.get(f.workspace, boundary.id)).revision, 1); proof.originalPublicComposerRefusals = 'PASS_MIDDLE_NO_NEWLINE_INVALID_OUTPUT_UNICODE_UTF8_LIMIT';
    await host.startWeb();
    driver = await createProductionGenerationDriver({ f, host, documents, exports: sdk.createPersonalDocumentExportsClient(request), artifact });
    const originalStep = driver.step;
    driver.step = async (name, execute) => { phase = name; await save(); await originalStep(name, execute); proof.groups.push(name); await save(); };
    if (diagnostic) {
      const group = GENERATION_APPLICATION_SCENARIO_GROUPS.find(g => g.name === diagnostic);
      await driver.step(group.name, () => group.run(driver));
      if (diagnostic === 'unknown' && targetedExplicitAck) {
        // Targeted AF239 repair proof only. The frozen six-group oracle above is
        // unchanged; this extra real UI action never runs in FULL acceptance.
        const before = await driver.observe(); assert.equal(before.view.recovery, true);
        await driver.act('ack-save'); const after = await driver.observe();
        assert.equal(after.view.recovery, false); assert.deepEqual(after.counts, before.counts);
        assert.deepEqual(after.document, before.document); proof.targetedOriginalReadThenExplicitAckWithoutReplay = true;
      }
      proof.status = 'DIAGNOSTIC_ONLY_PASS';
    } else {
      const groups = await runGenerationApplicationScenarios(driver); assert.deepEqual(groups, ['success', 'same', 'stale', 'unknown', 'privacy', 'save-recovery-and-cas']);
      proof.status = 'PASS';
    }
    proof.acceptanceId = f.lease.id; await save();
  } catch (error) {
    failure = error; proof.status = 'FAIL';
    await writeFile(join(artifact, 'failure.json'), JSON.stringify({ phase, message: error.message, stack: String(error.stack).split('\n').slice(0, 10) }, null, 2), { mode: 0o600 });
  } finally {
    const failures = [];
    for (const close of [() => driver?.close(), () => host?.close()]) try { await close(); } catch (e) { failures.push({ owner: 'UI_HOST', message: e.message }); }
    let resources;
    if (f) try {
      if (storage) for (const item of await f.prisma.fileAsset.findMany({ where: { workspaceId: { in: f.workspaces.map(w => w.id) } }, select: { objectKey: true } })) if (await storage.exists(item.objectKey)) await storage.remove(item.objectKey);
      const result = await f.close(); resources = Object.fromEntries(['applicationPools', 'ownedSockets', 'providerClosed', 'environmentRestored'].map(k => [k, result[k]]));
      assert.deepEqual(resources, { applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
    } catch (e) { failures.push({ owner: 'FIXTURE', message: e.message }); }
    await writeFile(join(artifact, 'closed.json'), JSON.stringify({ status: failures.length ? 'CLEANUP_FAILED' : 'CLOSED', resources, failures }, null, 2));
    if (failures.length) failure = Error('AF237_MEASURED_CLEANUP_FAILED'); await save();
  }
  if (failure) throw Error('AF237_ACTUAL_FAILED_AT_' + phase + ': ' + artifact);
});
