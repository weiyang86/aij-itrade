import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('./tsconfig.json', import.meta.url)), transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node', jsx: 'react-jsx' } });
require.extensions['.css'] = module => { module.exports = new Proxy({}, { get: (_t, key) => key === '__esModule' ? false : String(key) }); };
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
const { OperatingCockpit, OperatingCockpitView } = require('./index.tsx');
const { OperatingRecentRecords } = require('../operating-recent/index.tsx');
const { createBusinessOverviewControllerV2 } = require('../business-overview-extension/state.ts');
const { createOperatingWorkspaceController } = require('../operating-workspace/state.ts');
const sample = JSON.parse(readFileSync(process.env.B26_PRODUCER_SAMPLES || '.artifacts/itrade-test/B26-producer-samples.json'));
const api = { overview: async () => sample.overview, details: async query => sample.details[query.metricId] };
const props = { api, enterprise: { id: sample.overview.enterpriseId, name: '合成企业', synthetic: true }, sessionKey: 'A', displayName: '<合成用户>', operateAllowed: true,
  navigationItems: [{ id: 'marketing', label: '营销', href: '/ai-itrade/marketing' }, { id: 'trade', label: '贸易', href: '/ai-itrade/trade-documents' }, { id: 'analysis', label: '分析', href: '/ai-itrade/analysis' }, { id: 'communication', label: '沟通', href: '/ai-itrade/communication' }],
  recentRecords: snapshot => React.createElement(OperatingRecentRecords, { ...props, snapshot }) };
test('actual producer renders the prototype modules, exact eight metrics and three recent cards without fake risk/todo counts', async () => {
  assert.equal(sample.serverProduced, true);
  const c = createOperatingWorkspaceController({ api, enterpriseId: props.enterprise.id, synthetic: true }); await c.start();
  const html = renderToStaticMarkup(React.createElement(OperatingCockpitView, { props, state: c.getSnapshot(), controller: c }));
  for (const text of ['AI 经营建议','贸易风险提醒','业务待办','最近的营销任务','最近的贸易文档','跨境沟通动态','按已保存记录数量提供核对方向','当前窗口的授权线索及保存跟进状态']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /汇总未接入|外部渠道未接入/);
  assert.doesNotMatch(html, /<summary>统计口径<\/summary>/);
  assert.equal((html.match(/class="metric"/g) ?? []).length, 8);
  assert.match(html, /aria-label="贸易风险提醒">/);
  assert.match(html, /<section class="recent" aria-label="最近业务记录"><h2>最近业务记录<\/h2>/);
  assert.equal((html.match(/<time>/g) ?? []).length, 1);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /&lt;合成用户&gt;/); assert.doesNotMatch(html, /当前没有待核对风险|今日新增：|已发送消息|转化率|市场增长/);
  const readonly = renderToStaticMarkup(React.createElement(OperatingCockpitView, { props: { ...props, operateAllowed: false }, state: c.getSnapshot(), controller: c }));
  assert.match(readonly, /查看营销/); assert.doesNotMatch(readonly, />发起营销</);
  const tradeOnly = renderToStaticMarkup(React.createElement(OperatingCockpitView, { props: { ...props, navigationItems: [{ id: 'trade', label: '贸易', href: '/ai-itrade/trade-documents' }, { id: 'trade-pdf', label: '文字PDF', href: '/ai-itrade/trade-pdf' }] }, state: c.getSnapshot(), controller: c }));
  assert.match(tradeOnly, /上传贸易文档/); assert.match(tradeOnly, /href="\/ai-itrade\/trade-pdf"/); assert.doesNotMatch(tradeOnly, /发起营销|开始AI分析/);
  c.dispose();
});
test('identity remount and original source denial clear all metric and recent data', async () => {
  assert.notEqual(renderWithHooks(OperatingCockpit, props).key, renderWithHooks(OperatingCockpit, { ...props, sessionKey: 'B' }).key);
  assert.notEqual(renderWithHooks(OperatingCockpit, props).key, renderWithHooks(OperatingCockpit, { ...props, enterprise: { ...props.enterprise, id: 'other' } }).key);
  assert.equal(renderWithHooks(OperatingRecentRecords, { ...props, snapshot: { ...sample.overview, enterpriseId: 'other' } }), null);
  const c = createOperatingWorkspaceController({ api, enterpriseId: props.enterprise.id, synthetic: true }); await c.start();
  c.setApi({ ...api, overview: async () => { throw { status: 403 }; } }); await c.refresh();
  const html = renderToStaticMarkup(React.createElement(OperatingCockpitView, { props, state: c.getSnapshot(), controller: c }));
  assert.doesNotMatch(html, /最近的营销任务|查看记录明细/); c.dispose();
});

test('recent records restart after a development remount and retain the selected dashboard window', async () => {
  const original = sample.overview;
  const snapshot = { ...original, days: 7, from: new Date(Date.parse(original.to) - 7 * 86400000).toISOString() };
  const windows = [];
  const recentApi = { ...api, overview: async query => { windows.push(query.days); return snapshot; } };
  const controller = createBusinessOverviewControllerV2({ api: recentApi, enterpriseId: original.enterpriseId, synthetic: true });
  await controller.start(7);
  controller.dispose();
  await controller.start(7);
  assert.deepEqual(windows, [7, 7]);
  assert.equal(controller.getSnapshot().overview?.days, 7);
  controller.dispose();
});
