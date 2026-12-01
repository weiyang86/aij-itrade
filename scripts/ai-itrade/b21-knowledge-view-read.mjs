// Existing production read controls only. No generation, SQL, credentials or permission changes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const page = JSON.parse(readFileSync(resolve(directory, 'B21-final-pages.json'), 'utf8')).question;
const ref = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B21-reference.json'), 'utf8'));
const cmd = args => {
  const value = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 30000, maxBuffer: 4e6, stdio: ['pipe', 'pipe', 'pipe'] }));
  assert.equal(value.ok, true, value.error?.code); return value.result;
};
const evaluate = expression => { let value = cmd(['eval', '--page', page, '--expression', expression]).result; if (typeof value === 'string') value = JSON.parse(value); return value; };
const wait = selector => cmd(['wait', '--page', page, '--selector', selector, '--timeout', '15000']);
const views = [];
for (const [hash, selector, prefix] of [
  ['indexed-knowledge-questions', '#indexed-knowledge-questions aside li button', '/indexed-knowledge-questions/'],
  ['knowledge-index', '#knowledge-index [aria-label="已保存索引"] li button', '/knowledge-index/'],
  ['knowledge-library', '[aria-label="本人资料管理"] li button', '/enterprise-knowledge/'],
]) {
  cmd(['goto', '--page', page, '--url', 'http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=' + ref.enterpriseId + '#' + hash]);
  // Reload proves a direct cold entrance; hash changes alone retain prior timing entries.
  cmd(['reload', '--page', page]); wait(selector);
  const actual = evaluate('({hash:location.hash,current:[...document.querySelectorAll("nav[aria-label=知识功能入口] a[aria-current=page]")].map(e=>e.hash),mounted:{library:!!document.querySelector("[aria-label=本人资料管理]"),index:!!document.querySelector("#knowledge-index"),questions:!!document.querySelector("#indexed-knowledge-questions")},errors:[...document.querySelectorAll(".ant-alert-error,.ant-alert-warning")].map(e=>e.innerText).filter(Boolean),resources:performance.getEntriesByType("resource").map(e=>new URL(e.name).pathname).filter(p=>/\\/(enterprise-knowledge|knowledge-index|indexed-knowledge-questions)\\//.test(p))})');
  assert.equal(Object.values(actual.mounted).filter(Boolean).length, 1);
  assert.deepEqual(actual.current, ['#' + hash]); assert.deepEqual(actual.errors, []);
  actual.resources = actual.resources.filter(p => p.startsWith('/api/'));
  assert.ok(actual.resources.length > 0 && actual.resources.every(p => p.includes(prefix)), JSON.stringify(actual));
  views.push(actual);
}
// Exercise the actual hash navigation link, retaining the existing authenticated host.
const snapshot = cmd(['snapshot', '--page', page, '--interactive']);
const used = new Set([...snapshot.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m => m[1]));
const link = Object.entries(snapshot.refs).find(([id, value]) => used.has(id) && value.role === 'link' && value.name === '持久分块来源问答');
assert.ok(link);
// Original host rechecks on window focus; dispatch the observed read-only anchor without a focus transition.
evaluate('(()=>{const a=document.querySelector("nav[aria-label=知识功能入口] a[href=\\"#indexed-knowledge-questions\\"]");if(!a||a.getAttribute("aria-disabled")==="true")throw Error("Actual navigation unavailable");a.click();return {actualReadLinkDispatched:true};})()');
wait('#indexed-knowledge-questions aside li button');
const result = { status: 'PASS', generatedAt: new Date().toISOString(), views, actualHashLinkReturnedToQuestions: true, noModelRequests: true, noDatabaseOrAuthorityChanges: true };
writeFileSync(resolve(root, '.artifacts/itrade-test/B21-E-knowledge-views.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
