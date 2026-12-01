import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: resolve('apps/api/tsconfig.json'), transpileOnly: true,
  compilerOptions: { module: 'commonjs', moduleResolution: 'node', experimentalDecorators: true, emitDecoratorMetadata: true } });
const { sourceDetailPath, businessAuditUrl } = require(resolve('apps/web/app/admin/plugins/ai-itrade/business-audit/navigation.ts'));
const { enterpriseQuery } = require(resolve('apps/api/src/plugins/ai-itrade/admin-campaign-leads/dto.ts'));
const { ledgerQuery } = require(resolve('apps/api/src/plugins/ai-itrade/admin-ledger/dto.ts'));
test('all four original source detail DTOs accept actual host selectors; collection paging does not leak into strict detail requests', () => {
  for (const kind of ['marketing-task', 'trade-document', 'marketing-campaign', 'marketing-task-lead']) {
    const source = { kind, recordId: 'record-1', enterpriseId: 'enterprise-1', available: true, reason: null };
    const url = new URL(sourceDetailPath(source), 'http://local.test'), q = Object.fromEntries(url.searchParams);
    const original = kind === 'marketing-task' || kind === 'trade-document' ? ledgerQuery(q) : enterpriseQuery(q);
    assert.equal(original.enterpriseId, source.enterpriseId);
    assert.ok(url.pathname.endsWith('/' + source.recordId));
    if (kind === 'marketing-campaign' || kind === 'marketing-task-lead') assert.deepEqual(Object.keys(q), ['enterpriseId']);
  }
  assert.throws(() => sourceDetailPath({ kind: 'arbitrary', recordId: 'x', enterpriseId: 'y' }));
  assert.throws(() => businessAuditUrl('marketing-task', 'x', 'unsafe cid'));
});
