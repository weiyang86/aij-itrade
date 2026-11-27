import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, directory, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(); assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
const accountFile = resolve(directory, 'B5-auth-account.json'), account = JSON.parse(readFileSync(accountFile, 'utf8'));
assert.match(account.email, /^b5-[a-f0-9-]{36}@example\.test$/);
let page;
function orca(command, args = [], input, scoped = true) {
  let result;
  try { result = JSON.parse(execFileSync('orca', [command, '--environment', 'local', ...(scoped ? ['--page', page] : []), ...args, '--json'], { cwd: root, encoding: 'utf8', input, timeout: 45000, maxBuffer: 2e6 })); }
  catch { throw new Error('Account page browser command failed: ' + command); }
  if (!result.ok) throw new Error('Account page browser command rejected: ' + command);
  return result.result;
}
const guard = () => withTestDatabase(async () => {});
const ref = (name, role) => {
  const entry = Object.entries(orca('snapshot', ['--interactive']).refs).find(([, value]) => value.name === name && value.role === role);
  assert.ok(entry, 'Expected account page control is missing: ' + name); return entry[0];
};
const fill = (name, value) => orca('fill', ['--element', ref(name, 'textbox'), '--value-stdin'], value);
const inbox = resolve(directory, 'smtp/inbox');
const files = () => readdirSync(inbox).filter(name => /^[a-f0-9-]{36}\.json$/.test(name));
const before = new Set(files());
try {
  await guard();
  // Only this verification's owned page is closed. Existing user tabs stay open.
  const created = JSON.parse(execFileSync('orca', ['tab', 'create', '--environment', 'local', '--url', values.WEB_URL + '/client/forgot-password', '--headless', '--json'], { encoding: 'utf8' }));
  assert.equal(created.ok, true); page = created.result.browserPageId;
  orca('wait', ['--selector', '#client-password-reset-request_email', '--timeout', '10000']);
  fill('注册邮箱', account.email); await guard(); orca('keypress', ['--key', 'Enter']);
  orca('wait', ['--text', '如果该邮箱对应可用账号', '--timeout', '10000']);
  let link;
  for (const name of files().filter(name => !before.has(name))) {
    const receipt = JSON.parse(readFileSync(resolve(inbox, name), 'utf8'));
    if (!receipt.envelope.rcptTo.some(row => row.address === account.email)) continue;
    const raw = Buffer.from(receipt.raw, 'base64').toString('utf8').replace(/=\r?\n/g, '').replace(/=([a-fA-F0-9]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    link = raw.match(/http:\/\/127\.0\.0\.1:4775\/client\/reset-password#token=[A-Za-z0-9_-]{40,100}/)?.[0];
  }
  assert.ok(link, 'Actual local SMTP reset receipt is required');
  // Link is from an actual received email. Private navigation file avoids putting
  // an authentication token into CLI argv, command logs or browser snapshots.
  const mail = resolve(directory, 'smtp/B5-reset-regression.html');
  writeFileSync(mail, '<!doctype html><meta charset="utf-8"><a id="received-link" href="' + link + '">打开实际收到的合成重设邮件</a>', { mode: 0o600 });
  orca('goto', ['--url', pathToFileURL(mail).href]); await guard(); orca('click', ['--element', '#received-link']);
  orca('wait', ['--selector', '#client-password-reset-confirm_password', '--timeout', '10000']);
  assert.equal(JSON.parse(orca('eval', ['--expression', 'JSON.stringify(location.hash)']).result), '');
  const password = 'B5reset' + randomBytes(16).toString('hex');
  fill('新密码', password); fill('确认新密码', password); await guard(); orca('keypress', ['--key', 'Enter']);
  orca('wait', ['--text', '密码已更新', '--timeout', '10000']); privateJson(accountFile, { ...account, password });
  await guard(); orca('goto', ['--url', values.WEB_URL + '/client/login']);
  orca('wait', ['--fn', '!!document.querySelector("#client-login_identity")||document.body.innerText.includes("退出并切换账号")', '--timeout', '10000']);
  if (JSON.parse(orca('eval', ['--expression', 'JSON.stringify(document.body.innerText.includes("退出并切换账号"))']).result)) {
    await guard(); orca('click', ['--element', ref('退出并切换账号', 'button')]);
  }
  orca('wait', ['--selector', '#client-login_identity', '--timeout', '10000']);
  fill('邮箱', account.email); fill('密码', password); await guard(); orca('keypress', ['--key', 'Enter']);
  orca('wait', ['--url', '/client/workspaces', '--timeout', '10000']); orca('wait', ['--text', account.nickname, '--timeout', '10000']);
  const report = { status: 'PASS', sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(),
    checks: ['existing reset request form', 'actual SMTP receipt', 'Strict Mode fragment retained by reset form', 'fragment removed', 'existing confirm form changes password', 'new password login form', 'real session principal visible'] };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B5-reset-pages.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: report.checks.length, actualResetUiAndLogin: true, fragmentCleared: true }));
} finally {
  if (page) { try { execFileSync('orca', ['tab', 'close', '--environment', 'local', '--page', page, '--json'], { stdio: 'ignore' }); } catch { /* Keep primary verification failure. */ } }
}
