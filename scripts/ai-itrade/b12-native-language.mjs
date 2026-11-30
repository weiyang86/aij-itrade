// Root-only native Orca browser checks; source data and Run ownership stay with the original APIs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
const mode = process.argv[2]; assert.equal(process.argv.length, 3); assert.ok(['--check', '--final'].includes(mode));
const page = '99bec08c-95bf-412b-80bd-e2860212b6bd';
const state = JSON.parse(readFileSync(resolve(directory, 'B12-languages-b12-five.json'), 'utf8'));
assert.equal(state.status, 'HTTP_CHAIN_VERIFIED');
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
if (mode === '--final') assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), '');
const checks = []; let stage = 'start';
function browser(args) {
  const result = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 2 ** 21 }));
  assert.equal(result.ok, true, 'Orca native step failed: ' + args[0]); return result.result;
}
try {
  for (const [code, row] of Object.entries(state.rows)) for (const width of [1440, 390]) {
    stage = code + '-' + width;
    await withTestDatabase(async () => {});
    const url = 'http://127.0.0.1:4775/ai-itrade/marketing?' + new URLSearchParams({ recordId: row.recordId, enterpriseId: state.context.enterpriseId });
    browser(['goto', '--page', page, '--url', url]);
    browser(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    browser(['wait', '--page', page, '--selector', '[aria-label="AI 营销文案与结果版本"] textarea', '--timeout', '15000']);
    browser(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    const snapshot = browser(['snapshot', '--page', page, '--interactive']);
    const editor = Object.entries(snapshot.refs).find(([, value]) => value.role === 'textbox' && value.name === '审阅文案');
    assert.ok(editor); browser(['focus', '--page', page, '--element', '@' + editor[0]]);
    const result = browser(['eval', '--page', page, '--expression', '(()=>{const s=document.querySelector("[aria-label=\\"AI 营销文案与结果版本\\"]");return {url:location.href,width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,selects:[...s.querySelectorAll("select")].map(x=>x.value),text:s.querySelector("textarea")?.value}})()']);
    const actual = JSON.parse(result.result);
    assert.equal(actual.width, width); assert.ok(actual.scrollWidth <= width + 1);
    assert.equal(new URL(actual.url).searchParams.get('recordId'), row.recordId);
    assert.ok(actual.selects.includes(row.language) && actual.selects.includes('2'));
    assert.equal(createHash('sha256').update(actual.text).digest('hex'), row.savedEditSha256);
    let screenshot;
    if (mode === '--final') {
      const shot = browser(['screenshot', '--page', page]);
      screenshot = resolve(root, '.artifacts/itrade-test/B12-marketing-' + code + '-' + width + '.png');
      copyFileSync(shot.path, screenshot);
    }
    checks.push({ code, language: row.language, width, actualHeight: actual.height, recordId: row.recordId,
      runId: row.runId, revision: 2, renderedTextMatchesSavedVersion: true, sourceSha, screenshot, status: 'PASS' });
  }
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
const result = { status: checks.length === 10 && checks.every(row => row.status === 'PASS') ? 'PASS' : 'FAIL', sourceSha, checks,
  actualLayer: 'native Orca original product pages, precise server version text and selected language', modelRequests: 0,
  visualReview: 'Coordinator must inspect saved screenshots separately; viewport assertions alone are not visual acceptance' };
writeFileSync(resolve(root, '.artifacts/itrade-test/B12-native-languages' + (mode === '--final' ? '-final' : '') + '.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, checks: checks.length, stage, sourceSha, modelRequests: 0 }));
