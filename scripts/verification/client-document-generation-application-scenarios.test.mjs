import assert from 'node:assert/strict';
import test from 'node:test';
import { GENERATION_APPLICATION_SCENARIO_GROUPS, runGenerationApplicationScenarios } from './client-document-generation-application-scenarios.mjs';

// This deliberately contains no API/SDK/DOM/PG transport. It tests scenario
// orchestration and falsifies observations, never certifies business behavior.
const OUTPUT = 'WORKFLOW_SYNTHETIC_OUTPUT';
const KEYS = ['generationPosts', 'documentPatches', 'runs', 'jobs', 'traces', 'providerCalls', 'versions'];
const GENERATION = ['generationPosts', 'runs', 'jobs', 'traces', 'providerCalls'];
const GROUP_NAMES = ['success', 'same', 'stale', 'unknown', 'privacy', 'save-recovery-and-cas'];
const PREPARES = ['success', 'same', 'stale-source', 'stale-agent', 'stale-role', 'stale-session', 'unknown-export', 'unknown-restore', 'unknown-save', 'privacy-blur', 'privacy-hidden', 'privacy-unmount', 'lost-save', 'cas-conflict'];
const ACTIONS = ['generate-recover-read', 'compare', 'request-apply', 'cancel-apply', 'apply', 'save', 'ack-save', 'load-current'];
const group = name => GENERATION_APPLICATION_SCENARIO_GROUPS.find(item => item.name === name).run;

function makeDriver({ observationHook, withStep = false } = {}) {
  const f = {
    calls: [], kind: null, event: null, state: null, generated: false, unknown: false,
    journalPending: false, loaded: false, sequence: 0,
    totals: Object.fromEntries(KEYS.map((key, index) => [key, 40 + index * 11])),
  };
  function clearPrivate() {
    Object.assign(f.state.view, { comparison: false, confirmation: false, draft: null, privateCleared: true });
    f.generated = false;
  }
  function fixtureWrite(label) {
    f.state.document = { ...f.state.document, body: `${label}: remote bytes 🙂`, revision: f.state.document.revision + 1 };
    f.totals.versions++;
  }
  const driver = {
    async prepare(kind) {
      assert.ok(PREPARES.includes(kind), `unexpected prepare ${kind}`);
      f.calls.push(['prepare', kind]);
      f.kind = kind; f.event = 'prepare'; f.sequence++;
      f.generated = false; f.unknown = false; f.journalPending = false; f.loaded = false;
      // Explicit preparation writes deliberately use nonzero, changing counters.
      // A runner that compares against global zero or pre-prepare state fails.
      f.totals.documentPatches += 2; f.totals.versions += 2;
      const prefix = '保留章节🙂\r\n原样 e\u0301\r\n';
      const body = kind === 'same' ? OUTPUT : `${prefix}# 末章\r\n旧节原文\n`;
      f.document = { id: `document-${f.sequence}`, name: '原文档名称', body, revision: 7 + f.sequence };
      f.section = { start: kind === 'same' ? 0 : prefix.length, end: body.length };
      f.expected = body.slice(0, f.section.start) + OUTPUT + body.slice(f.section.end);
      f.state = { document: f.document,
        view: { comparison: false, confirmation: false, draft: null, privateCleared: true, recovery: false, conflict: false },
        counts: f.totals, historyDigest: `history-${f.sequence}`, exportsDigest: `exports-${f.sequence}` };
      // Return live objects on purpose: scenarios must snapshot phase baselines.
      return { document: f.document, section: f.section, output: OUTPUT, before: f.state };
    },
    async act(name) {
      assert.ok(ACTIONS.includes(name), `unexpected action ${name}`);
      f.calls.push(['act', name]); f.event = `act:${name}`;
      const v = f.state.view;
      if (name === 'generate-recover-read') {
        for (const key of GENERATION) f.totals[key]++;
        f.generated = true; f.journalPending = true; v.privateCleared = false;
      } else if (name === 'load-current') {
        f.loaded = true;
        if (v.conflict) { v.conflict = false; v.draft = null; }
      } else if (name === 'ack-save') {
        assert.equal(f.kind, 'lost-save'); assert.equal(f.loaded, true);
        f.unknown = false; v.recovery = false;
      } else if (name === 'save') {
        if (f.unknown || v.conflict || v.draft === null || v.draft === f.state.document.body) return;
        f.totals.documentPatches++;
        if (f.kind === 'cas-conflict') { v.conflict = true; return; }
        f.state.document = { ...f.state.document, body: v.draft, revision: f.state.document.revision + 1 };
        f.totals.versions++;
        if (f.kind === 'lost-save') { f.unknown = true; v.recovery = true; }
      } else if (name === 'cancel-apply') v.confirmation = false;
      else if (!f.unknown && f.generated) {
        if (name === 'compare') { v.comparison = true; v.confirmation = false; }
        if (name === 'request-apply' && v.comparison && f.kind !== 'same') v.confirmation = true;
        if (name === 'apply' && v.confirmation) {
          v.draft = f.expected; v.comparison = false; v.confirmation = false;
          f.generated = false;
          // CAS's explicit competing fixture write occurs before the save phase
          // observation, never inside the failed PATCH/version delta.
          if (f.kind === 'cas-conflict') fixtureWrite('CAS winner');
        }
      }
    },
    async observe() {
      f.calls.push(['observe']);
      if (!observationHook) return f.state;
      const value = structuredClone(f.state);
      observationHook(value, f);
      return value;
    },
    async holdCurrentReadAndMutate(kind, action) {
      assert.ok(['source', 'agent', 'role', 'session'].includes(kind));
      assert.ok(['compare', 'request-apply', 'apply'].includes(action));
      f.calls.push(['hold', kind, action]); f.event = `hold:${kind}:${action}`;
      if (kind === 'source') fixtureWrite('stale source');
      clearPrivate();
    },
    async makeUnknown(kind) {
      assert.ok(['export', 'restore', 'save'].includes(kind));
      f.calls.push(['unknown', kind]); f.event = `unknown:${kind}`;
      f.unknown = true;
      if (kind !== 'export') fixtureWrite(`original unknown ${kind}`);
      Object.assign(f.state.view, { comparison: false, confirmation: false, recovery: true, draft: kind === 'save' ? 'original unknown save draft' : null });
    },
    async conceal(kind) {
      assert.ok(['blur', 'hidden', 'unmount'].includes(kind));
      f.calls.push(['conceal', kind, f.state.view.draft !== null ? 'draft' : f.state.view.confirmation ? 'confirmation' : 'comparison']);
      f.event = `conceal:${kind}`;
      clearPrivate();
    },
  };
  if (withStep) driver.step = async (name, fn) => { f.calls.push(['step:start', name]); await fn(); f.calls.push(['step:end', name]); };
  return { driver, f };
}

test('exports exactly six immutable ordered business scenario groups', () => {
  assert.deepEqual(GENERATION_APPLICATION_SCENARIO_GROUPS.map(item => item.name), GROUP_NAMES);
  assert.equal(Object.isFrozen(GENERATION_APPLICATION_SCENARIO_GROUPS), true);
  for (const item of GENERATION_APPLICATION_SCENARIO_GROUPS) {
    assert.equal(Object.isFrozen(item), true); assert.equal(typeof item.run, 'function');
  }
});

for (const withStep of [false, true]) {
  test(`runs the complete frozen protocol ${withStep ? 'with' : 'without'} optional step wrappers`, async () => {
    const { driver, f } = makeDriver({ withStep });
    assert.deepEqual(await runGenerationApplicationScenarios(driver), GROUP_NAMES);
    assert.equal(f.calls.filter(call => call[0] === 'prepare').length, 28);
    assert.equal(f.calls.filter(call => call[0] === 'act' && call[1] === 'generate-recover-read').length, 28);
    assert.deepEqual(f.calls.filter(call => call[0] === 'step:start').map(call => call[1]), withStep ? GROUP_NAMES : []);
    assert.deepEqual(f.calls.filter(call => call[0] === 'step:end').map(call => call[1]), withStep ? GROUP_NAMES : []);
  });
}

test('success explicitly compares, cancels, refuses unconfirmed application, confirms, applies and saves', async () => {
  const { driver, f } = makeDriver();
  await group('success')(driver);
  assert.deepEqual(f.calls.filter(call => call[0] === 'act').map(call => call[1]),
    ['generate-recover-read', 'compare', 'request-apply', 'cancel-apply', 'apply', 'request-apply', 'apply', 'save']);
  assert.equal(f.state.document.body, '保留章节🙂\r\n原样 e\u0301\r\n' + OUTPUT);
  assert.equal(f.state.document.body.endsWith('\n'), false);
  assert.equal(f.journalPending, true, 'succeeded pending journal is usable and never implicitly acknowledged');
});

test('same uses one raw plain-text section and explicitly attempts no-op confirmation/application/save', async () => {
  const { driver, f } = makeDriver();
  await group('same')(driver);
  assert.deepEqual(f.calls.filter(call => call[0] === 'act').map(call => call[1]), ['generate-recover-read', 'compare', 'request-apply', 'apply', 'save']);
  assert.equal(f.state.document.body, OUTPUT); assert.equal(f.state.view.draft, null);
});

test('all four late mutations cover all three independent read barriers', async () => {
  const { driver, f } = makeDriver();
  await group('stale')(driver);
  assert.deepEqual(f.calls.filter(call => call[0] === 'hold'),
    ['source', 'agent', 'role', 'session'].flatMap(kind => ['compare', 'request-apply', 'apply'].map(action => ['hold', kind, action])));
  const holds = f.calls.filter(call => call[0] === 'hold');
  // Each source race is one explicit original-owner update, accounted as one
  // version in fixture state and zero PATCH attempts through the UI relay.
  assert.equal(holds.filter(([, kind]) => kind === 'source').length, 3);
});

test('original export/restore/save unknown locks survive conceal and reopen without any acknowledgement', async () => {
  const { driver, f } = makeDriver();
  await group('unknown')(driver);
  assert.deepEqual(f.calls.filter(call => call[0] === 'unknown'), [['unknown', 'export'], ['unknown', 'restore'], ['unknown', 'save']]);
  assert.deepEqual(f.calls.filter(call => call[0] === 'conceal').map(call => call[1]), ['blur', 'hidden', 'unmount']);
  assert.equal(f.calls.some(call => call[0] === 'act' && call[1] === 'ack-save'), false);
});

test('privacy covers the complete three concealment by three private phase matrix', async () => {
  const { driver, f } = makeDriver();
  await group('privacy')(driver);
  assert.deepEqual(f.calls.filter(call => call[0] === 'conceal'),
    ['blur', 'hidden', 'unmount'].flatMap(kind => ['comparison', 'confirmation', 'draft'].map(phase => ['conceal', kind, phase])));
  assert.equal(f.calls.some(call => call[0] === 'act' && call[1] === 'save'), false);
});

test('lost reply uses original save, GET and explicit acknowledgement; CAS stages the competing original-owner write before its save baseline', async () => {
  const { driver, f } = makeDriver();
  await group('save-recovery-and-cas')(driver);
  const split = f.calls.findIndex(call => call[0] === 'prepare' && call[1] === 'cas-conflict');
  const actions = calls => calls.filter(call => call[0] === 'act').map(call => call[1]);
  assert.deepEqual(actions(f.calls.slice(0, split)), ['generate-recover-read', 'compare', 'request-apply', 'apply', 'save', 'save', 'load-current', 'ack-save']);
  assert.deepEqual(actions(f.calls.slice(split)), ['generate-recover-read', 'compare', 'request-apply', 'apply', 'save', 'save', 'load-current']);
  assert.equal(f.state.document.body, 'CAS winner: remote bytes 🙂');
});

async function rejectsObservation(name, hook, message) {
  const { driver } = makeDriver({ observationHook: hook });
  await assert.rejects(() => group(name)(driver), message);
}

for (const key of KEYS) {
  test(`rejects an unexpected ${key} increment during comparison`, async () => {
    await rejectsObservation('success', (value, f) => { if (f.event === 'act:compare') value.counts[key]++; }, new RegExp(key));
  });
}

for (const [label, change, message] of [
  ['saved revision', value => { value.document.revision++; }, /exactly one saved revision/],
  ['document identity', value => { value.document.id = 'another-document'; }, /exactly one saved revision/],
  ['document name', value => { value.document.name = 'silently renamed'; }, /exactly one saved revision/],
  ['raw output bytes', value => { value.document.body += '\n'; }, /exactly one saved revision/],
  ['unselected Unicode bytes', value => { value.document.body = value.document.body.normalize('NFC'); }, /exactly one saved revision/],
  ['old history', value => { value.historyDigest = 'rewritten'; }, /old history bytes/],
  ['existing export', value => { value.exportsDigest = 'rewritten'; }, /existing export bytes/],
  ['save count', value => { value.counts.documentPatches++; }, /documentPatches delta/],
  ['version count', value => { value.counts.versions++; }, /versions delta/],
  ['provider call', value => { value.counts.providerCalls++; }, /providerCalls delta/],
]) {
  test(`rejects incorrect successful save: ${label}`, async () => {
    await rejectsObservation('success', (value, f) => { if (f.event === 'act:save') change(value); }, message);
  });
}

test('rejects automatic draft creation at comparison and application after cancel', async () => {
  for (const event of ['act:compare', 'act:apply']) {
    await rejectsObservation('success', (value, f) => {
      if (f.event === event && !f.state.view.confirmation) value.view.draft = 'unconfirmed application';
    }, /whole-document draft/);
  }
});

for (const [event, key, value, message] of [
  ['act:request-apply', 'confirmation', true, /explicit application confirmation/],
  ['act:apply', 'draft', OUTPUT, /whole-document draft/],
  ['act:save', 'patch', 1, /documentPatches delta/],
  ['act:save', 'version', 1, /versions delta/],
]) {
  test(`rejects same-result ${event}/${key}`, async () => {
    await rejectsObservation('same', (state, f) => {
      if (f.event !== event) return;
      if (key === 'patch') state.counts.documentPatches += value;
      else if (key === 'version') state.counts.versions += value;
      else state.view[key] = value;
    }, message);
  });
}

for (const kind of ['source', 'agent', 'role', 'session']) {
  for (const action of ['compare', 'request-apply', 'apply']) {
    test(`rejects a stale ${kind} response reaching the draft at ${action}`, async () => {
      await rejectsObservation('stale', (value, f) => {
        if (f.event === `hold:${kind}:${action}`) value.view.draft = 'late stale response';
      }, /late read cannot create a draft/);
    });
  }
}

test('rejects additional source writes after the explicit stale fixture mutation baseline', async () => {
  await rejectsObservation('stale', (value, f) => {
    if (f.kind === 'stale-source' && f.event === 'act:save') value.counts.documentPatches++;
  }, /documentPatches delta/);
});

for (const kind of ['export', 'restore', 'save']) {
  for (const event of ['conceal:', 'act:load-current']) {
    test(`rejects an original ${kind} unknown lock disappearing at ${event}`, async () => {
      await rejectsObservation('unknown', (value, f) => {
        if (f.kind === `unknown-${kind}` && f.event.startsWith(event)) value.view.recovery = false;
      }, /must not unlock/);
    });
  }
}

test('rejects new application while an original unknown save draft is retained', async () => {
  await rejectsObservation('unknown', (value, f) => {
    if (f.kind === 'unknown-save' && f.event === 'act:apply') value.view.draft = 'replaced unknown original draft';
  }, /whole-document draft/);
});

for (const kind of ['blur', 'hidden', 'unmount']) {
  for (const [label, change, message] of [
    ['DOM comparison', value => { value.view.comparison = true; }, /comparison visibility/],
    ['RAM private content', value => { value.view.privateCleared = false; }, /DOM and RAM private content cleared/],
    ['draft', value => { value.view.draft = 'private draft'; }, /whole-document draft/],
    ['automatic generation', value => { value.counts.generationPosts++; }, /generationPosts delta/],
    ['automatic save', value => { value.counts.documentPatches++; }, /documentPatches delta/],
  ]) {
    test(`rejects privacy ${kind} retaining ${label}`, async () => {
      await rejectsObservation('privacy', (value, f) => { if (f.event === `conceal:${kind}`) change(value); }, message);
    });
  }
}

test('rejects late private content resurrection after reopen', async () => {
  await rejectsObservation('privacy', (value, f) => {
    if (f.event === 'act:load-current') value.view.privateCleared = false;
  }, /old responses cannot resurrect content/);
});

for (const [label, event, change, message] of [
  ['missing unknown lock', 'act:save', value => { value.view.recovery = false; }, /lost committed save reply/],
  ['resend after commit', 'act:load-current', value => { value.counts.documentPatches++; }, /documentPatches delta/],
  ['extra committed version', 'act:save', value => { value.counts.versions++; }, /versions delta/],
  ['GET implicitly acknowledging', 'act:load-current', value => { value.view.recovery = false; }, /GET alone must not acknowledge/],
  ['ack not resolving', 'act:ack-save', value => { value.view.recovery = true; }, /explicit acknowledgement resolves/],
]) {
  test(`rejects lost-save ${label}`, async () => {
    await rejectsObservation('save-recovery-and-cas', (value, f) => { if (f.kind === 'lost-save' && f.event === event) change(value); }, message);
  });
}

for (const [label, change, message] of [
  ['overwriting remote body', value => { value.document.body = 'overwritten'; }, /409 cannot overwrite/],
  ['creating a version', value => { value.counts.versions++; }, /versions delta/],
  ['missing original 409 conflict', value => { value.view.conflict = false; }, /original save must expose/],
  ['discarding conflict draft', value => { value.view.draft = null; }, /conflict must retain/],
]) {
  test(`rejects CAS ${label}`, async () => {
    await rejectsObservation('save-recovery-and-cas', (value, f) => { if (f.kind === 'cas-conflict' && f.event === 'act:save') change(value); }, message);
  });
}

test('rejects CAS fixture without a real competing revision before save', async () => {
  await rejectsObservation('save-recovery-and-cas', (value, f) => {
    if (f.kind === 'cas-conflict' && f.event === 'act:apply') value.document.revision = f.document.revision;
  }, /one real competing revision/);
});

test('rejects retaining the conflicting draft after explicit current-document reread', async () => {
  await rejectsObservation('save-recovery-and-cas', (value, f) => {
    if (f.kind === 'cas-conflict' && f.event === 'act:load-current') value.view.draft = f.expected;
  }, /explicit reread drops/);
});

for (const method of ['prepare', 'act', 'observe', 'holdCurrentReadAndMutate', 'makeUnknown', 'conceal']) {
  test(`propagates the original ${method} failure and stops later groups`, async () => {
    const { driver, f } = makeDriver();
    const refusal = new Error(`root driver ${method} refusal`);
    driver[method] = async () => { throw refusal; };
    await assert.rejects(() => runGenerationApplicationScenarios(driver), error => error === refusal);
    assert.equal(f.calls.some(call => call[0] === 'prepare' && call[1] === 'cas-conflict'), false);
  });
}

test('step cannot skip a group or invoke the group twice', async () => {
  const skipped = makeDriver(); skipped.driver.step = async () => {};
  await assert.rejects(() => runGenerationApplicationScenarios(skipped.driver), /step must await the complete scenario/);
  const repeated = makeDriver(); repeated.driver.step = async (_name, fn) => { await fn(); await fn(); };
  await assert.rejects(() => runGenerationApplicationScenarios(repeated.driver), /only once/);
});

test('step wrapper cannot swallow a driver refusal', async () => {
  const { driver } = makeDriver(); const refusal = new Error('deliberate root refusal');
  driver.prepare = async () => { throw refusal; };
  driver.step = async (_name, fn) => { try { await fn(); } catch { /* adversarial wrapper */ } };
  await assert.rejects(() => runGenerationApplicationScenarios(driver), error => error === refusal);
});

test('rejects missing frozen driver operations before any fixture work', async () => {
  for (const method of ['prepare', 'act', 'observe', 'holdCurrentReadAndMutate', 'makeUnknown', 'conceal']) {
    const { driver, f } = makeDriver(); delete driver[method];
    await assert.rejects(() => runGenerationApplicationScenarios(driver), new RegExp(`Driver.${method} is required`));
    assert.deepEqual(f.calls, []);
  }
});

test('rejects malformed observations rather than inferring successful counters', async () => {
  await rejectsObservation('success', value => { value.counts.providerCalls = undefined; }, /counts.providerCalls/);
  await rejectsObservation('success', value => { value.view.privateCleared = undefined; }, /view.privateCleared/);
});
