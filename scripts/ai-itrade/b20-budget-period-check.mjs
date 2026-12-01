// Root-only REAL isolated DB rollback acceptance; no provider, queue, durable reservation or clock spoof.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const require = createRequire(resolve(root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { PrismaClient } = require('@prisma/client'), { ConfigService } = require('@nestjs/config');
const { AiCenterBudgetService } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-budget.service.ts'));
const rollback = new Error('B20_EXPECTED_ROLLBACK');
const result = await withTestDatabase(async (db, identity, values) => {
  const project = (await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL")).rows[0];
  const snapshot = async () => (await db.query(`SELECT b.id,b.run_key,b.limit_nanos::text,b.used_nanos::text,count(q.id)::int AS slots
    FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
    WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id ORDER BY b.id`, [project.id])).rows;
  const before = await snapshot(); assert.equal(before.length, 1); assert.equal(before[0].run_key, 'application:2026-11');
  assert.equal(values.AI_CENTER_MAX_REQUESTS, '44'); assert.ok(before[0].slots < 44);
  const row = (await db.query("SELECT config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [project.id])).rows[0];
  const catalog = JSON.parse(row.config_value), agent = catalog.agents.find(a => a.code === 'itrade-marketing-copy-v1');
  const model = catalog.models.find(m => m.code === agent.modelCode);
  const workspace = (await db.query('SELECT workspace_id FROM ai_itrade_enterprise WHERE project_id=$1 ORDER BY id LIMIT 1', [project.id])).rows[0].workspace_id;
  assert.equal(typeof values.TEST_DATABASE_URL, 'string');
  const target = new URL(values.TEST_DATABASE_URL);
  assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.port, '55440');
  assert.equal(target.pathname, '/ai_itrade_test'); assert.equal(target.username, identity.user);
  const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
  try {
    try {
      await prisma.$transaction(async tx => {
        const amount = await new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: '44' })).reserve(tx, project.id, workspace, randomUUID(), catalog, model);
        const periods = await tx.aiEvaluationBudgetRun.findMany({ where: { projectId: project.id, kind: 'application' }, select: { id: true, runKey: true } });
        assert.deepEqual(periods, [{ id: before[0].id, runKey: before[0].run_key }]);
        assert.ok(amount > 0n && amount <= 50000000n);
        assert.equal(await tx.aiEvaluationBudgetReservation.count({ where: { runId: before[0].id } }), before[0].slots + 1);
        throw rollback;
      });
    } catch (error) { assert.equal(error, rollback); }
    await assert.rejects(prisma.$transaction(tx => new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: String(before[0].slots) }))
      .reserve(tx, project.id, workspace, randomUUID(), catalog, model)), error => error.constructor.name === 'AiBudgetExceededException');
  } finally { await prisma.$disconnect(); }
  assert.deepEqual(await snapshot(), before);
  return { status: 'PASS', checkedAt: new Date().toISOString(), originalBudgetRunId: before[0].id,
    runKey: before[0].run_key, cumulativeSlots: before[0].slots, sameLedgerAcrossActualCalendarMonth: true,
    lowerInjectedCeilingDenied: true, rollbackPreservedExactLedgerAndSlots: true,
    actualDatabase: identity, modelRequests: 0, newDurableReservations: 0, providerCalls: 0 };
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B20-budget-period.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
