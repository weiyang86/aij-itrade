// Coordinator-only native login. Secrets enter Orca via stdin, never argv/output.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
assert.equal(process.argv[2], '--execute');
const identity = process.argv[3]; assert.ok(['admin', 'client0', 'client2'].includes(identity)); assert.equal(process.argv.length, 4);
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const { withTestDatabase } = await import('./test-database.mjs'); await withTestDatabase(async () => {});
const credentials = readSyntheticCredentials(), admin = identity === 'admin';
const account = admin ? credentials.admins[0] : credentials.clients[identity === 'client0' ? 0 : 2];
const page = admin ? 'a85815e4-5cc8-45e3-a0bf-0ffb6f35027a' : 'b8adaf9f-ae77-4d1b-a400-065d9031ae2b';
function command(args, input) {
  const parsed = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', input, timeout: 35000, stdio: ['pipe', 'pipe', 'pipe'] }));
  assert.equal(parsed.ok, true, parsed.error?.code); return parsed.result;
}
function controls() { return execFileSync('orca', ['snapshot', '--page', page, '--interactive'], { encoding: 'utf8', timeout: 30000 }); }
command(['goto', '--page', page, '--url', 'http://127.0.0.1:4775/' + (admin ? 'login' : 'ai-itrade/login')]);
command(['wait', '--page', page, '--selector', 'input[type="password"]', '--timeout', '10000']);
for (const [label, value] of [[admin ? '用户名' : '邮箱地址', admin ? account.username : account.email], ['密码', account.password]]) {
  const ref = controls().match(new RegExp('textbox "' + label + '"[^\\n]*ref=(e\\d+)'))?.[1]; assert.ok(ref, 'Expected native field');
  command(['fill', '--page', page, '--element', '@' + ref, '--value-stdin'], value);
}
const ref = controls().match(admin ? /button "登 录" \[ref=(e\d+)\]/ : /button "登录" \[ref=(e\d+)\]/)?.[1]; assert.ok(ref);
command(['focus', '--page', page, '--element', '@' + ref]); command(['keypress', '--page', page, '--key', 'Enter']);
command(['wait', '--page', page, '--fn', admin ? 'location.pathname === "/admin"' : 'location.pathname === "/ai-itrade"', '--timeout', '15000']);
console.log(JSON.stringify({ status: 'PASS', identity, layer: 'NATIVE_LOGIN', secretsLogged: false }));
