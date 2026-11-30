// Orca native browser evidence only; this does not replace opening each PNG for visual review.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
const [page, name, widthText, heightText, expectedUrl, flag] = process.argv.slice(2);
assert.ok(process.argv.length === 7 || process.argv.length === 8); assert.ok(!flag || flag === '--final');
assert.match(page, /^[a-f0-9-]{36}$/); assert.match(name, /^(?:news|sharing|admin)-[a-z0-9-]+$/);
const width = Number(widthText), height = Number(heightText); assert.ok([390, 1440].includes(width)); assert.ok([844, 1000].includes(height));
assert.ok(['http://127.0.0.1:4775/ai-itrade/trade-news', 'http://127.0.0.1:4775/ai-itrade/knowledge-sharing',
  'http://127.0.0.1:4775/admin/plugins/ai-itrade/model-operations'].includes(expectedUrl));
const cli = args => { const result = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 2 ** 20 }));
  assert.equal(result.ok, true); return result.result; };
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const dirty = !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const runtime = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/runtime.json'), 'utf8'));
if (flag) { assert.equal(dirty, false, 'Final screenshot requires clean committed HEAD'); assert.equal(runtime.sourceSha, head); }
cli(['viewport', '--page', page, '--width', String(width), '--height', String(height), '--scale', '1', ...(width === 390 ? ['--mobile'] : [])]);
cli(['eval', '--page', page, '--expression', `(async()=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await Promise.allSettled([document.fonts.ready,...document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished)]);
  return 'fonts-and-finite-transitions-settled';
})()`]);
const metrics = JSON.parse(cli(['eval', '--page', page, '--expression', `({url:location.href,width:innerWidth,height:innerHeight,ready:document.readyState,
  bodyWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
  headings:[...document.querySelectorAll('h1,h2,h3')].map(e=>e.textContent),
  active:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.slice(0,120),
  dialog:!!document.querySelector('[role=dialog]'),font:getComputedStyle(document.body).fontFamily})`]).result);
assert.equal(metrics.url, expectedUrl); assert.equal(metrics.width, width); assert.equal(metrics.height, height); assert.equal(metrics.ready, 'complete');
assert.ok(metrics.headings.some(heading => /贸易资讯|知识共享|模型运行/.test(heading)));
const screenshot = cli(['screenshot', '--page', page]), bytes = readFileSync(screenshot.path);
assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
// Orca may omit the browser's classic scrollbar from PNG pixels. The CSS viewport
// is still checked above; accept only the exact observed viewport or client width.
const pixelWidth = bytes.readUInt32BE(16), pixelHeight = bytes.readUInt32BE(20);
assert.ok(pixelWidth === width || pixelWidth === metrics.bodyWidth); assert.equal(pixelHeight, height);
const directory = resolve(root, '.artifacts/itrade-test/B13-screens'); mkdirSync(directory, { recursive: true });
const path = resolve(directory, name + '.png'); copyFileSync(screenshot.path, path);
const indexPath = resolve(root, '.artifacts/itrade-test/B13-screenshots.json');
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { screenshots: [] };
index.screenshots = index.screenshots.filter(entry => entry.name !== name);
const entry = { name, path, sourceSha: dirty ? null : head, baseSha: head, runtimeDeclaredSha: runtime.sourceSha, uncommitted: dirty,
  final: !!flag, capturedAt: new Date().toISOString(), sha256: createHash('sha256').update(bytes).digest('hex'), pixelWidth, pixelHeight, metrics };
index.screenshots.push(entry); writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ name, path, sourceSha: entry.sourceSha, uncommitted: dirty, final: !!flag, width, height, pixelWidth, pixelHeight,
  overflowPixels: Math.max(0, metrics.scrollWidth - metrics.bodyWidth) }));
