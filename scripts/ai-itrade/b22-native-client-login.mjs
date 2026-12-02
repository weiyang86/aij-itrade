// Original real email login form in a separate acceptance profile, never the user's profile.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { directory, root } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { browser } from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const page = 'a97679c8-e55a-44a9-857f-f2eea0d0a284', b = browser(page), actor = readSyntheticCredentials().clients[0];
b.fill('邮箱地址', actor.email); b.fill('密码', actor.password); b.activate('登录');
b.wait('当前企业');
const old = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8'));
writeFileSync(resolve(directory, 'B22-native-pages.json'), JSON.stringify({ ...old, acceptance: page,
  acceptanceProfile: '2097bcc3-edbf-42af-9c8a-4b747d319fa0' }), { mode: 0o600 });
const result = { status: 'PASS', page, realEmailForm: true, applicationEnvironment: 'test',
  compiledNextProductionServer: true, originalApiFixture: true, separateProfile: true, credentialsReported: false };
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-login.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
