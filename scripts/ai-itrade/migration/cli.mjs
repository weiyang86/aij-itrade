#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstat, mkdir } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, makeBundle, openBundle, sealBundle, validateBundle } from './format.mjs';
import { createClient } from './http.mjs';
import { lockedJournal, privateJsonRead, privateJsonWrite, privateRead, privateWrite, publicJsonRead } from './private-io.mjs';

const help = `AI-iTrade business migration · Node 24
  inspect --package FILE.aitrade --key FILE.key
  export --profile PRIVATE.json --selection SELECTION.json --source-sha SHA --out-dir DIR
  plan --package FILE.aitrade --key FILE.key --profile PRIVATE.json --out PLAN.json
  apply --package FILE.aitrade --key FILE.key --profile PRIVATE.json --plan PLAN.json --journal JOURNAL.json --execute [--allow-production]
  reconcile --package FILE.aitrade --key FILE.key --profile PRIVATE.json --plan PLAN.json --journal JOURNAL.json --mappings MAPPINGS.json
  extract --package FILE.aitrade --key FILE.key --out-dir DIR
For the committed synthetic sample, replace --package/--key with --example examples/three-industries.json.
Export requires an explicit selection; no implicit whole-database operation. Run plan before apply.
Credentials: private JSON {"email":"...","password":"..."}; never pass secrets as CLI arguments.
`;
function args(argv) {
  const [command = 'help', ...rest] = argv, options = {};
  const booleans = new Set(['execute', 'allow-production']);
  for (let i = 0; i < rest.length; i++) {
    assert.match(rest[i], /^--[a-z-]+$/, 'MIGRATION_ARGUMENT'); const name = rest[i].slice(2);
    assert.ok(!Object.hasOwn(options, name), 'MIGRATION_DUPLICATE_ARGUMENT');
    if (booleans.has(name)) options[name] = true;
    else { const value = rest[++i]; assert.ok(value && !value.startsWith('--'), 'MIGRATION_ARGUMENT_VALUE'); options[name] = value; }
  }
  const allowed = {
    help: [], inspect: ['package', 'key', 'example'], export: ['profile', 'selection', 'source-sha', 'out-dir'],
    plan: ['package', 'key', 'example', 'profile', 'out'],
    apply: ['package', 'key', 'example', 'profile', 'plan', 'journal', 'execute', 'allow-production'],
    reconcile: ['package', 'key', 'example', 'profile', 'plan', 'journal', 'mappings'],
    extract: ['package', 'key', 'example', 'out-dir'],
  };
  assert.ok(Object.hasOwn(allowed, command) && Object.keys(options).every(k => allowed[command].includes(k)), 'MIGRATION_UNKNOWN_ARGUMENT');
  return { command, options };
}
function required(o, k) { assert.ok(typeof o[k] === 'string' && o[k].length > 0, 'MIGRATION_REQUIRED_' + k.toUpperCase()); return o[k]; }
/** Private exports/journals cannot accidentally become unignored repository content. */
export async function assertPrivateOutput(path) {
  path = resolve(path); let cursor = dirname(path);
  while (true) {
    try {
      await lstat(join(cursor, '.git'));
      try { execFileSync('git', ['check-ignore', '--quiet', '--', path], { cwd: cursor, stdio: 'ignore' }); }
      catch { throw new Error('MIGRATION_OUTPUT_MUST_BE_GIT_IGNORED'); }
      return;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const parent = dirname(cursor); if (parent === cursor) return; cursor = parent;
  }
}
async function bundleInput(o) {
  if (o.example) {
    assert.ok(!o.package && !o.key, 'MIGRATION_INPUT_AMBIGUOUS');
    const b = validateBundle(await publicJsonRead(o.example, 128 * 1024 * 1024));
    assert.equal(b.classification, 'synthetic', 'MIGRATION_PUBLIC_INPUT_MUST_BE_SYNTHETIC'); return b;
  }
  return openBundle(await privateRead(required(o, 'package')), await privateRead(required(o, 'key'), 32));
}
function overview(b) { return { packageId: b.packageId, classification: b.classification, createdAt: b.createdAt, counts: b.completeness.counts, files: b.assets.length, archivalOnly: b.completeness.archivalOnly }; }
export async function main(argv) {
  const { command, options: o } = args(argv);
  if (command === 'help') return help;
  if (command === 'export') {
    const sha = required(o, 'source-sha'); assert.match(sha, /^[a-f0-9]{40}$/);
    const out = resolve(required(o, 'out-dir')); await assertPrivateOutput(join(out, 'manifest.json'));
    // Refuse an existing delivery directory: never mix exports or overwrite keys.
    await mkdir(out, { mode: 0o700 });
    const selection = await publicJsonRead(required(o, 'selection'));
    const { client, readContext } = await createClient(required(o, 'profile'));
    const { exportBusiness } = await import('./export.mjs');
    const bundle = makeBundle(await exportBusiness({ client, context: await readContext(), selection, sourceSha: sha }));
    const { bytes, key } = sealBundle(bundle), prefix = bundle.packageId.slice(0, 16);
    const packagePath = join(out, prefix + '.aitrade'), keyPath = join(out, prefix + '.key');
    await privateWrite(packagePath, bytes); await privateWrite(keyPath, key);
    const manifest = { ...overview(bundle), encryptedSha256: digest(bytes), encryptedBytes: bytes.length, packageFile: prefix + '.aitrade', keyFile: prefix + '.key', sourceSha: sha };
    await privateJsonWrite(join(out, 'manifest.json'), manifest);
    return { status: 'EXPORTED', ...manifest, packagePath, keyPath };
  }
  const bundle = await bundleInput(o);
  if (command === 'inspect') return { status: 'VALID', ...overview(bundle) };
  if (command === 'extract') {
    const out = resolve(required(o, 'out-dir')); await assertPrivateOutput(join(out, 'index.json')); await mkdir(out, { mode: 0o700 });
    const files = [];
    for (const asset of bundle.assets) {
      const extension = extname(asset.originalName).match(/^\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '.bin';
      const name = asset.key + extension; await privateWrite(join(out, name), Buffer.from(asset.data, 'base64'));
      files.push({ key: asset.key, file: name, originalName: asset.originalName, sha256: asset.sha256, mimeType: asset.mimeType });
    }
    await privateJsonWrite(join(out, 'business-snapshot.json'), bundle);
    await privateJsonWrite(join(out, 'index.json'), { packageId: bundle.packageId, files });
    return { status: 'EXTRACTED', files: files.length, directory: out };
  }
  const { planImport, executeImport, reconcileImport } = await import('./import.mjs');
  const { client, readContext } = await createClient(required(o, 'profile'));
  const target = await readContext(), plan = planImport(bundle, target);
  if (command === 'plan') {
    const path = required(o, 'out'); await assertPrivateOutput(path); await privateJsonWrite(path, plan);
    return { status: 'PLANNED_NO_BUSINESS_WRITES', packageId: bundle.packageId, planHash: plan.planHash, counts: plan.counts, target: plan.target };
  }
  const saved = await privateJsonRead(required(o, 'plan'));
  assert.deepEqual(saved, plan, 'MIGRATION_PLAN_CHANGED_REPLAN_REQUIRED');
  if (command === 'apply') assert.equal(o.execute, true, 'MIGRATION_EXECUTE_ACK_REQUIRED');
  const path = required(o, 'journal'); await assertPrivateOutput(path);
  const result = await lockedJournal(path, journal => command === 'apply'
    ? executeImport(bundle, { client, target, journal, planHash: plan.planHash, allowProduction: o['allow-production'] === true })
    : privateJsonRead(required(o, 'mappings')).then(mappings => reconcileImport(bundle, { client, target, journal, planHash: plan.planHash, mappings })));
  return { ...result, journalPath: resolve(path), packageId: bundle.packageId, planHash: plan.planHash };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(process.argv.slice(2)); console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    if (['UNKNOWN', 'PARTIAL'].includes(result?.status)) process.exitCode = 2;
  }
  catch (error) {
    const reason = /^(?:MIGRATION|IMPORT|EXPORT)_[A-Z0-9_]+/.exec(String(error.message))?.[0] ?? 'MIGRATION_FAILED';
    console.error(JSON.stringify({ status: 'STOPPED', code: error.code ?? 'MIGRATION_FAILED', reason, ...(error.endpoint ? { endpoint: error.endpoint } : {}) })); process.exitCode = 1;
  }
}
