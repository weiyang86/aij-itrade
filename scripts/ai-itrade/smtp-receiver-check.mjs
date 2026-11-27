import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTestState, directory } from './test-config.mjs';
const require = createRequire(import.meta.url), { createTransport } = require('nodemailer');
const { values } = loadTestState();
const inbox = resolve(directory, 'smtp/inbox');
const messages = () => readdirSync(inbox).filter(file => /^[a-f0-9-]{36}\.json$/.test(file));
const before = new Set(messages());
const config = { host: '127.0.0.1', port: 4777, secure: false, ignoreTLS: true, auth: { user: values.AIJ_TEST_SMTP_USER, pass: values.AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD }, logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 3000 };
async function send(overrides, to = 'receiver-check@example.test') {
  const transport = createTransport({ ...config, ...overrides });
  try { return await transport.sendMail({ from: 'noreply@example.test', to, subject: 'Synthetic SMTP receiver check', text: 'Synthetic local SMTP receipt. No authentication token.' }); }
  finally { transport.close(); }
}
await send({});
const fresh = messages().filter(file => !before.has(file)); assert.equal(fresh.length, 1);
const receipt = JSON.parse(readFileSync(resolve(inbox, fresh[0]), 'utf8'));
assert.match(Buffer.from(receipt.raw, 'base64').toString('utf8'), /Synthetic local SMTP receipt/);
await assert.rejects(send({ auth: { user: values.AIJ_TEST_SMTP_USER, pass: 'invalid-authentication' } }));
await assert.rejects(send({}, 'receiver@outside.invalid'));
assert.equal(messages().filter(file => !before.has(file)).length, 1);
console.log(JSON.stringify({ status: 'PASS', checks: ['actual SMTP AUTH and disk receipt', 'wrong authentication rejected', 'external recipient rejected', 'no rejected message stored'], host: '127.0.0.1', port: 4777, outboundRelay: false }));
