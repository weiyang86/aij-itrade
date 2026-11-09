// Actual original manager/composition/access/public SDK, synthetic transport.
// These are offline lifecycle regressions, not API/PG/native acceptance.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import * as sdk from '../../packages/sdk/dist/index.mjs';
import { createDocumentWriteRecoveryContinuity, documentWriteRecoveryContinuity } from '../../apps/web/app/components/client-document-write-recovery.mjs';

function load(path) {
  const out = {}, local = createRequire(resolve(path));
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { fileName: path, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX
  } }).outputText;
  new Function('require', 'exports', source)(name => name === '@aij/sdk' ? sdk : name === '@aij/ui' ? { PageHeading: () => null } :
    name === './admin-api' ? { adminTheme: {} } : name.endsWith('-panel') ? {
      ClientDocumentExportPanel: () => null, ClientDocumentVersionRestorePanel: () => null, ClientDocumentSectionsPanel: () => null,
      ClientDocumentGenerationPanel: () => null, ClientDocumentGenerationApplicationPanel: () => null,
      browserDocumentDownloads: { createObjectURL: () => 'owned-unit', revokeObjectURL() {}, download() {} }
    } : ['./client-document-generation-access', './client-document-generation-browser'].includes(name) ?
      load('apps/web/app/components/' + name.slice(2) + '.ts') : local(name), out);
  return out;
}
const { createDocumentComposition, ClientDocumentManager, documentManagerActions } = load('apps/web/app/components/client-document-manager.tsx');
const { createDocumentAccess } = load('apps/web/app/components/client-document-access.ts');
const scope = { memberId: 'member-a', workspaceId: 'space-a', sessionKey: 'a'.repeat(64), roleId: 'role-a', roleCode: 'OWNER',
  validationKey: 'original-verified-role', permissions: ['workspace.documents.read', 'workspace.documents.manage'] };
const id = '12345678-1234-4234-8234-123456789abc', at = '2026-11-10T00:00:00.000Z';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(fn) { for (let i = 0; i < 200; i++) { if (fn()) return; await tick(); } assert.fail('original owner barrier not reached'); }
function fixture(t) {
  const continuity = createDocumentWriteRecoveryContinuity(), calls = [], mounts = [];
  let verified = scope, holdRead, holdPatch, lose = false;
  let head = { id, code: 'original-document', name: 'PRIVATE original name', body: 'PRIVATE original body', revision: 1, createdAt: at, updatedAt: at };
  const raw = async (path, options = {}) => {
    const method = options.method ?? 'GET'; calls.push({ path, method });
    assert.equal(options.workspaceId, verified.workspaceId);
    assert.equal(path, '/client/documents/' + id);
    if (method === 'PATCH') {
      const body = JSON.parse(options.body); assert.equal(body.expectedRevision, head.revision);
      head = { ...head, name: body.name, body: body.body, revision: head.revision + 1 };
      if (holdPatch) await holdPatch.promise;
      if (lose) throw new sdk.ClientRequestFailure(503);
    } else { assert.equal(method, 'GET'); if (holdRead) await holdRead.promise; }
    return { ...head };
  };
  function mount(initial = verified) {
    const access = createDocumentAccess(raw); access.setHandlers(async () => verified, () => access.clear());
    if (initial) access.setScope(initial);
    const data = new Map();
    const c = createDocumentComposition({ api: access.api, request: access.request, exportsApi: access.exportsApi,
      isActive: () => true, writeRecoveryContinuity: continuity,
      journalStorage: () => ({ getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }),
      withRecoveryLock: (_name, execute) => execute() });
    c.manager.setScope(initial); mounts.push(c);
    return { ...c, access, bind(value) { access.setScope(value); c.manager.setScope(value); } };
  }
  async function unknown(c) { await c.manager.open(id); c.manager.draft('body', 'PRIVATE changed body'); lose = true; await c.manager.save(); assert.equal(c.manager.getSnapshot().recovery?.checked, false); }
  t.after(() => mounts.forEach(c => c.dispose()));
  return { mount, unknown, calls, continuity, head: () => ({ ...head }), verify: value => { verified = value; },
    holdRead() { holdRead = deferred(); return holdRead; }, holdPatch() { holdPatch = deferred(); return holdPatch; },
    lose: value => { lose = value; } };
}
function privateCleared(c) {
  const m = c.manager.getSnapshot(), g = c.generation.getSnapshot(), s = c.sections.getSnapshot();
  assert.equal(m.detail, null); assert.equal(m.body, ''); assert.equal(m.name, ''); assert.equal(m.code, '');
  assert.equal(m.historical, null); assert.deepEqual(m.history, []);
  assert.equal(g.source, null); assert.equal(g.application, null); assert.equal(g.instruction, '');
  assert.equal(s.index, null); assert.equal(s.comparison, null);
}

test('fresh verified same-owner composition retains only unknown metadata, no auto GET/PATCH; explicit read then ack', async t => {
  const f = fixture(t), old = f.mount(); await f.unknown(old); old.dispose(); privateCleared(old);
  const count = f.calls.length, current = f.mount(null); privateCleared(current);
  assert.equal(current.manager.getSnapshot().recovery, null); assert.equal(f.calls.length, count);
  current.bind(scope); privateCleared(current);
  assert.deepEqual(current.manager.getSnapshot().recovery, { kind: 'update', id, checked: false });
  current.manager.acknowledge(); current.manager.create(); await current.manager.open(id); await current.manager.save();
  assert.ok(current.manager.getSnapshot().recovery); assert.equal(f.calls.length, count);
  await current.manager.checkUnknown(); assert.equal(current.manager.getSnapshot().detail.revision, 2);
  assert.equal(current.manager.getSnapshot().recovery.checked, true);
  current.manager.acknowledge(); assert.equal(current.manager.getSnapshot().recovery, null);
  assert.equal(f.calls.filter(c => c.method === 'PATCH').length, 1); assert.equal(f.head().revision, 2);
});

test('disposed callbacks cannot validate, rebind, read, write, clear or acknowledge a replacement lock', async t => {
  const f = fixture(t), old = f.mount(); await f.unknown(old);
  const heldDelete = old.manager.deleteConfirmation(); old.dispose();
  const current = f.mount(), snapshot = current.manager.getSnapshot(), count = f.calls.length; let validates = 0;
  const actions = [() => old.manager.clear(), () => old.manager.acknowledge(), () => old.manager.setScope(scope),
    () => old.manager.setScope(null), () => old.manager.revalidate(async () => { validates++; return scope; }),
    () => old.manager.open(id), () => old.manager.list(), () => old.manager.checkUnknown(), () => old.manager.save(),
    () => old.manager.remove(), () => heldDelete(), () => old.manager.create(), () => old.manager.close(),
    () => old.manager.draft('body', 'STALE draft'), () => old.conceal(), () => old.dispose(),
    () => old.setBindings({ api: current.access.api, request: current.access.request })];
  for (const action of actions) { await action(); assert.equal(current.manager.getSnapshot(), snapshot); privateCleared(old); }
  assert.equal(validates, 0); assert.equal(f.calls.length, count); assert.equal(old.manager.isCurrent(), false);
});

for (const reply of ['success', 'lost']) test('old in-flight ' + reply + ' save cannot resolve replacement unknown metadata', async t => {
  const f = fixture(t), old = f.mount(); await old.manager.open(id); old.manager.draft('body', 'PRIVATE in-flight');
  const held = f.holdPatch(); f.lose(reply === 'lost'); const pending = old.manager.save();
  await until(() => f.calls.some(c => c.method === 'PATCH')); old.dispose(); privateCleared(old);
  const current = f.mount(), snapshot = current.manager.getSnapshot();
  assert.equal(snapshot.recovery?.checked, false); held.resolve(); await pending;
  assert.equal(current.manager.getSnapshot(), snapshot); privateCleared(old);
  await current.manager.checkUnknown(); current.manager.acknowledge();
  assert.equal(current.manager.getSnapshot().recovery, null); assert.equal(f.calls.filter(c => c.method === 'PATCH').length, 1);
});

test('old deferred GET cannot restore private body after unmount or clear a newer unknown write', async t => {
  const f = fixture(t), old = f.mount(), held = f.holdRead();
  const pending = old.manager.open(id); await until(() => f.calls.length === 1); old.dispose();
  const current = f.mount(); held.resolve(); await pending; privateCleared(old);
  await f.unknown(current); assert.equal(current.manager.getSnapshot().recovery?.checked, false);
  await old.manager.checkUnknown(); old.manager.clear(); assert.ok(current.manager.getSnapshot().recovery); privateCleared(old);
});

test('old deferred scope validation cannot re-enable an unmounted manager', async t => {
  const f = fixture(t), old = f.mount(); await f.unknown(old); const held = deferred();
  const pending = old.manager.revalidate(() => held.promise); old.dispose();
  const current = f.mount(), snapshot = current.manager.getSnapshot(), count = f.calls.length;
  held.resolve({ ...scope, memberId: 'foreign' }); await pending;
  assert.equal(current.manager.getSnapshot(), snapshot); privateCleared(old);
  await old.manager.save(); await old.manager.checkUnknown(); assert.equal(f.calls.length, count);
});

for (const patch of [{ memberId: 'member-b' }, { workspaceId: 'space-b' }, { sessionKey: 'b'.repeat(64) }]) {
  test('different verified core identity never inherits prior unknown metadata: ' + Object.keys(patch)[0], async t => {
    const f = fixture(t), old = f.mount(); await f.unknown(old); old.dispose();
    const next = { ...scope, ...patch }; f.verify(next); const current = f.mount(next);
    privateCleared(current); assert.equal(current.manager.getSnapshot().recovery, null);
    old.manager.setScope(next); old.manager.clear(); await old.manager.save(); privateCleared(old);
    assert.equal(f.calls.filter(c => c.method === 'PATCH').length, 1);
  });
}

for (const patch of [{ roleId: 'role-b', roleCode: 'CUSTOM' }, { permissions: ['workspace.documents.read'] }, { validationKey: 'new-validation' }]) {
  test('current reverified role/permission generation cannot silently unlock the same owner: ' + Object.keys(patch)[0], async t => {
    const f = fixture(t), old = f.mount(); await f.unknown(old); old.dispose();
    const next = { ...scope, ...patch }; f.verify(next); const current = f.mount(next);
    privateCleared(current); assert.equal(current.manager.getSnapshot().recovery?.checked, false);
    const count = f.calls.length; current.manager.acknowledge(); await current.manager.save(); assert.equal(f.calls.length, count);
    await current.manager.checkUnknown(); assert.equal(current.manager.getSnapshot().recovery.checked, true);
  });
}

test('new claim fences the old manager immediately, even before old cleanup; late release preserves replacement', async t => {
  const f = fixture(t), old = f.mount(); await f.unknown(old);
  const current = f.mount(), snapshot = current.manager.getSnapshot(), count = f.calls.length;
  assert.equal(old.manager.isCurrent(), false); old.manager.clear(); old.manager.setScope(scope);
  await old.manager.checkUnknown(); await old.manager.save(); await old.generation.loadAgents(false);
  old.dispose(); assert.equal(current.manager.isCurrent(), true);
  assert.equal(current.manager.getSnapshot(), snapshot); assert.equal(f.calls.length, count); privateCleared(old);
});

test('checked result never survives remount and metadata field picking never retains body/callback/extra grants', async t => {
  const continuity = createDocumentWriteRecoveryContinuity(), first = continuity.claim();
  first.write('owner', { kind: 'create', code: 'original-code', checked: true, body: 'PRIVATE', callback() {}, permissions: ['manage'] });
  first.release(); const current = continuity.claim();
  assert.deepEqual(current.read('owner'), { kind: 'create', code: 'original-code', checked: false });
  assert.equal(first.write('owner', null), false); first.release(); assert.equal(current.isCurrent(), true);
  const f = fixture(t), old = f.mount(); await f.unknown(old); await old.manager.checkUnknown();
  assert.equal(old.manager.getSnapshot().recovery.checked, true); old.dispose();
  const next = f.mount(); assert.equal(next.manager.getSnapshot().recovery.checked, false); privateCleared(next);
});

test('SSR has no browser continuation or cross-request singleton', () => {
  assert.equal(typeof window, 'undefined'); assert.equal(documentWriteRecoveryContinuity(), undefined);
  assert.equal(documentWriteRecoveryContinuity(), undefined);
});


test('actual manager SSR render is browser-safe and performs no requests', () => {
  const require = createRequire(resolve('apps/web/package.json')), React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server'); let calls = 0;
  const request = async () => { calls++; assert.fail('SSR must not call the transport'); };
  const html = renderToStaticMarkup(React.createElement(ClientDocumentManager, {
    api: sdk.createPersonalDocumentsClient(request), request, exportsApi: sdk.createPersonalDocumentExportsClient(request),
    scope: null, revalidate: async () => null, subscribeInvalidation: () => () => {}
  }));
  assert.equal(calls, 0); assert.match(html, /请验证会话与空间文档读取权限/); assert.doesNotMatch(html, /PRIVATE/);
});


test('captured old-render UI callbacks cannot clear or acknowledge the current role generation', async t => {
  const f = fixture(t), current = f.mount(); await f.unknown(current);
  const oldActions = documentManagerActions(current.manager, current.manager.eventFence());
  const next = { ...scope, roleId: 'reverified-role', validationKey: 'new-verified-role' };
  f.verify(next); current.bind(next); await current.manager.checkUnknown();
  const snapshot = current.manager.getSnapshot(), count = f.calls.length; let validated = 0;
  assert.equal(snapshot.recovery.checked, true);
  oldActions.acknowledge(); oldActions.clear(); oldActions.setScope(null);
  await oldActions.revalidate(async () => { validated++; return next; }); await oldActions.save();
  assert.equal(current.manager.getSnapshot(), snapshot); assert.equal(validated, 0); assert.equal(f.calls.length, count);
  const actions = documentManagerActions(current.manager, current.manager.eventFence());
  actions.acknowledge(); assert.equal(current.manager.getSnapshot().recovery, null);
  assert.equal(f.calls.filter(c => c.method === 'PATCH').length, 1);
});


test('abandoned React render construction never steals a committed mount recovery binding', async t => {
  const f = fixture(t), current = f.mount(); await f.unknown(current);
  const snapshot = current.manager.getSnapshot(), calls = f.calls.length;
  const discarded = createDocumentComposition({ api: current.access.api, request: current.access.request,
    exportsApi: current.access.exportsApi, isActive: () => true, writeRecoveryContinuity: f.continuity,
    journalStorage: () => ({ getItem: () => null, setItem() {} }), withRecoveryLock: (_name, execute) => execute() });
  t.after(() => discarded.dispose());
  assert.equal(current.manager.isCurrent(), true, 'render without commit must not claim current binding');
  discarded.dispose(); assert.equal(current.manager.isCurrent(), true);
  assert.equal(current.manager.getSnapshot(), snapshot); assert.equal(f.calls.length, calls);
});
