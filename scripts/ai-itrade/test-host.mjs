import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { assertPortAvailable } from '../port-availability.mjs';

const file = fileURLToPath(import.meta.url), output = resolve(root, '.artifacts/itrade-test');
const stateFile = resolve(output, 'runtime.json');
const [action] = process.argv.slice(2);
assert.equal(process.argv.length, 3); assert.ok(['start', 'serve', 'stop'].includes(action));
mkdirSync(output, { recursive: true });
function ownedProcess(state) {
  try {
    const args = execFileSync('ps', ['-p', String(state.managerPid), '-o', 'args='], { encoding: 'utf8' });
    const born = execFileSync('ps', ['-p', String(state.managerPid), '-o', 'lstart='], { encoding: 'utf8' }).trim();
    const cwd = execFileSync('lsof', ['-a', '-p', String(state.managerPid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' });
    return args.includes(file + ' serve') && born === state.born && cwd.includes('n' + root + '\n');
  } catch { return false; }
}
if (action === 'stop') {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'));
  assert.equal(state.repository, root); assert.ok(ownedProcess(state), 'Runtime identity mismatch; refusing stop');
  process.kill(state.managerPid, 'SIGTERM'); console.log(JSON.stringify({ status: 'STOP_REQUESTED', managerPid: state.managerPid }));
} else if (action === 'start') {
  if (existsSync(stateFile) && ownedProcess(JSON.parse(readFileSync(stateFile, 'utf8')))) throw new Error('Owned test host already running');
  await withTestDatabase(async () => {});
  await assertPortAvailable(4775); await assertPortAvailable(4776);
  const fd = openSync(resolve(output, 'host.log'), 'a', 0o600);
  const child = spawn(process.execPath, [file, 'serve'], { cwd: root, detached: true, stdio: ['ignore', fd, fd] }); child.unref();
  console.log(JSON.stringify({ status: 'START_REQUESTED', managerPid: child.pid, webUrl: 'http://127.0.0.1:4775', apiUrl: 'http://127.0.0.1:4776/api', log: resolve(output, 'host.log') }));
} else {
  const { values } = loadTestState();
  await withTestDatabase(async () => {});
  const environment = { ...process.env, ...values, AIJ_NEXT_DIST_DIR: '.next-af-itrade' };
  const children = ['api', 'web'].map(app => spawn(process.execPath, [resolve(root, 'scripts/run-app.mjs'), app, 'dev'], { cwd: root, env: environment, stdio: 'inherit' }));
  const state = { repository: root, managerPid: process.pid, children: children.map(c => c.pid), born: execFileSync('ps', ['-p', String(process.pid), '-o', 'lstart='], { encoding: 'utf8' }).trim(),
    sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), environment: 'test', database: 'ai_itrade_test', databasePort: 55440,
    webUrl: values.WEB_URL, apiUrl: values.NEXT_PUBLIC_API_URL, node: process.versions.node };
  writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 }); console.log(JSON.stringify(state));
  let stopping = false;
  function stop() { if (!stopping) { stopping = true; for (const child of children) child.kill('SIGTERM'); } }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop);
  for (const child of children) {
    child.once('error', () => { process.exitCode = 1; stop(); });
    child.once('exit', code => { if (!stopping) { process.exitCode = code || 1; stop(); } });
  }
}
