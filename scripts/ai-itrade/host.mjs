import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPortAvailable } from '../port-availability.mjs';

// This mode starts an honest, fail-closed entry host. It never provisions a database or identity.
if (process.argv[2] !== '--unconfigured') throw new Error('Usage: node scripts/ai-itrade/host.mjs --unconfigured');
if (process.versions.node.split('.')[0] !== '24') throw new Error('Node24 required');
const root = fileURLToPath(new URL('../../', import.meta.url));
const projectRoot = resolve(root, '.local-data/ai-itrade/entry-host');
const artifactRoot = resolve(root, '.artifacts/itrade-host');
await assertPortAvailable(4775); await assertPortAvailable(4776);
mkdirSync(projectRoot, { recursive: true, mode: 0o700 });
mkdirSync(artifactRoot, { recursive: true, mode: 0o700 });
const environment = {
  ...process.env, RUNTIME_PROFILE: 'project', AIJ_PROJECT_ROOT: projectRoot, PROJECT_ID: 'ai-itrade', APP_ENV: 'development',
  WEB_PORT: '4775', API_PORT: '4776', WEB_URL: 'http://127.0.0.1:4775', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api',
  JWT_ISSUER: 'urn:aij:ai-itrade:development:api', COOKIE_PREFIX: 'ai_itrade_development',
  LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/development/storage', ENABLED_PLUGINS: 'ai-itrade',
  AUTH_ENABLED: 'false', CLIENT_AUTH_ENABLED: 'false', DATABASE_ENABLED: 'false', STORAGE_ENABLED: 'false', ASYNC_RUNTIME_ENABLED: 'false',
  DATABASE_URL: '', TEST_DATABASE_URL: '', JWT_SECRET: '', CLIENT_JWT_SECRET: '', CLIENT_AUTH_RATE_LIMIT_SECRET: '', CLIENT_AUTH_TOKEN_SECRET: '',
  AIJ_NEXT_DIST_DIR: '.next-af-itrade'
};
const children = ['api', 'web'].map(application => spawn(process.execPath, [resolve(root, 'scripts/run-app.mjs'), application, 'dev'], {
  cwd: root, env: environment, stdio: 'inherit'
}));
const state = { managerPid: process.pid, children: children.map(c => c.pid), repository: root, sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(),
  workingTreeCandidate: true, node: process.versions.node, mode: 'unconfigured', database: 'not-configured',
  webUrl: environment.WEB_URL, apiUrl: environment.NEXT_PUBLIC_API_URL };
writeFileSync(resolve(artifactRoot, 'runtime.json'), JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(state));
let stopping = false;
function stop() { if (!stopping) { stopping = true; for (const child of children) child.kill('SIGTERM'); } }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
for (const child of children) {
  child.once('error', error => { console.error(error.message); process.exitCode = 1; stop(); });
  child.once('exit', code => { if (!stopping) { process.exitCode = code || 1; stop(); } });
}
