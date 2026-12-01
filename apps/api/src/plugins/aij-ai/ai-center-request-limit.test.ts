import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { AiCenterBudgetService } from './ai-center-budget.service';
import { AiBudgetExceededException } from './ai-provider';
import type { AiCenterCatalog, AiCenterModel } from '@aij/contracts';

const model = { capability: 'text', contextTokens: 8192, maxOutputTokens: 1500,
    inputNanosPerMillion: '2000000000', outputNanosPerMillion: '8000000000' } as AiCenterModel;
const catalog = { monthlyBudgetNanos: '1000000000', workspaceMonthlyBudgetNanos: '1000000000' } as AiCenterCatalog;
function fixture(count: number, periods: string[] = [], used = 0n, limit = 1000000000n) {
    let created = 0;
    const selected: string[] = [];
    const store = {
        $executeRaw: async () => 1, $queryRaw: async () => [],
        aiEvaluationBudgetRun: { findMany: async () => periods.map(runKey => ({ runKey })),
            upsert: async (args: { where: { projectId_runKey: { runKey: string } } }) => { selected.push(args.where.projectId_runKey.runKey); return { id: 'budget' }; },
            findUniqueOrThrow: async () => ({ id: 'budget', kind: 'application', usedNanos: used, limitNanos: limit }),
            update: async () => ({}) },
        aiAgentRun: { aggregate: async () => ({ _sum: { estimatedCostNanos: 0n } }) },
        aiEvaluationBudgetReservation: { count: async () => count,
            create: async () => { created++; count++; return {}; } },
    };
    return { tx: store as unknown as Prisma.TransactionClient, created: () => created, selected };
}
test('last permitted admission reserves original owner cost and a durable request slot', async () => {
    const f = fixture(19), budget = new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: '20' }));
    assert.equal(await budget.reserve(f.tx, 'project', 'workspace', 'call', catalog, model), 28384000n);
    assert.equal(f.created(), 1);
});
test('all existing reservations count, so request 21 is denied before another reservation', async () => {
    const f = fixture(20), budget = new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: '20' }));
    await assert.rejects(budget.reserve(f.tx, 'project', 'workspace', 'call', catalog, model), AiBudgetExceededException);
    assert.equal(f.created(), 0);
});
test('malformed explicit request ceiling fails closed without a new reservation', async () => {
    for (const value of ['', '0', '-1', '2.5', '20x', '10000']) {
        const f = fixture(0), budget = new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: value }));
        await assert.rejects(budget.reserve(f.tx, 'project', 'workspace', 'call', catalog, model), /AI request ceiling is invalid/);
        assert.equal(f.created(), 0);
    }
});
test('unconfigured hosts retain their original monetary budget behavior', async () => {
    const f = fixture(100);
    assert.equal(await new AiCenterBudgetService().reserve(f.tx, 'project', 'workspace', 'call', catalog, model), 28384000n);
    assert.equal(f.created(), 1);
});
test('bounded evaluation crosses a month using the original ledger and denies the cumulative next slot', async () => {
    const f = fixture(43, ['application:2026-11']);
    const budget = new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: '44' }));
    assert.equal(await budget.reserve(f.tx, 'project', 'workspace', 'last', catalog, model, new Date('2026-12-01T12:00:00Z')), 28384000n);
    assert.deepEqual(f.selected, ['application:2026-11']);
    await assert.rejects(budget.reserve(f.tx, 'project', 'workspace', 'excess', catalog, model, new Date('2027-01-01T00:00:00Z')), AiBudgetExceededException);
    assert.equal(f.created(), 1); assert.deepEqual(f.selected, ['application:2026-11', 'application:2026-11']);
});
test('bounded evaluation preserves a lower original fee ceiling and rejects ambiguous prior periods', async () => {
    const budget = new AiCenterBudgetService(new ConfigService({ AI_CENTER_MAX_REQUESTS: '44' }));
    const lower = fixture(1, ['application:2026-11'], 10000000n, 20000000n);
    await assert.rejects(budget.reserve(lower.tx, 'project', 'workspace', 'fee', catalog, model), AiBudgetExceededException);
    assert.equal(lower.created(), 0);
    const ambiguous = fixture(1, ['application:2026-11', 'application:2026-12']);
    await assert.rejects(budget.reserve(ambiguous.tx, 'project', 'workspace', 'ambiguous', catalog, model), /period is ambiguous/);
    assert.equal(ambiguous.created(), 0); assert.deepEqual(ambiguous.selected, []);
});
test('unconfigured monthly host uses the real current month even with an older period', async () => {
    const f = fixture(100, ['application:2026-11']);
    await new AiCenterBudgetService().reserve(f.tx, 'project', 'workspace', 'month', catalog, model, new Date('2026-12-01T00:00:00Z'));
    assert.deepEqual(f.selected, ['application:2026-12']);
});
