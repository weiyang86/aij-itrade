// B5 dedicated SMTP receiver. Standard smtp-server; no relay/outbound transport.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SMTPServer } from 'smtp-server';
import { root, directory, paths, assertPrivatePath, loadTestState, privateJson } from './test-config.mjs';
import { assertPortAvailable } from '../port-availability.mjs';

const script = fileURLToPath(import.meta.url), dir = resolve(directory, 'smtp'), inbox = resolve(dir, 'inbox');
const stateFile = resolve(dir, 'runtime.json'), configFile = resolve(dir, 'receiver.json');
const port = 4777, host = '127.0.0.1', user = 'ai-itrade-test';
const action = process.argv[2];
assert.equal(process.argv.length, 3); assert.ok(['start', 'serve', 'stop', 'status'].includes(action));
loadTestState(); assertPrivatePath(dir); mkdirSync(inbox, { recursive: true, mode: 0o700 });
function owned(state) {
  try {
    assert.equal(state.repository, root);
    assert.equal(execFileSync('ps', ['-p', String(state.pid), '-o', 'lstart='], { encoding: 'utf8' }).trim(), state.born);
    assert.ok(execFileSync('ps', ['-p', String(state.pid), '-o', 'args='], { encoding: 'utf8' }).includes(script + ' serve'));
    assert.ok(execFileSync('lsof', ['-a', '-p', String(state.pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).includes('n' + root + '\n'));
    return true;
  } catch { return false; }
}
if (action === 'stop') {
  const state = JSON.parse(readFileSync(stateFile, 'utf8')); assert.ok(owned(state), 'SMTP process ownership mismatch');
  process.kill(state.pid, 'SIGTERM'); console.log(JSON.stringify({ status: 'STOP_REQUESTED', pid: state.pid }));
} else if (action === 'status') {
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null;
  console.log(JSON.stringify({ status: state && owned(state) ? 'RUNNING' : 'STOPPED', host, port }));
} else if (action === 'start') {
  assert.ok(!existsSync(stateFile) || !owned(JSON.parse(readFileSync(stateFile, 'utf8'))), 'Owned SMTP receiver already running');
  await assertPortAvailable(port);
  if (!existsSync(configFile)) privateJson(configFile, { repository: root, project: 'ai-itrade', environment: 'test', host, port, user, password: randomBytes(32).toString('hex') }, true);
  const config = JSON.parse(readFileSync(configFile, 'utf8'));
  assert.equal(config.repository, root); assert.equal(config.project, 'ai-itrade'); assert.equal(config.environment, 'test');
  // Update only project-private ignored values, never output credentials.
  const { values } = loadTestState();
  Object.assign(values, { CLIENT_AUTH_NOTIFICATION_ADAPTER: 'local-smtp', AIJ_TEST_SMTP_HOST: host, AIJ_TEST_SMTP_PORT: String(port), AIJ_TEST_SMTP_USER: user,
    AIJ_TEST_SMTP_SECRET_REF: 'env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD', AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD: config.password });
  writeFileSync(paths.env, Object.entries(values).map(([key, value]) => key + '=' + value).join('\n') + '\n', { mode: 0o600 });
  const fd = openSync(resolve(dir, 'receiver.log'), 'a', 0o600);
  const child = spawn(process.execPath, [script, 'serve'], { cwd: root, detached: true, stdio: ['ignore', fd, fd] }); child.unref();
  console.log(JSON.stringify({ status: 'START_REQUESTED', pid: child.pid, host, port, outboundRelay: false }));
} else {
  const config = JSON.parse(readFileSync(configFile, 'utf8')); assert.equal(config.repository, root);
  function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); }
  const server = new SMTPServer({ name: 'ai-itrade-test', secure: false, disabledCommands: ['STARTTLS'], allowInsecureAuth: true,
    authOptional: false, logger: false, size: 64 * 1024, maxClients: 8,
    onConnect(session, callback) { callback(session.remoteAddress === host || session.remoteAddress === '::ffff:127.0.0.1' ? undefined : new Error('Loopback only')); },
    onAuth(auth, _session, callback) { if (!same(auth.username, user) || !same(auth.password, config.password)) return callback(new Error('Authentication rejected')); callback(null, { user }); },
    onMailFrom(address, _session, callback) { callback(address.address === 'noreply@example.test' ? undefined : new Error('Synthetic sender required')); },
    onRcptTo(address, _session, callback) { callback(/^[A-Za-z0-9._+-]+@example\.test$/.test(address.address) ? undefined : new Error('Synthetic recipient required')); },
    onData(stream, session, callback) {
      const chunks = []; let size = 0;
      stream.on('data', chunk => { size += chunk.length; if (size <= 64 * 1024) chunks.push(chunk); });
      stream.on('error', () => callback(new Error('Receipt failed')));
      stream.on('end', () => {
        if (stream.sizeExceeded || size > 64 * 1024) return callback(new Error('Message too large'));
        try { privateJson(resolve(inbox, randomUUID() + '.json'), { receivedAt: new Date().toISOString(), envelope: session.envelope, raw: Buffer.concat(chunks).toString('base64') }, true); callback(null, 'Stored in isolated test inbox'); }
        catch { callback(new Error('Receipt failed')); }
      });
    }
  });
  server.on('error', () => { console.error('Local SMTP receiver failed'); process.exitCode = 1; });
  server.listen(port, host, () => {
    privateJson(stateFile, { repository: root, project: 'ai-itrade', environment: 'test', pid: process.pid, born: execFileSync('ps', ['-p', String(process.pid), '-o', 'lstart='], { encoding: 'utf8' }).trim(), host, port });
    console.log(JSON.stringify({ status: 'LISTENING', host, port, outboundRelay: false }));
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close(() => process.exit(0)));
}
