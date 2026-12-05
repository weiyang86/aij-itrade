import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import { AiCenterConfigurationService } from './ai-center-configuration.service';
import { AiCenterBudgetService } from './ai-center-budget.service';
import { EMPTY_AI_CATALOG } from './ai-center-policy';
import { CONFIGURATION_PERMISSION } from '../../../../../scripts/configuration-policy.cjs';
import { SECRET_PERMISSION } from '../../../../../scripts/secret-policy.cjs';

function fixture(managed = true) {
    const ops: string[] = [], permissions: string[][] = [];
    const original = { ...structuredClone(EMPTY_AI_CATALOG), monthlyBudgetNanos: '10000000000', workspaceMonthlyBudgetNanos: '10000000000' };
    const row = { id: 'configuration', version: 9, status: 'active', deletedAt: null, valueType: 'string', configValue: JSON.stringify(original) };
    const ledger = { id: 'original-ledger', runKey: 'application:2026-11', limitNanos: 1000000000n, usedNanos: 205794000n };
    const tx = {
        $queryRaw: async (sql: TemplateStringsArray) => { ops.push(sql.join('?')); return []; },
        $executeRaw: async (sql: TemplateStringsArray) => { ops.push(sql.join('?')); return 1; },
        scopedConfig: { findUnique: async () => row,
            upsert: async ({ update }: { update: { configValue: string } }) => { ops.push('save-config'); row.configValue = update.configValue; row.version++; return row; } },
        aiEvaluationBudgetRun: { findMany: async () => [{ runKey: ledger.runKey }], findUnique: async () => ledger,
            update: async ({ where, data }: { where: { id: string }; data: { limitNanos: bigint } }) => {
                assert.equal(where.id, ledger.id); assert.deepEqual(Object.keys(data), ['limitNanos']);
                ops.push('apply-original-ledger'); ledger.limitNanos = data.limitNanos; return ledger;
            } },
        aiEvaluationBudgetReservation: { count: async () => 68 },
        configurationChange: { create: async () => { ops.push('configuration-change'); return {}; } },
    } as unknown as Prisma.TransactionClient;
    type Args = ConstructorParameters<typeof AiCenterConfigurationService>;
    const config = new ConfigService({ AI_CENTER_MAX_REQUESTS: '68', AI_CENTER_MANAGED_EVALUATION_LIMITS: managed ? 'true' : 'false' });
    const prisma = { $transaction: async <T>(op: (tx: Prisma.TransactionClient) => Promise<T>) => op(tx) } as Args[0];
    const access = { database: async <T>(op: () => Promise<T>) => op(),
        write: async <T>(_operator: string, required: string[], op: (tx: Prisma.TransactionClient, actor: { id: string }) => Promise<T>) => {
            permissions.push(required); return op(tx, { id: 'original-admin' });
        }, audit: async () => { ops.push('original-audit'); return { id: 'audit-id' }; } } as unknown as Args[1];
    const grants = { authorizeInTransaction: async () => undefined } as unknown as Args[2];
    const plugins = { projectId: async () => 'project', assertEnabledInTransaction: async () => undefined } as unknown as Args[3];
    const secrets = { configuredTrusted: async () => true } as unknown as Args[4];
    return { service: new AiCenterConfigurationService(prisma, access, grants, plugins, secrets, config, new AiCenterBudgetService(config)),
        ops, permissions, row, ledger, original, grants };
}

test('authorized CAS save applies the existing ledger with original audit and consistent lock order', async () => {
    const f = fixture();
    const saved = await f.service.save({ expectedVersion: 9, catalog: { ...f.original, evaluationRequestLimit: 100 } }, 'original-admin', 'b38-save');
    assert.deepEqual(f.permissions, [[CONFIGURATION_PERMISSION, SECRET_PERMISSION]]);
    assert.ok(f.ops[0].includes('FOR UPDATE')); assert.ok(f.ops[1].includes('pg_advisory_xact_lock'));
    assert.equal(saved.version, 10); assert.equal(saved.runtimeLimits.requestLimit, 100);
    assert.equal(saved.runtimeLimits.usedRequests, 68); assert.equal(saved.runtimeLimits.effectiveBudgetNanos, '10000000000');
    assert.equal(saved.runtimeLimits.period, 'application:2026-11');
    assert.equal(f.ledger.usedNanos, 205794000n); assert.equal(f.ledger.id, 'original-ledger');
    assert.ok(f.ops.includes('original-audit') && f.ops.includes('configuration-change'));
});
test('stale CAS and server-managed quota edits never update configuration, ledger or audit', async () => {
    const stale = fixture();
    await assert.rejects(stale.service.save({ expectedVersion: 8, catalog: stale.original }, 'admin'), /version conflict/);
    assert.equal(stale.row.version, 9); assert.equal(stale.ledger.limitNanos, 1000000000n);
    assert.equal(stale.ops.includes('save-config'), false); assert.equal(stale.ops.includes('original-audit'), false);
    const server = fixture(false);
    await assert.rejects(server.service.save({ expectedVersion: 9, catalog: { ...server.original, evaluationRequestLimit: 100 } }, 'admin'), /managed by server/);
    assert.equal(server.row.version, 9); assert.equal(server.ledger.limitNanos, 1000000000n);
});
test('read reveals true effective limits only after original configuration authorization', async () => {
    const f = fixture(false), current = await f.service.read('admin');
    assert.equal(current.catalog.monthlyBudgetNanos, '10000000000'); assert.equal(current.runtimeLimits.effectiveBudgetNanos, '1000000000');
    assert.equal(current.runtimeLimits.requestLimit, 68); assert.equal(current.runtimeLimits.usedRequests, 68);
    assert.equal(f.ledger.limitNanos, 1000000000n); assert.equal(f.ops.includes('save-config'), false);
    const denied = fixture();
    denied.grants.authorizeInTransaction = async () => { throw new ForbiddenException(); };
    await assert.rejects(denied.service.read('unauthorized'), ForbiddenException); assert.deepEqual(denied.ops, []);
});
