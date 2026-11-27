import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'apps/api/tsconfig.json', transpileOnly: true });
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../../../apps/api/src/app.module.ts');
const { TransformInterceptor } = require('../../../apps/api/src/common/interceptors/transform.interceptor.ts');
const { correlateRequest } = require('../../../apps/api/src/common/interceptors/correlation.interceptor.ts');
const environment = require('../../runtime-environment.cjs');
const next = createRequire(resolve('apps/web/package.json'))('next');
const nextFiles = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'].map(path => ({ path, original: readFileSync(path, 'utf8'), generated: null }));

let handle = (_req, res) => { res.statusCode = 503; res.end('Preparing'); };
const web = createServer((req, res) => handle(req, res));
web.listen(0, '127.0.0.1'); await once(web, 'listening');
const webPort = web.address().port;
const config = {
  RUNTIME_PROFILE: 'project', AIJ_PROJECT_ROOT: process.cwd(), PROJECT_ID: 'ai-itrade', APP_ENV: 'test',
  WEB_PORT: String(webPort), API_PORT: '4856', WEB_URL: 'http://127.0.0.1:' + webPort,
  NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4856/api', JWT_ISSUER: 'urn:aij:ai-itrade:test:api', COOKIE_PREFIX: 'ai_itrade_test',
  LOCAL_STORAGE_ROOT: '.artifacts/ai-itrade/test/storage', ENABLED_PLUGINS: 'ai-itrade',
  AUTH_ENABLED: 'false', CLIENT_AUTH_ENABLED: 'false', DATABASE_ENABLED: 'false', STORAGE_ENABLED: 'false', ASYNC_RUNTIME_ENABLED: 'false'
};
const runtime = environment.resolveRuntimeEnvironment({ ...config, NODE_ENV: 'test' });
const api = await NestFactory.create(AppModule.forRoot(runtime), { logger: false, abortOnError: false });
api.setGlobalPrefix('api');
api.use((req, res, done) => { correlateRequest(req, res); done(); });
api.enableCors({ origin: config.WEB_URL, credentials: true });
api.useGlobalInterceptors(new TransformInterceptor());
await api.listen(0, '127.0.0.1');
const apiPort = api.getHttpServer().address().port;
Object.assign(process.env, config, { API_PORT: String(apiPort), NEXT_PUBLIC_API_URL: 'http://127.0.0.1:' + apiPort + '/api', NODE_ENV: 'development', AIJ_NEXT_DIST_DIR: '.next-af-it002' });
const app = next({ dev: true, dir: resolve('apps/web'), hostname: '127.0.0.1', port: webPort, webpack: true });
let closing;
async function close() {
  if (closing) return closing;
  closing = (async () => {
    web.closeAllConnections(); await new Promise(done => web.close(done)); await app.close(); await api.close();
    for (const file of nextFiles) {
      if (file.generated !== null && readFileSync(file.path, 'utf8') === file.generated) writeFileSync(file.path, file.original);
    }
  })();
  return closing;
}
process.once('SIGTERM', () => { void close().then(() => process.exit(0)); });
process.once('SIGINT', () => { void close().then(() => process.exit(0)); });
try {
  await app.prepare(); handle = app.getRequestHandler();
  nextFiles.forEach(file => { file.generated = readFileSync(file.path, 'utf8'); });
  for (const path of ['/admin/plugins/ai-itrade', '/ai-itrade']) {
    const response = await fetch(config.WEB_URL + path, { signal: AbortSignal.timeout(90000) });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /AI-iTrade/);
    console.log(JSON.stringify({ route: path, status: response.status }));
  }
  console.log(JSON.stringify({ webUrl: config.WEB_URL, apiUrl: process.env.NEXT_PUBLIC_API_URL, ports: 'ephemeral', database: 'not-configured', readiness: 'NOT_VERIFIED' }));
  if (process.argv.includes('--hold')) await new Promise(done => process.once('SIGUSR2', done));
} finally { await close(); }
// Next development watchers can outlive closed HTTP servers; this command owns this process only.
process.exit(0);
