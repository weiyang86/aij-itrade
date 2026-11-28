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
function fixture(count: number) {
    let created = 0;
    const store = {
        $executeRaw: async () => 1, $queryRaw: async () => [],
        aiEvaluationBudgetRun: { upsert: async () => ({ id: 'budget' }),
            findUniqueOrThrow: async () => ({ id: 'budget', kind: 'application', usedNanos: 0n }), update: async () => ({}) },
        aiAgentRun: { aggregate: async () => ({ _sum: { estimatedCostNanos: 0n } }) },
        aiEvaluationBudgetReservation: { count: async () => count,
            create: async () => { created++; return {}; } },
    };
    return { tx: store as unknown as Prisma.TransactionClient, created: () => created };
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
