import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--root-af233']);
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
const root = process.cwd(), parent = join(root, '.artifacts/auto-ai-program-20261105/AF-233'); mkdirSync(parent, { recursive: true });
const artifact = mkdtempSync(join(parent, 'acceptance-'));
const consumer = realpathSync(mkdtempSync('/private/tmp/aij-af233-packed-')); mkdirSync(join(consumer, 'packs'));
const run = (binary, args, cwd = root, env = process.env, timeout = 120000) => {
  const child = spawnSync(binary, args, { cwd, env, encoding: 'utf8', timeout, maxBuffer: 4 * 1024 * 1024 });
  if (child.status !== 0) { writeFileSync(join(artifact, 'failure.log'), (child.stdout ?? '') + '\n' + (child.stderr ?? ''), { mode: 0o600 }); throw Error('AF233_ACTUAL_ACCEPTANCE_FAILED: ' + artifact); }
  return child.stdout;
};
try {
  const capabilities = run('/usr/local/bin/orca', ['computer', 'capabilities', '--json']);
  const permissions = run('/usr/local/bin/orca', ['computer', 'permissions', '--json']);
  writeFileSync(join(artifact, 'native-capabilities.json'), capabilities, { mode: 0o600 });
  writeFileSync(join(artifact, 'native-permissions.json'), permissions, { mode: 0o600 });
  const c = JSON.parse(capabilities), p = JSON.parse(permissions); assert.equal(c.ok, true); assert.equal(p.ok, true);
  assert.equal(c.result.supports.actions.pressKey, true); assert.equal(c.result.supports.observation.screenshot, true);
  for (const id of ['accessibility', 'screenshots']) assert.equal(p.result.permissions.find(row => row.id === id)?.status, 'granted');
  const desktopCode = "import plistlib,subprocess,json; r=plistlib.loads(subprocess.check_output(['/usr/sbin/ioreg','-n','Root','-d1','-a'])); rows=[]\ndef walk(v):\n if isinstance(v,dict):\n  if 'kCGSSessionOnConsoleKey' in v or 'CGSSessionScreenIsLocked' in v: rows.append(v)\n  for x in v.values(): walk(x)\n elif isinstance(v,list):\n  for x in v: walk(x)\nwalk(r);print(json.dumps({'consoleObserved':bool(rows),'screenLocked':any(v.get('CGSSessionScreenIsLocked') is True for v in rows)}))";
  const desktop = run('/usr/bin/python3', ['-c', desktopCode]);
  writeFileSync(join(artifact, 'native-desktop-state.json'), desktop, { mode: 0o600 });
  const visibleDesktop = JSON.parse(desktop); assert.equal(visibleDesktop.consoleObserved, true);
  assert.equal(visibleDesktop.screenLocked, false, 'AF233_NATIVE_DESKTOP_LOCKED_UNLOCK_MAC_REQUIRED');
  for (const name of ['contracts', 'sdk']) run('pnpm', ['pack', '--pack-destination', join(consumer, 'packs')], join(root, 'packages', name));
  const packs = readdirSync(join(consumer, 'packs')).filter(name => name.endsWith('.tgz') && !name.startsWith('._')); assert.equal(packs.length, 2);
  writeFileSync(join(consumer, 'package.json'), '{"private":true,"type":"module"}'); writeFileSync(join(consumer, '.af233-owned'), 'AF-233\n');
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...packs.map(name => join(consumer, 'packs', name))], consumer);
  const log = run(process.execPath, ['--test', '--test-reporter=tap', 'scripts/verification/client-document-generation-ui-live.test.mjs'], root,
    { ...process.env, AIJ_AF233_ROOT_ACCEPTANCE: 'true', AIJ_AF233_PACKED_CONSUMER: consumer, AIJ_AF233_ROOT_ARTIFACT: artifact }, 900000);
  writeFileSync(join(artifact, 'live.log'), log, { mode: 0o600 });
  for (const pattern of [/# tests 1\b/, /# pass 1\b/, /# fail 0\b/, /# skipped 0\b/]) assert.match(log, pattern);
  console.log(JSON.stringify({ task: 'AF-233', status: 'PASS', artifact, ownerAcceptance: 'PENDING' }));
} finally { assert.match(consumer, /^\/private\/tmp\/aij-af233-packed-[A-Za-z0-9]+$/); rmSync(consumer, { recursive: true, force: false }); }
