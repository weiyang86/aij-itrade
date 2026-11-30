// Root-only read-only native screenshots. No credential handling, model requests or business writes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
const mode = process.argv[2]; assert.equal(process.argv.length, 3); assert.ok(['--check', '--final'].includes(mode));
const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
if (mode === '--final') assert.equal(git(['status', '--porcelain']), '');
const sourceSha = git(['rev-parse', 'HEAD']), checks = [];
const client = '99bec08c-95bf-412b-80bd-e2860212b6bd', admin = 'd08fbbdd-e294-454a-8e93-8f22b739cd33';
const enterprise = '25584760-4e63-5b97-ade6-0bfb654f1e75';
const cases = [
  { name: 'collaboration', page: client, path: '/ai-itrade/marketing-collaboration?recordId=f2efae22-c5cf-493e-96e1-b225222e0556&enterpriseId=' + enterprise,
    selector: '[aria-label="营销任务协作分派"] select:not([disabled])', text: '不附送操作、审核或导出权限', focus: { role: 'combobox', name: '当前企业有效成员' } },
  { name: 'overview', page: client, path: '/ai-itrade/business-overview', selector: '[aria-label="当前企业业务处理工作台"]', text: '发布记录数',
    focus: { role: 'button', name: '发布记录数' } },
  { name: 'admin', page: admin, path: '/admin/plugins/ai-itrade',
    selector: '[aria-label="贸易文档当前有效记录总量"] button:not([disabled])', text: '来自该功能原台账' },
  { name: 'register', page: client, path: '/client/register', selector: 'input[autocomplete="email"]', text: '注册' },
  { name: 'forgot-password', page: client, path: '/client/forgot-password', selector: 'input[autocomplete="email"]', text: '密码' },
];
const browser = args => {
  const out = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 2 ** 21 }));
  assert.equal(out.ok, true, args[0]); return out.result;
};
let stage = 'start';
try {
  for (const c of cases) for (const width of [1440, 390]) {
    stage = c.name + '-' + width;
    browser(['goto', '--page', c.page, '--url', 'http://127.0.0.1:4775' + c.path]);
    browser(['viewport', '--page', c.page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    browser(['wait', '--page', c.page, ...(c.selector ? ['--selector', c.selector] : ['--text', c.text]), '--timeout', '15000']);
    browser(['wait', '--page', c.page, '--text', c.text, '--timeout', '15000']);
    browser(['scroll', '--page', c.page, '--direction', 'up', '--amount', '20000']);
    // Cold Next navigation can complete after goto and reset Orca's viewport again.
    // Reapply after real content is ready, then verify the actual CSS viewport.
    browser(['viewport', '--page', c.page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    if (c.focus) {
      const snapshot = browser(['snapshot', '--page', c.page, '--interactive']);
      const ref = Object.entries(snapshot.refs).find(([, value]) => value.role === c.focus.role && value.name.startsWith(c.focus.name));
      assert.ok(ref); browser(['focus', '--page', c.page, '--element', '@' + ref[0]]);
    }
    const read = browser(['eval', '--page', c.page, '--expression', '({url:location.href,width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,text:document.body.innerText})']);
    const dom = JSON.parse(read.result);
    assert.equal(dom.width, width); assert.ok(dom.scrollWidth <= width + 1); assert.ok(dom.text.includes(c.text));
    if (c.name === 'overview') for (const text of ['营销任务', '贸易文档', '发布记录数', '线索记录数']) assert.ok(dom.text.includes(text));
    if (c.name === 'collaboration') assert.ok(dom.text.includes('暂无协作分派'));
    let screenshot;
    if (mode === '--final') {
      const shot = browser(['screenshot', '--page', c.page]); screenshot = resolve(root, '.artifacts/itrade-test/B12-' + stage + '.png');
      copyFileSync(shot.path, screenshot);
    }
    checks.push({ name: stage, status: 'PASS', url: dom.url, width, screenshot, sourceSha });
  }
} catch (e) { checks.push({ name: stage, status: 'FAIL', reason: e.code ?? e.name }); process.exitCode = 1; }
const result = { status: checks.length === 10 && checks.every(row => row.status === 'PASS') ? 'PASS' : 'FAIL', sourceSha, checks,
  modelRequests: 0, visualReview: 'Requires separate coordinator inspection of actual PNGs' };
writeFileSync(resolve(root, '.artifacts/itrade-test/B12-native-final' + (mode === '--check' ? '-check' : '') + '.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, checks: checks.length, stage, sourceSha }));
