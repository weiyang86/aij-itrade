import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const directory = '.artifacts/itrade-host';
mkdirSync(directory, { recursive: true });
const cases = [
  ['admin-page', 'http://127.0.0.1:4775/admin/plugins/ai-itrade', 200],
  ['client-page', 'http://127.0.0.1:4775/ai-itrade', 200],
  ['process-health', 'http://127.0.0.1:4776/api/health', 200],
  ['plugin-health', 'http://127.0.0.1:4776/api/plugins/ai-itrade/health', 200],
  ['database-ready', 'http://127.0.0.1:4776/api/ready', 200],
  ['admin-anonymous', 'http://127.0.0.1:4776/api/plugins/ai-itrade/admin/context', 401],
  ['client-anonymous', 'http://127.0.0.1:4776/api/client/plugins/ai-itrade/context', 401]
];
const results = [];
for (const [id, url, expected] of cases) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'x-correlation-id': 'itrade-live-' + id } });
    const text = await response.text();
    let body; try { body = JSON.parse(text); } catch { body = undefined; }
    results.push({ id, url, expected, actual: response.status, pass: response.status === expected,
      correlationId: response.headers.get('x-correlation-id'), cacheControl: response.headers.get('cache-control'), ...(body ? { body } : { pageContainsProduct: text.includes('AI-iTrade') }) });
  } catch (error) { results.push({ id, url, expected, pass: false, error: error.message }); }
}
const report = { at: new Date().toISOString(), sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), workingTreeCandidate: true,
  installedNext: JSON.parse(readFileSync('node_modules/next/package.json', 'utf8')).version,
  status: results.every(r => r.pass) ? 'PASS' : 'INCOMPLETE', results };
writeFileSync(directory + '/live-report.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
process.exitCode = report.status === 'PASS' ? 0 : 1;
