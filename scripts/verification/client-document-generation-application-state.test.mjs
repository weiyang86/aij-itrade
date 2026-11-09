// Real original controller, public generation client and public pure composer; no server/DB/browser evidence.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import * as sdk from '../../packages/sdk/dist/index.mjs';
import { createDocumentGenerationController } from '../../apps/web/app/components/client-document-generation-state.mjs';
import { createDocumentGenerationJournal, personalJournalKey } from '../../apps/web/app/components/client-personal-agent-request-journal.mjs';

const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
const clone = value => structuredClone(value);
const id = '11111111-1111-4111-8111-111111111111', agentId = '22222222-2222-4222-8222-222222222222';
const at = '2026-11-09T00:00:00.000Z', end = '2026-11-09T01:00:00.000Z', start = Date.parse(at);
const READ = ['workspace.documents.read', 'workspace.ai.read', 'workspace.ai.assets.read'];
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const METHODS = ['compareResult', 'requestApplyConfirmation', 'applyComparedResult'];

function fixture(t, options = {}) {
  const f = { time: start, active: true, blocked: false, calls: [], modes: [], proposals: [], compositions: [], rejects: [],
    loads: 0, binds: 0, acks: 0, sends: 0, suspends: 0, hooks: {},
    auth: { memberId: 'member-1', workspaceId: 'workspace-1', roleId: 'role-1', roleCode: 'owner', sessionGeneration: 'a'.repeat(64),
      permissions: [...READ, ...(options.readOnly ? [] : ['workspace.documents.manage'])].sort(), validationKey: 'validated-1' } };
  const prefix = options.prefix ?? '', section = options.body ?? '# One\r\nOriginal 😀e\u0301.\r\n', suffix = options.suffix ?? '';
  const body = prefix + section + suffix, sectionId = prefix ? 'section-1' : 'section-0';
  const sections = [];
  if (prefix) sections.push({ id: 'section-0', index: 0, title: 'Earlier', level: 1, start: 0, end: prefix.length });
  sections.push({ id: sectionId, index: sections.length, title: 'One', level: 1, start: prefix.length, end: prefix.length + section.length });
  if (suffix) sections.push({ id: `section-${sections.length}`, index: sections.length, title: 'End', level: 1, start: prefix.length + section.length, end: body.length });
  f.saved = { pin: { ...clone(f.auth), documentId: id, revision: 3, bodySha256: sha(body), sectionId, start: prefix.length, end: prefix.length + section.length, sectionSha256: sha(section) },
    document: { id, code: 'my-document', name: '文档', revision: 3, createdAt: at, updatedAt: at, body },
    index: { format: 'aij-plain-sections-v1', documentId: id, revision: 3, bodySha256: sha(body), bodyLength: body.length, bodyByteLength: Buffer.byteLength(body), sections } };
  const p = f.saved.pin;
  f.origin = { format: 'aij-document-generation-v1', document: { format: 'aij-document-section-source-v1', indexFormat: 'aij-plain-sections-v1',
    documentId: id, revision: 3, bodySha256: p.bodySha256, sectionId, start: p.start, end: p.end, sectionSha256: p.sectionSha256 },
    agentId, agentVersionId: 'version-2', agentRevision: 2, agentPublicationEpoch: 4, catalogVersion: 7, modelCode: 'text-model', modelRevision: 3,
    instructionSha256: sha('original instruction'), inputSha256: sha('original input'), maximumEstimatedCostNanos: '99' };
  f.run = { origin: clone(f.origin), run: { id: 'run-1', agentCode: `personal:${agentId}`, status: 'succeeded', output: options.output ?? '  新的😀e\u0301正文\r\n ',
    failureCode: null, estimatedCostNanos: '99', budgetStatus: 'settled', imageAssetId: null, createdAt: at, expiresAt: end } };
  f.entry = { memberId: f.auth.memberId, workspaceId: f.auth.workspaceId, agentId, revision: 2, key: 'original_key_1', digest: sha('original request'),
    runId: 'run-1', status: 'succeeded', family: 'document-generation', origin: clone(f.origin), attempted: true };
  const listeners = new Set(); f.notify = () => { for (const fn of listeners) fn(); };
  f.scope = { active: () => f.active, peekAuth: () => f.auth, peekSaved: () => f.saved,
    async verifySource(pin, mode, signal) {
      assert.ok(signal instanceof AbortSignal); assert.deepEqual(pin, f.saved.pin); f.modes.push(mode);
      return f.hooks.verify ? f.hooks.verify(mode, signal) : clone(f.saved);
    },
    async verifyRecovery() { return clone(f.auth); },
    onScopeRejected(status) { f.rejects.push(status); if (f.hooks.rejected) f.hooks.rejected(status); else f.c.setContext(null); } };
  f.api = sdk.createPersonalDocumentGenerationClient(async (path, input) => {
    assert.ok(input.signal instanceof AbortSignal); assert.equal(input.method, 'GET'); f.calls.push(path);
    if (path.includes('/document-generation-requests/')) {
      const r = f.run.run;
      return { origin: clone(f.origin), documentCurrent: true, request: { id: r.id, agentCode: r.agentCode, status: r.status, budgetStatus: r.budgetStatus,
        createdAt: r.createdAt, expiresAt: r.expiresAt, contentAvailable: true } };
    }
    assert.equal(path, '/client/ai/document-generation-runs/run-1');
    return f.hooks.read ? f.hooks.read(input.signal) : clone(f.run);
  });
  f.journal = { getSnapshot: () => f.entry, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    async load(_owner, signal) { f.loads++; assert.ok(signal instanceof AbortSignal); return f.hooks.load ? f.hooks.load(signal) : clone(f.entry); },
    async bind(expected, metadata) { f.binds++; assert.equal(expected.key, f.entry.key); assert.equal(metadata.runId, 'run-1'); return clone(f.entry); },
    async submitOnce() { f.sends++; assert.fail('application must never submit'); },
    async acknowledgeTerminal() { f.acks++; assert.fail('application must never acknowledge'); }, suspend() { f.suspends++; } };
  f.application = { gate: () => ({ blocked: f.blocked, reason: f.blocked ? 'original external lock' : '' }),
    async composeDraft(input) { f.compositions.push(input); return f.hooks.compose ? f.hooks.compose(input) : sdk.composePersonalDocumentSectionDraft(input); },
    onDraftReady(proposal) { f.proposals.push(proposal); return f.hooks.parent ? f.hooks.parent(proposal) : true; } };
  f.assetChecks = [];
  f.assets = { async inspect(owner, id, signal, expected) {
    assert.ok(signal instanceof AbortSignal); assert.equal(owner.memberId, f.auth.memberId); assert.equal(id, agentId); assert.deepEqual(expected, f.origin);
    f.assetChecks.push(clone(expected));
    return f.hooks.assets ? f.hooks.assets() : { agent: { id: agentId, revision: f.origin.agentRevision, name: 'Original current Agent' }, availability: 'ready' };
  } };
  f.bindings = () => ({ scope: f.scope, assets: f.assets, api: f.api, journal: f.journal, ...(options.absent ? {} : { application: f.application }) });
  f.c = createDocumentGenerationController({ ...f.bindings(), now: () => f.time, timeoutMs: options.timeoutMs ?? 200 });
  f.c.setContext('original-context');
  f.ready = async () => { await f.c.recover(); await f.c.readResult(); assert.equal(f.c.getSnapshot().run?.run.output, f.run.run.output); };
  f.stage = async method => {
    await f.ready();
    if (method !== 'compareResult') { await f.c.compareResult(); assert.ok(f.c.getSnapshot().application); }
    if (method === 'applyComparedResult') { await f.c.requestApplyConfirmation(); assert.equal(f.c.getSnapshot().application.confirmation, true); }
  };
  f.noWrites = () => { assert.equal(f.sends, 0); assert.equal(f.acks, 0); assert.equal(f.binds, 1); assert.ok(f.calls.every(path => !path.endsWith('/preview'))); };
  t.after(() => f.c.dispose()); return f;
}
function cleared(f) {
  const s = f.c.getSnapshot();
  assert.equal(s.contextKey, null); assert.equal(s.source, null); assert.equal(s.run, null); assert.equal(s.application, null);
  assert.equal(s.instruction, ''); assert.equal(s.busy, false); assert.deepEqual(s.allowed, []);
}
function refused(f) { assert.equal(f.c.getSnapshot().application, null); assert.equal(f.proposals.length, 0); f.noWrites(); }

test('every application action rejects an Agent change after the actual held run read', async t => {
  for (const method of METHODS) for (const mutation of ['unpublished', 'revision', 'identity']) await t.test(method + '/' + mutation, async t => {
    const f = fixture(t); await f.stage(method); const gate = deferred(), entered = deferred();
    f.hooks.read = async () => { entered.resolve(); await gate.promise; return clone(f.run); };
    const operation = f.c[method](); await entered.promise;
    f.hooks.assets = () => ({ agent: { id: mutation === 'identity' ? id : agentId, revision: f.origin.agentRevision + (mutation === 'revision' ? 1 : 0), name: 'Current Agent' }, availability: mutation === 'unpublished' ? 'unpublished' : 'ready' });
    gate.resolve(); await operation; refused(f); assert.ok(f.assetChecks.length >= 2);
  });
});

test('explicit read, actual journal load, three guarded reads and pure public composition only hand a draft to the parent', async t => {
  const f = fixture(t, { prefix: '# Keep\r\nexact 😀\r\n' });
  for (let i = 0; i < 3; i++) { f.c.getSnapshot(); f.c.setContext('original-context'); }
  await f.c.compareResult(); await f.c.requestApplyConfirmation(); await f.c.applyComparedResult();
  assert.equal(f.calls.length, 0); assert.equal(f.loads, 0); assert.equal(f.compositions.length, 0);
  await f.ready(); const originalEntry = clone(f.entry), originalSource = clone(f.saved), baseline = f.calls.length;
  f.modes.length = 0;
  await Promise.all([f.c.compareResult(), f.c.compareResult()]);
  const a = f.c.getSnapshot().application;
  assert.equal(a.outputSha256, sha(f.run.run.output)); assert.equal(a.expiresAt, end); assert.equal(a.createdAt, at); assert.equal(a.runId, 'run-1');
  assert.deepEqual(a.origin, f.origin); assert.equal(a.confirmation, false); assert.equal(a.comparison.body, '# Keep\r\nexact 😀\r\n' + f.run.run.output);
  assert.equal(f.c.getSnapshot().recoveryPending, true); assert.equal(f.proposals.length, 0);
  await f.c.requestApplyConfirmation(); f.c.cancelApplyConfirmation();
  assert.equal(f.c.getSnapshot().application.confirmation, false); assert.deepEqual(f.c.getSnapshot().application.comparison, a.comparison);
  await f.c.applyComparedResult(); assert.equal(f.proposals.length, 0);
  await f.c.requestApplyConfirmation(); await Promise.all([f.c.applyComparedResult(), f.c.applyComparedResult()]);
  assert.equal(f.proposals.length, 1); const proposal = f.proposals[0];
  assert.deepEqual(proposal, { ...a.comparison, ...f.auth, runId: a.runId, origin: a.origin, outputSha256: a.outputSha256, expiresAt: a.expiresAt });
  assert.ok(Object.isFrozen(proposal)); assert.equal(f.calls.length - baseline, 4); assert.equal(f.loads, 5);
  assert.deepEqual(f.modes, ['read', 'read', 'apply', 'apply', 'apply', 'apply', 'apply', 'apply']);
  assert.ok(f.compositions.every(input => input.replacement === f.run.run.output));
  assert.deepEqual(f.entry, originalEntry); assert.deepEqual(f.saved, originalSource); cleared(f); f.noWrites();
});

test('same bytes require no application; read-only can compare; absent port preserves original explicit read', async t => {
  const same = fixture(t, { body: 'same😀\r\n', output: 'same😀\r\n' }); await same.ready(); await same.c.compareResult();
  assert.equal(same.c.getSnapshot().application.comparison.changed, false);
  assert.ok(!same.c.getSnapshot().allowed.includes('confirm-application'));
  await same.c.requestApplyConfirmation(); await same.c.applyComparedResult(); assert.equal(same.proposals.length, 0); same.noWrites();
  const reader = fixture(t, { readOnly: true }); await reader.ready(); await reader.c.compareResult();
  assert.ok(reader.c.getSnapshot().application); assert.ok(!reader.c.getSnapshot().allowed.includes('confirm-application'));
  await reader.c.requestApplyConfirmation(); await reader.c.applyComparedResult(); assert.equal(reader.proposals.length, 0); assert.ok(!reader.modes.includes('apply'));
  const absent = fixture(t, { absent: true }); await absent.ready(); await absent.c.compareResult();
  assert.equal(absent.c.getSnapshot().application, null); assert.ok(!absent.c.getSnapshot().allowed.includes('compare-result')); assert.equal(absent.compositions.length, 0);
});

test('the actual original journal loads persisted bytes, preserves its sole key, and rejects corrupted storage behind a safe RAM snapshot', async t => {
  for (const corrupt of [false, true]) await t.test(String(corrupt), async t => {
    const f = fixture(t), bucket = personalJournalKey(f.auth.memberId);
    let persisted = JSON.stringify({ version: 1, entries: [f.entry] }), reads = 0, writes = 0;
    const locks = [], storage = { getItem(key) { assert.equal(key, bucket); reads++; return persisted; }, setItem(key, raw) { assert.equal(key, bucket); writes++; persisted = raw; } };
    f.journal = createDocumentGenerationJournal({ journalStorage: () => storage, withRecoveryLock: async (name, fn) => { locks.push(name); return fn(); },
      makeKey: () => assert.fail('must not allocate a new journal key') });
    f.c.setBindings(f.bindings()); f.c.setContext('actual-journal'); await f.ready();
    assert.equal(f.c.getSnapshot().recoveryPending, true);
    const before = persisted, baselineWrites = writes, baselineReads = reads;
    if (corrupt) persisted = JSON.stringify({ version: 1, entries: [{ ...f.entry, status: 'unknown' }] });
    await f.c.compareResult();
    if (corrupt) { assert.equal(f.c.getSnapshot().application, null); assert.equal(f.proposals.length, 0); }
    else {
      assert.ok(f.c.getSnapshot().application); await f.c.requestApplyConfirmation(); await f.c.applyComparedResult();
      assert.equal(f.proposals.length, 1); assert.equal(persisted, before); cleared(f);
    }
    assert.equal(writes, baselineWrites); assert.ok(reads > baselineReads); assert.ok(locks.length > 1);
    assert.equal(f.sends, 0); assert.equal(f.acks, 0);
  });
});

test('raw output is never repaired: empty/whitespace, controls, surrogates, middle newline and UTF8/UTF16 limits', async t => {
  for (const [name, options] of Object.entries({ empty: { output: '' }, whitespace: { output: ' \t\r\n' }, nul: { output: 'a\0b' }, c1: { output: '\u0085' },
    high: { output: '\ud800' }, low: { output: '\udc00' }, middle: { output: 'without newline', suffix: '# End\nretained\n' },
    utf8: { output: '界'.repeat(21846) }, utf16: { output: 'x'.repeat(64001) } })) await t.test(name, async t => {
      const f = fixture(t, options); await f.c.recover(); await f.c.readResult(); await f.c.compareResult();
      refused(f); assert.equal(f.proposals.length, 0);
      if (f.compositions.length) assert.equal(f.compositions[0].replacement, options.output);
    });
  for (const [name, options] of Object.entries({ raw: { output: ' \t😀e\u0301\r\n' }, middleCRLF: { output: '😀\r\n', suffix: '# End\nkeep\n' },
    utf16: { output: 'x'.repeat(64000) }, utf8: { prefix: 'x'.repeat(1535) + '\n', output: 'x'.repeat(64000) } })) await t.test(name, async t => {
      const f = fixture(t, options); await f.ready(); await f.c.compareResult(); assert.ok(f.c.getSnapshot().application);
      assert.equal(f.c.getSnapshot().application.comparison.body, (options.prefix ?? '') + options.output + (options.suffix ?? '')); f.noWrites();
    });
  const overflow = fixture(t, { prefix: 'x'.repeat(1536) + '\n', output: 'x'.repeat(64000) }); await overflow.ready(); await overflow.c.compareResult(); refused(overflow);
});

test('every auth/source/full document/index value is rechecked in each application operation', async t => {
  const mutations = {
    memberId: s => { s.pin.memberId = 'other-member'; }, workspaceId: s => { s.pin.workspaceId = 'other-workspace'; }, roleId: s => { s.pin.roleId = 'other-role'; },
    roleCode: s => { s.pin.roleCode = 'reader'; }, sessionGeneration: s => { s.pin.sessionGeneration = 'b'.repeat(64); },
    permissions: s => { s.pin.permissions = [...READ]; }, validationKey: s => { s.pin.validationKey = 'other-validation'; },
    documentId: s => { s.pin.documentId = agentId; }, revision: s => { s.pin.revision++; }, bodySha256: s => { s.pin.bodySha256 = sha('other'); },
    sectionId: s => { s.pin.sectionId = 'section-1'; }, start: s => { s.pin.start++; }, end: s => { s.pin.end--; }, sectionSha256: s => { s.pin.sectionSha256 = sha('other'); },
    documentCode: s => { s.document.code = 'other-code'; }, documentName: s => { s.document.name = 'other'; },
    createdAt: s => { s.document.createdAt = '2026-11-08T00:00:00.000Z'; }, updatedAt: s => { s.document.updatedAt = end; },
    body: s => { s.document.body = s.document.body.replace('Original', 'Changed!'); }, indexFormat: s => { s.index.format = 'other'; },
    bodyLength: s => { s.index.bodyLength++; }, bodyByteLength: s => { s.index.bodyByteLength++; },
    title: s => { s.index.sections[0].title = 'other'; }, level: s => { s.index.sections[0].level = 2; }, index: s => { s.index.sections[0].index = 1; }
  };
  for (const method of METHODS) for (const [name, mutate] of Object.entries(mutations)) await t.test(`${method}:${name}`, async t => {
    const f = fixture(t); await f.stage(method); f.hooks.verify = () => { const next = clone(f.saved); mutate(next); return next; };
    await f.c[method](); refused(f);
  });
});

test('each complete origin field and every run envelope field stays pinned to the displayed result', async t => {
  const refPatches = { format: 'other', agentId: '33333333-3333-4333-8333-333333333333', agentVersionId: 'version-3', agentRevision: 3,
    agentPublicationEpoch: 5, catalogVersion: 8, modelCode: 'other-model', modelRevision: 4, instructionSha256: sha('other-instruction'),
    inputSha256: sha('other-input'), maximumEstimatedCostNanos: '100' };
  const docPatches = { format: 'other', indexFormat: 'other', documentId: agentId, revision: 4, bodySha256: sha('other-body'), sectionId: 'section-1', start: 1, end: 2, sectionSha256: sha('other-section') };
  const runPatches = { id: 'other-run', agentCode: 'other-code', status: 'unknown', output: 'silently changed output', failureCode: 'other-failure',
    estimatedCostNanos: '100', budgetStatus: 'reserved', imageAssetId: 'image-1', createdAt: '2026-11-08T00:00:00.000Z', expiresAt: '2026-11-09T02:00:00.000Z' };
  for (const method of METHODS) for (const [kind, patches] of Object.entries({ origin: refPatches, document: docPatches, run: runPatches })) {
    for (const [name, value] of Object.entries(patches)) await t.test(`${method}:${kind}.${name}`, async t => {
      const f = fixture(t); await f.stage(method); f.hooks.read = () => { const next = clone(f.run); (kind === 'document' ? next.origin.document : next[kind])[name] = value; return next; };
      await f.c[method](); refused(f);
    });
  }
});

test('actual load must match every original journal field and safe succeeded binding, never RAM-only or another key', async t => {
  const patches = { memberId: 'other-member', workspaceId: 'other-workspace', agentId: '33333333-3333-4333-8333-333333333333', revision: 3,
    key: 'different_key_1', digest: sha('different-intent'), runId: 'other-run', status: 'unknown', family: 'other', origin: null, attempted: false };
  for (const method of METHODS) for (const [name, value] of Object.entries(patches)) await t.test(`${method}:${name}`, async t => {
    const f = fixture(t); await f.stage(method); f.hooks.load = () => ({ ...clone(f.entry), [name]: value }); await f.c[method](); refused(f);
  });
  for (const status of ['unconfirmed', 'unknown', 'queued', 'running', 'failed', 'missing', 'unbound']) await t.test(status, async t => {
    const f = fixture(t); await f.ready();
    if (status === 'missing') f.entry = null; else if (status === 'unbound') f.entry.runId = null; else f.entry.status = status;
    await f.c.compareResult(); refused(f);
  });
  const f = fixture(t); await f.ready(); f.hooks.load = () => null; await f.c.compareResult(); refused(f);
  const g = fixture(t); await g.ready(); let getters = 0;
  g.hooks.load = () => Object.defineProperty(clone(g.entry), 'digest', { enumerable: true, get() { getters++; return sha('unsafe'); } });
  await g.c.compareResult(); refused(g); assert.equal(getters, 0);
});

test('every awaited application phase fences expiry, external unknown locks and durable entry changes', async t => {
  for (const method of METHODS) for (const phase of ['load', 'verify', 'read', 'compose', 'hash']) for (const mutation of ['expiry', 'gate', 'journal']) {
    await t.test(`${method}:${phase}:${mutation}`, async t => {
      const f = fixture(t); await f.stage(method);
      const mutate = () => { if (mutation === 'expiry') f.time = Date.parse(end); else if (mutation === 'gate') f.blocked = true; else f.entry = { ...f.entry, digest: sha('replaced') }; };
      let restore;
      if (phase === 'hash') {
        const original = crypto.subtle.digest.bind(crypto.subtle); let once = false;
        crypto.subtle.digest = async (...args) => { const result = await original(...args); if (!once) { once = true; mutate(); } return result; };
        restore = () => { crypto.subtle.digest = original; };
      } else f.hooks[phase] = async input => {
        let value;
        if (phase === 'compose') value = await sdk.composePersonalDocumentSectionDraft(input);
        else value = clone(phase === 'load' ? f.entry : phase === 'read' ? f.run : f.saved);
        mutate(); return value;
      };
      try { await f.c[method](); } finally { restore?.(); }
      refused(f); assert.equal(f.c.getSnapshot().run?.run.output ?? null, null);
    });
  }
});

test('cancellation and scope ABA, bindings, activity and concealment reject ignored abort responses and keep current state', async t => {
  for (const method of METHODS) for (const change of ['cancel', 'scope-ABA', 'auth-ABA', 'source-ABA', 'bindings', 'inactive', 'suspend', 'dispose', 'source', 'role', 'session']) await t.test(`${method}:${change}`, async t => {
    const f = fixture(t); await f.stage(method); const old = clone(f.saved), oldAuth = clone(f.auth), held = deferred(); let signal;
    f.hooks.read = s => { signal = s; return held.promise; };
    const operation = f.c[method](); for (let n = 0; n < 100 && !signal; n++) await tick(); assert.ok(signal);
    if (change === 'cancel') f.c.cancelApplyConfirmation();
    if (change === 'scope-ABA') { f.c.setContext(null); f.c.setContext('original-context'); }
    if (change === 'auth-ABA') {
      f.auth = { ...f.auth, roleId: 'other-role' }; f.saved = { ...old, pin: { ...old.pin, ...f.auth } }; f.c.setContext('changed-authority');
      f.auth = oldAuth; f.saved = old; f.c.setContext('original-context');
    }
    if (change === 'source-ABA') {
      f.saved = { ...old, pin: { ...old.pin, revision: 4 }, document: { ...old.document, revision: 4 }, index: { ...old.index, revision: 4 } }; f.c.setContext('changed-source');
      f.saved = old; f.c.setContext('original-context');
    }
    if (change === 'bindings') f.c.setBindings({ ...f.bindings(), application: { ...f.application } });
    if (change === 'inactive') { f.active = false; f.c.getSnapshot(); }
    if (change === 'suspend') f.c.suspend();
    if (change === 'dispose') f.c.dispose();
    if (change === 'source') { f.saved = { ...old, pin: { ...old.pin, sectionSha256: sha('changed') } }; f.c.getSnapshot(); }
    if (change === 'role' || change === 'session') { f.auth = { ...f.auth, [change === 'role' ? 'roleId' : 'sessionGeneration']: 'different' }; f.c.getSnapshot(); }
    assert.equal(signal.aborted, true); held.resolve(clone(f.run)); await operation;
    assert.equal(f.proposals.length, 0); f.noWrites();
    if (change === 'cancel') assert.equal(f.c.getSnapshot().application?.confirmation ?? false, false);
    else if (change.endsWith('-ABA')) { assert.equal(f.c.getSnapshot().contextKey, 'original-context'); assert.equal(f.c.getSnapshot().application, null); assert.equal(f.c.getSnapshot().run, null); }
    else cleared(f);
  });
});

test('original expiry clears compared output and optional binding removal restores the original methods without traffic', async t => {
  const f = fixture(t); await f.stage('applyComparedResult'); const persisted = clone(f.entry), calls = f.calls.length;
  f.time = Date.parse(end); const expired = f.c.getSnapshot();
  assert.equal(expired.application, null); assert.equal(expired.run.run.output, null); assert.equal(expired.recoveryPending, true);
  await f.c.applyComparedResult(); assert.equal(f.proposals.length, 0); assert.deepEqual(f.entry, persisted); assert.equal(f.calls.length, calls);
  const g = fixture(t); await g.stage('requestApplyConfirmation'); const oldCalls = g.calls.length;
  g.c.setBindings({ scope: g.scope, assets: g.bindings().assets, api: g.api, journal: g.journal }); cleared(g);
  assert.equal(g.calls.length, oldCalls); g.c.setContext('without-application');
  await g.ready(); await g.c.compareResult(); assert.equal(g.c.getSnapshot().application, null); assert.equal(g.proposals.length, 0);
  assert.equal(g.sends, 0); assert.equal(g.acks, 0); assert.equal(g.binds, 2);
});

test('ignored abort timeout and late success/rejection cannot republish or reject a newer scope', async t => {
  for (const late of ['success', 'failure']) for (const method of METHODS) await t.test(`${method}:${late}`, async t => {
    const f = fixture(t, { timeoutMs: 15 }); await f.stage(method); const held = deferred(); let signal;
    f.hooks.read = s => { signal = s; return held.promise; }; await f.c[method]();
    assert.equal(signal.aborted, true); refused(f); assert.ok(f.c.getSnapshot().issue);
    f.c.setContext('new-context');
    if (late === 'success') held.resolve(clone(f.run)); else held.reject({ status: 403 });
    await tick(); assert.equal(f.c.getSnapshot().contextKey, 'new-context'); assert.equal(f.c.getSnapshot().application, null); assert.deepEqual(f.rejects, []);
  });
});

test('current authorization failures clear synchronously, while parent acceptance/rejection never revives private state', async t => {
  for (const method of METHODS) for (const status of [401, 403, 404, 409, 410, 503]) await t.test(`${method}:${status}`, async t => {
    const f = fixture(t); await f.stage(method); f.hooks.read = () => { throw new sdk.ClientRequestFailure(status); };
    await f.c[method](); refused(f);
    if ([401, 403, 404].includes(status)) { assert.deepEqual(f.rejects, [status]); cleared(f); }
    else assert.ok(f.c.getSnapshot().issue);
  });
  for (const parent of ['conceal', 'dispose', 'new-scope', 'gate-closes', 'reject', 'throw']) await t.test(parent, async t => {
    const f = fixture(t); await f.stage('applyComparedResult'); const persisted = clone(f.entry);
    f.hooks.parent = () => {
      if (parent === 'conceal') f.c.suspend();
      if (parent === 'dispose') f.c.dispose();
      if (parent === 'new-scope') { f.c.setContext(null); f.c.setContext('new-parent-scope'); }
      if (parent === 'gate-closes') f.blocked = true;
      if (parent === 'throw') throw new Error('synthetic parent failure');
      return parent !== 'reject';
    };
    await f.c.applyComparedResult(); assert.equal(f.proposals.length, 1); assert.deepEqual(f.entry, persisted); f.noWrites();
    if (parent === 'new-scope') { assert.equal(f.c.getSnapshot().contextKey, 'new-parent-scope'); assert.equal(f.c.getSnapshot().application, null); }
    else if (['reject', 'throw'].includes(parent)) { assert.equal(f.c.getSnapshot().application, null); assert.ok(f.c.getSnapshot().issue); }
    else cleared(f);
  });
});

test('confirmation and application recompose and compare every draft field; cancelled confirmation keeps the comparison', async t => {
  const patches = { documentId: agentId, expectedRevision: 4, sourceSha256: sha('other'), sectionId: 'section-1', body: 'forged draft', changed: false };
  for (const method of METHODS.slice(1)) for (const [name, value] of Object.entries(patches)) await t.test(`${method}:${name}`, async t => {
    const f = fixture(t); await f.stage(method); f.hooks.compose = async input => ({ ...await sdk.composePersonalDocumentSectionDraft(input), [name]: value });
    await f.c[method](); refused(f);
  });
  const f = fixture(t); await f.stage('applyComparedResult'); const comparison = f.c.getSnapshot().application.comparison;
  const held = deferred(); f.hooks.compose = () => held.promise; const operation = f.c.applyComparedResult(); await tick();
  f.c.cancelApplyConfirmation(); held.resolve(comparison); await operation;
  assert.deepEqual(f.c.getSnapshot().application.comparison, comparison); assert.equal(f.c.getSnapshot().application.confirmation, false); assert.equal(f.proposals.length, 0);
});

test('the original access implementation authorizes apply with read+manage and still requires ai.execute for execution', async () => {
  const path = 'apps/web/app/components/client-document-generation-access.ts', out = {};
  const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', js)(name => { assert.equal(name, '@aij/sdk'); return sdk; }, out);
  for (const permissions of [[...READ, 'workspace.documents.manage'].sort(), [...READ].sort()]) {
    const a = { memberId: 'member-1', workspaceId: 'workspace-1', roleId: 'role-1', roleCode: 'owner', sessionGeneration: 'a'.repeat(64), permissions,
      validationKey: JSON.stringify(['role-1', 'owner', permissions]) };
    const document = { id, code: 'my-document', name: '文档', body: 'saved', revision: 1, createdAt: at, updatedAt: at };
    const index = { format: 'aij-plain-sections-v1', documentId: id, revision: 1, bodySha256: sha('saved'), bodyLength: 5, bodyByteLength: 5,
      sections: [{ id: 'section-0', index: 0, title: '正文', level: 0, start: 0, end: 5 }] };
    const saved = await out.buildDocumentGenerationSource(a, document, index, 'section-0'), calls = [];
    const access = out.createDocumentGenerationAccess({ peekAuth: () => a, peekSaved: () => saved, onScopeRejected: () => {}, request: async (route, options) => {
      calls.push(route); assert.ok(options.signal instanceof AbortSignal);
      if (route === '/client/auth/me') return { id: a.memberId };
      if (route === '/client/workspaces/context') return a;
      if (route.endsWith('/sections?expectedRevision=1')) return index;
      if (route === '/client/documents/' + id) return document;
      assert.fail('unexpected route');
    } });
    const signal = new AbortController().signal;
    await access.scope.verifySource(saved.pin, 'read', signal);
    if (permissions.includes('workspace.documents.manage')) assert.deepEqual(await access.scope.verifySource(saved.pin, 'apply', signal), saved);
    else await assert.rejects(access.scope.verifySource(saved.pin, 'apply', signal), e => e.status === 403);
    await assert.rejects(access.scope.verifySource(saved.pin, 'execute', signal), e => e.status === 403);
    assert.ok(calls.every(route => !route.includes('document-generation')));
  }
});
