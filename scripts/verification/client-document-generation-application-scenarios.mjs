import assert from 'node:assert/strict';

// Assertions shared by the root original-owner API/PG, production UI and native
// driver. HTTP attempt counts record the UI-owned relay; runtime/version counts
// come from their original owners. Explicit original-owner fixture mutations
// are separately recorded by the root fixture ledger. Every operation
// must have its own abort/timeout at the root.
// Unit drivers exercise this protocol only; they are not business acceptance.
const OUTPUT = 'WORKFLOW_SYNTHETIC_OUTPUT';
const COUNT_KEYS = ['generationPosts', 'documentPatches', 'runs', 'jobs', 'traces', 'providerCalls', 'versions'];
const GENERATION_KEYS = ['generationPosts', 'runs', 'jobs', 'traces', 'providerCalls'];

function observation(value) {
  const result = structuredClone(value);
  assert.ok(result && typeof result === 'object', 'Observation is required');
  const { document, view, counts } = result;
  assert.ok(document && view && counts, 'Observation requires document/view/counts');
  for (const key of ['id', 'name', 'body']) assert.equal(typeof document[key], 'string', `document.${key}`);
  assert.ok(Number.isSafeInteger(document.revision) && document.revision > 0, 'document.revision');
  for (const key of ['comparison', 'confirmation', 'privateCleared', 'recovery', 'conflict']) {
    assert.equal(typeof view[key], 'boolean', `view.${key}`);
  }
  assert.ok(view.draft === null || typeof view.draft === 'string', 'view.draft');
  for (const key of COUNT_KEYS) assert.ok(Number.isSafeInteger(counts[key]) && counts[key] >= 0, `counts.${key}`);
  for (const key of ['historyDigest', 'exportsDigest']) assert.equal(typeof result[key], 'string', key);
  return result;
}

const observe = async driver => observation(await driver.observe());

function counts(before, after, changes = {}) {
  for (const key of COUNT_KEYS) {
    assert.equal(after.counts[key] - before.counts[key], changes[key] ?? 0, `${key} delta`);
  }
}

function generationUnchanged(before, after) {
  for (const key of GENERATION_KEYS) assert.equal(after.counts[key], before.counts[key], `${key} must not increase`);
}

function preserved(before, after) {
  assert.equal(after.historyDigest, before.historyDigest, 'old history bytes must be preserved');
  assert.equal(after.exportsDigest, before.exportsDigest, 'existing export bytes must be preserved');
}

function unchanged(before, after) {
  counts(before, after);
  assert.deepEqual(after.document, before.document, 'saved document must be unchanged');
  preserved(before, after);
}

function view(state, comparison, confirmation, draft) {
  assert.equal(state.view.comparison, comparison, 'comparison visibility');
  assert.equal(state.view.confirmation, confirmation, 'explicit application confirmation');
  assert.equal(state.view.draft, draft, 'whole-document draft');
}

async function generated(driver, kind) {
  const fixture = structuredClone(await driver.prepare(kind));
  assert.ok(fixture && fixture.document && fixture.section, 'FixtureView is required');
  fixture.before = observation(fixture.before);
  assert.deepEqual(fixture.before.document, fixture.document, 'prepare baseline must follow fixture writes');
  assert.equal(fixture.output, OUTPUT, 'use the fixed original upstream raw output');
  const { start, end } = fixture.section;
  assert.ok(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < end && end <= fixture.document.body.length, 'section UTF16 range');
  await driver.act('generate-recover-read');
  const baseline = await observe(driver);
  counts(fixture.before, baseline, { generationPosts: 1, runs: 1, jobs: 1, traces: 1, providerCalls: 1 });
  assert.deepEqual(baseline.document, fixture.document, 'generation does not save the document');
  preserved(fixture.before, baseline);
  view(baseline, false, false, null);
  return { fixture, baseline, body: fixture.document.body.slice(0, start) + fixture.output + fixture.document.body.slice(end) };
}

async function action(driver, name, baseline, expectedView) {
  await driver.act(name); // Page/controller actions need not return anything.
  const state = await observe(driver);
  unchanged(baseline, state);
  if (expectedView) view(state, ...expectedView);
  return state;
}

async function draft(driver, baseline, body) {
  await action(driver, 'compare', baseline, [true, false, null]);
  await action(driver, 'request-apply', baseline, [true, true, null]);
  return action(driver, 'apply', baseline, [false, false, body]);
}

function saved(fixture, baseline, state, body) {
  counts(baseline, state, { documentPatches: 1, versions: 1 });
  assert.deepEqual(state.document, { ...fixture.document, body, revision: fixture.document.revision + 1 }, 'exactly one saved revision');
  preserved(baseline, state);
  const { start, end } = fixture.section;
  const prefix = Buffer.from(fixture.document.body.slice(0, start), 'utf8');
  const suffix = Buffer.from(fixture.document.body.slice(end), 'utf8');
  const actual = Buffer.from(state.document.body, 'utf8');
  assert.deepEqual(actual.subarray(0, prefix.length), prefix, 'unselected prefix bytes');
  assert.deepEqual(actual.subarray(actual.length - suffix.length), suffix, 'unselected suffix bytes');
}

async function success(driver) {
  const { fixture, baseline, body } = await generated(driver, 'success');
  assert.equal(fixture.section.end, fixture.document.body.length, 'success must replace the final chapter');
  assert.ok(fixture.section.start > 0, 'success must retain unselected prefix bytes');
  await action(driver, 'compare', baseline, [true, false, null]);
  await action(driver, 'request-apply', baseline, [true, true, null]);
  await action(driver, 'cancel-apply', baseline, [true, false, null]);
  await action(driver, 'apply', baseline, [true, false, null]);
  await action(driver, 'request-apply', baseline, [true, true, null]);
  await action(driver, 'apply', baseline, [false, false, body]);
  await driver.act('save');
  saved(fixture, baseline, await observe(driver), body);
}

async function same(driver) {
  const { fixture, baseline } = await generated(driver, 'same');
  assert.equal(fixture.document.body, OUTPUT, 'same must be a single plain-text section equal to the raw output');
  assert.deepEqual(fixture.section, { start: 0, end: OUTPUT.length }, 'same must select the complete plain-text section');
  await action(driver, 'compare', baseline, [true, false, null]);
  await action(driver, 'request-apply', baseline, [true, false, null]);
  await action(driver, 'apply', baseline, [true, false, null]);
  await action(driver, 'save', baseline, [true, false, null]);
}

async function stale(driver) {
  for (const kind of ['source', 'agent', 'role', 'session']) {
    for (const heldAction of ['compare', 'request-apply', 'apply']) {
      const { baseline } = await generated(driver, `stale-${kind}`);
      if (heldAction !== 'compare') await action(driver, 'compare', baseline, [true, false, null]);
      if (heldAction === 'apply') await action(driver, 'request-apply', baseline, [true, true, null]);
      // The root holds a real original read response, performs exactly one
      // original-owner source update outside the measured UI relay, records it
      // in its fixture ledger, and only then releases and awaits this action.
      // This is a response barrier, not save-transaction atomicity.
      await driver.holdCurrentReadAndMutate(kind, heldAction);
      const rejected = await observe(driver);
      counts(baseline, rejected, { versions: kind === 'source' ? 1 : 0 });
      assert.equal(rejected.view.draft, null, `${kind}/${heldAction}: late read cannot create a draft`);
      assert.equal(rejected.view.confirmation, false, `${kind}/${heldAction}: stale confirmation cleared`);
      assert.ok(rejected.view.privateCleared || !rejected.view.comparison, `${kind}/${heldAction}: private content cleared or comparison refused`);
      generationUnchanged(baseline, rejected);
      assert.equal(rejected.document.id, baseline.document.id, 'late mutation retains the pinned document identity');
      assert.equal(rejected.document.revision, baseline.document.revision + (kind === 'source' ? 1 : 0), 'only the scheduled source mutation may advance the document');
      if (kind === 'source') assert.notEqual(rejected.document.body, baseline.document.body, 'scheduled source mutation must change the document bytes');
      preserved(baseline, rejected);
      if (kind !== 'source') assert.deepEqual(rejected.document, baseline.document, `${kind} change cannot modify the document`);
      await action(driver, 'apply', rejected, [false, false, null]);
      await action(driver, 'save', rejected, [false, false, null]);
    }
  }
}

async function unknown(driver) {
  for (const [kind, concealment] of [['export', 'blur'], ['restore', 'hidden'], ['save', 'unmount']]) {
    const { baseline } = await generated(driver, `unknown-${kind}`);
    await driver.makeUnknown(kind);
    // Establish a new phase after the original unknown operation's own writes.
    const locked = await observe(driver);
    generationUnchanged(baseline, locked);
    assert.equal(locked.view.recovery, true, `${kind}: original unknown lock is visible`);
    for (const name of ['compare', 'request-apply', 'apply']) {
      const state = await action(driver, name, locked, [false, false, locked.view.draft]);
      assert.equal(state.view.recovery, true, `${kind}: application must not acknowledge the original lock`);
    }
    await driver.conceal(concealment);
    let state = await observe(driver);
    unchanged(locked, state);
    assert.equal(state.view.recovery, true, `${kind}: conceal must not unlock`);
    state = await action(driver, 'load-current', locked);
    assert.equal(state.view.recovery, true, `${kind}: reopen must not unlock`);
    for (const name of ['compare', 'request-apply', 'apply']) {
      const refused = await action(driver, name, state, [false, false, state.view.draft]);
      assert.equal(refused.view.recovery, true, `${kind}: reopened unknown operation remains locked`);
    }
  }
}

async function privacy(driver) {
  for (const concealment of ['blur', 'hidden', 'unmount']) {
    for (const phase of ['comparison', 'confirmation', 'draft']) {
      const { baseline, body } = await generated(driver, `privacy-${concealment}`);
      await action(driver, 'compare', baseline, [true, false, null]);
      if (phase !== 'comparison') await action(driver, 'request-apply', baseline, [true, true, null]);
      if (phase === 'draft') await action(driver, 'apply', baseline, [false, false, body]);
      await driver.conceal(concealment);
      const cleared = await observe(driver);
      unchanged(baseline, cleared);
      view(cleared, false, false, null);
      assert.equal(cleared.view.privateCleared, true, `${concealment}/${phase}: DOM and RAM private content cleared`);
      await driver.act('load-current');
      // conceal must settle held/aborted replies before returning. A subsequent
      // observation after reopen must not resurrect a private result or draft.
      const reopened = await observe(driver);
      unchanged(baseline, reopened);
      view(reopened, false, false, null);
      assert.equal(reopened.view.privateCleared, true, `${concealment}/${phase}: old responses cannot resurrect content`);
    }
  }
}

async function saveRecoveryAndCas(driver) {
  {
    const { fixture, baseline, body } = await generated(driver, 'lost-save');
    await draft(driver, baseline, body);
    await driver.act('save');
    const committed = await observe(driver);
    saved(fixture, baseline, committed, body);
    assert.equal(committed.view.recovery, true, 'lost committed save reply must require recovery');
    let state = await action(driver, 'save', committed);
    assert.equal(state.view.recovery, true, 'retry must not resend an unknown save');
    state = await action(driver, 'load-current', committed);
    assert.equal(state.view.recovery, true, 'GET alone must not acknowledge the lost save');
    state = await action(driver, 'ack-save', committed);
    assert.equal(state.view.recovery, false, 'explicit acknowledgement resolves the original save');
  }
  {
    const { fixture, baseline, body } = await generated(driver, 'cas-conflict');
    await action(driver, 'compare', baseline, [true, false, null]);
    await action(driver, 'request-apply', baseline, [true, true, null]);
    await driver.act('apply');
    // For cas-conflict only, the root prepare fixture schedules exactly one
    // original-owner competing update immediately after the real parent draft
    // callback returns, outside the measured UI relay. Its immutable ledger is
    // checked by the root. This observation is the save-attempt baseline.
    const remote = await observe(driver);
    view(remote, false, false, body);
    counts(baseline, remote, { versions: 1 });
    assert.equal(remote.document.id, fixture.document.id);
    assert.equal(remote.document.revision, fixture.document.revision + 1, 'CAS fixture must have one real competing revision');
    assert.notEqual(remote.document.body, body, 'CAS fixture must retain a distinct remote winner');
    await driver.act('save');
    const conflict = await observe(driver);
    counts(remote, conflict, { documentPatches: 1 });
    assert.deepEqual(conflict.document, remote.document, '409 cannot overwrite the remote winner');
    preserved(remote, conflict);
    assert.equal(conflict.view.conflict, true, 'original save must expose the CAS conflict');
    assert.equal(conflict.view.draft, body, 'conflict must retain the unsaved draft');
    const retained = await action(driver, 'save', conflict);
    assert.equal(retained.view.conflict, true);
    assert.equal(retained.view.draft, body, 'conflict draft remains until explicit reread');
    const reloaded = await action(driver, 'load-current', conflict);
    assert.equal(reloaded.view.conflict, false, 'explicit reread resolves conflict view');
    assert.ok(reloaded.view.draft === null || reloaded.view.draft === remote.document.body, 'explicit reread drops the conflicting draft');
  }
}

export const GENERATION_APPLICATION_SCENARIO_GROUPS = Object.freeze([
  Object.freeze({ name: 'success', run: success }),
  Object.freeze({ name: 'same', run: same }),
  Object.freeze({ name: 'stale', run: stale }),
  Object.freeze({ name: 'unknown', run: unknown }),
  Object.freeze({ name: 'privacy', run: privacy }),
  Object.freeze({ name: 'save-recovery-and-cas', run: saveRecoveryAndCas }),
]);

export async function runGenerationApplicationScenarios(driver) {
  for (const method of ['prepare', 'act', 'observe', 'holdCurrentReadAndMutate', 'makeUnknown', 'conceal']) {
    assert.equal(typeof driver?.[method], 'function', `Driver.${method} is required`);
  }
  assert.ok(driver.step === undefined || typeof driver.step === 'function', 'Driver.step must be a function when supplied');
  const completed = [];
  for (const group of GENERATION_APPLICATION_SCENARIO_GROUPS) {
    let started = false, finished = false, failed = false, failure;
    const execute = async () => {
      assert.equal(started, false, `${group.name}: step may invoke its callback only once`);
      started = true;
      try { await group.run(driver); finished = true; }
      catch (error) { failed = true; failure = error; throw error; }
    };
    if (driver.step) await driver.step(group.name, execute);
    else await execute();
    if (failed) throw failure; // A step wrapper cannot swallow a refusal.
    assert.ok(started && finished, `${group.name}: step must await the complete scenario`);
    completed.push(group.name);
  }
  return Object.freeze(completed);
}
