import { BadRequestException, ConflictException, GoneException, Injectable, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type AiAgentRun } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { AiCenterCatalog } from '@aij/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { WorkspaceContextService } from '../../client-workspaces/workspace-context.service';
import { CLIENT_WORKSPACE_PERMISSION as P } from '../../client-workspaces/client-workspace-permissions';
import { PluginRuntimeAccessService } from '../../plugin-runtime/plugin-runtime-access.service';
import { SecretRefPort } from '../../secret-center/secret-ref';
import { JobService } from '../../async-runtime/job.service';
import { RuntimeRegistry, type JobHandler } from '../../async-runtime/registry';
import { LocalStorageAdapter } from '../../files/local-storage.adapter';
import { FileContentService } from '../../files/file-content.service';
import { AiCenterConfigurationService } from './ai-center-configuration.service';
import { AiCenterProviderService, compileAgent, type AiAgentSnapshot } from './ai-center-provider';
import { AiCenterBudgetService } from './ai-center-budget.service';
import { AiExecutionTraceService } from './ai-execution-trace.service';
import { redactAiExternalText } from './deepseek-provider';
export const AI_AGENT_JOB = 'aij-ai.agent-execute';
const CLEANUP = 'aij-ai.agent-retention';
const RETENTION = 7 * 86400000;
const json = (v: unknown) => v as Prisma.InputJsonValue;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export type AiRunRecoveryReference = Pick<AiAgentRun, 'id' | 'agentCode' | 'status' | 'budgetStatus' | 'createdAt' | 'expiresAt'> & { contentAvailable: boolean };
@Injectable()
export class AiCenterRunService implements OnModuleInit {
    constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspaceContextService, private readonly plugins: PluginRuntimeAccessService, private readonly configuration: AiCenterConfigurationService, private readonly provider: AiCenterProviderService, private readonly budget: AiCenterBudgetService, private readonly secrets: SecretRefPort, private readonly jobs: JobService, private readonly registry: RuntimeRegistry, private readonly traces: AiExecutionTraceService, private readonly storage: LocalStorageAdapter, private readonly content: FileContentService, private readonly config: ConfigService) { }
    onModuleInit() {
        this.registry.registerOrchestratedJob(AI_AGENT_JOB, 1, job => this.execute(job));
        this.registry.registerOrchestratedJob(CLEANUP, 1, async () => ({ resultReference: { cleaned: await this.cleanup() } }));
        this.registry.registerSchedule({ code: CLEANUP, intervalMs: 3600000, job: now => ({ type: CLEANUP, version: 1, payload: { scheduledAt: now.toISOString() }, scope: { type: 'global', id: 'aij-ai' }, idempotencyKey: 'agent-retention:' + now.toISOString(), maxAttempts: 3, timeoutMs: 30000 }) });
    }
    private async context(memberId: string, workspaceId: string, permission: string) { const member = await this.prisma.memberUser.findFirst({ where: { id: memberId, status: "active", deletedAt: null }, select: { id: true } });
        if (!member) throw new NotFoundException("AI member unavailable");
        await this.workspaces.resolve(memberId, workspaceId, [permission]); await this.plugins.assertEnabled('aij-ai'); }
    private snapshot(c: AiCenterCatalog, agentCode: string): AiAgentSnapshot {
        const agent = c.agents.find(a => a.code === agentCode && a.enabled && a.published);
        const model = c.models.find(m => m.code === agent?.modelCode && m.enabled);
        const provider = c.providers.find(p => p.code === model?.providerCode && p.enabled);
        if (!agent || !model || !provider)
            throw new NotFoundException('AI Agent unavailable');
        const skills = agent.skillCodes.map(code => c.skills.find(s => s.code === code && s.enabled));
        if (skills.some(s => !s))
            throw new NotFoundException('AI Skill unavailable');
        return { agent, model, provider, skills: skills as AiAgentSnapshot['skills'] };
    }
    async agents(memberId: string, workspaceId: string) { await this.context(memberId, workspaceId, P.aiExecute); return this.prisma.$transaction(async (tx) => { const c = await this.configuration.current(tx); return c.catalog.agents.filter(a => a.enabled && a.published).map(a => { const s = this.snapshot(c.catalog, a.code); return { code: a.code, name: a.name, revision: a.revision, inputFields: a.inputFields, outputFormat: a.outputFormat, capability: s.model.capability, maximumEstimatedCostNanos: this.budget.estimate(s.model).toString() }; }); }); }
    async submit(memberId: string, workspaceId: string, agentCode: string, raw: unknown, correlationId?: string) {
        await this.context(memberId, workspaceId, P.aiExecute);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).sort().join() !== 'idempotencyKey,input')
            throw new BadRequestException('Invalid Agent request');
        const body = raw as {
            idempotencyKey: string;
            input: Record<string, string>;
        };
        if (typeof body.idempotencyKey !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(body.idempotencyKey) || !body.input || typeof body.input !== 'object' || Array.isArray(body.input) || Object.keys(body.input).length > 20 || Object.values(body.input).some(v => typeof v !== 'string' || !v.trim() || v.length > 2000))
            throw new BadRequestException('Invalid Agent input');
        const requestHash = hash([agentCode, Object.entries(body.input).sort(([a], [b]) => a.localeCompare(b))]);
        return this.prisma.$transaction(async (tx) => {
            const c = await this.configuration.current(tx);
            await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${'ai-agent-submit:' + c.projectId + ':' + workspaceId + ':' + memberId + ':' + body.idempotencyKey}))`;
            const previous = await tx.aiAgentRun.findUnique({ where: { projectId_workspaceId_memberId_idempotencyKey: { projectId: c.projectId, workspaceId, memberId, idempotencyKey: body.idempotencyKey } } });
            if (previous) {
                if (previous.requestHash !== requestHash)
                    throw new ConflictException('AI idempotency key conflicts');
                return this.publicRun(previous);
            }
            const s = this.snapshot(c.catalog, agentCode);
            if (Object.keys(body.input).sort().join() !== [...s.agent.inputFields].sort().join())
                throw new BadRequestException('Agent input fields do not match');
            const input = Object.fromEntries(Object.entries(body.input).map(([k, v]) => [k, redactAiExternalText(v)]));
            compileAgent(s, input);
            this.provider.assertLive(s, this.configuration.approvedBases());
            if (!await this.secrets.configuredTrusted(tx, s.provider.credentialRef))
                throw new ServiceUnavailableException('AI credentials unavailable');
            const id = randomUUID(), jobId = randomUUID();
            const amount = await this.budget.reserve(tx, c.projectId, workspaceId, id, c.catalog, s.model);
            await this.jobs.enqueueInTransaction(tx, { id: jobId, type: AI_AGENT_JOB, version: 1, payload: { runId: id }, scope: { type: 'plugin', id: c.projectId, pluginCode: 'aij-ai' }, workspaceId, idempotencyKey: 'agent:' + id, maxAttempts: 1, timeoutMs: 180000, correlationId });
            const run = await tx.aiAgentRun.create({ data: { id, projectId: c.projectId, workspaceId, memberId, agentCode, agentRevision: s.agent.revision, catalogVersion: c.version, jobId, idempotencyKey: body.idempotencyKey, requestHash, snapshot: json(s), input: json(input), estimatedCostNanos: amount, expiresAt: new Date(Date.now() + RETENTION) } });
            return this.publicRun(run);
        }, { maxWait: 5000, timeout: 10000 });
    }
    private publicRun(r: AiAgentRun) { return { id: r.id, agentCode: r.agentCode, status: r.status, output: r.output, failureCode: r.failureCode, estimatedCostNanos: r.estimatedCostNanos.toString(), budgetStatus: r.budgetStatus, imageAssetId: r.imageAssetId, createdAt: r.createdAt, expiresAt: r.expiresAt }; }
    /** Observe the original request without reconciling or admitting any execution. */
    async recoverRequest(memberId: string, workspaceId: string, key: unknown): Promise<AiRunRecoveryReference> {
        await this.context(memberId, workspaceId, P.aiRead);
        if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(key))
            throw new BadRequestException('Invalid AI request key');
        const projectId = await this.prisma.$transaction(tx => this.plugins.projectId(tx));
        const row = await this.prisma.aiAgentRun.findUnique({
            where: { projectId_workspaceId_memberId_idempotencyKey: { projectId, workspaceId, memberId, idempotencyKey: key } },
            select: { id: true, agentCode: true, status: true, budgetStatus: true, createdAt: true, expiresAt: true, contentPurgedAt: true }
        });
        if (!row) throw new NotFoundException('AI run unavailable');
        return { id: row.id, agentCode: row.agentCode, status: row.status, budgetStatus: row.budgetStatus, createdAt: row.createdAt, expiresAt: row.expiresAt, contentAvailable: row.contentPurgedAt === null && row.expiresAt.getTime() > Date.now() };
    }
    async read(memberId: string, workspaceId: string, id: string) {
        await this.context(memberId, workspaceId, P.aiRead);
        const projectId = await this.prisma.$transaction(tx => this.plugins.projectId(tx));
        let row = await this.prisma.aiAgentRun.findFirst({ where: { id, projectId, workspaceId, memberId } });
        if (!row)
            throw new NotFoundException('AI run unavailable');
        await this.reconcile(row);
        row = await this.prisma.aiAgentRun.findUniqueOrThrow({ where: { id } });
        if (row.expiresAt.getTime() <= Date.now())
            throw new GoneException('AI run content expired');
        return this.publicRun(row);
    }
    private async reconcile(row: AiAgentRun) {
        if (!['queued', 'running'].includes(row.status))
            return;
        const job = await this.prisma.runtimeJob.findUnique({ where: { id: row.jobId } });
        if (job && ['dead', 'failed', 'cancelled'].includes(job.status))
            await this.finishFailure(row.id, !!row.attemptedAt, 'RUNTIME_TERMINATED');
    }
    private async finishFailure(id: string, attempted: boolean, code: string) {
        await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM ai_agent_run WHERE id=${id} FOR UPDATE`;
            const row = await tx.aiAgentRun.findUniqueOrThrow({ where: { id } });
            if (!['queued', 'running'].includes(row.status))
                return;
            // Once a request may have reached the upstream, an error is not evidence of zero cost.
            const uncertain = attempted || !!row.attemptedAt;
            if (!uncertain)
                await this.budget.settle(tx, id, 0n);
            const traces = await tx.aiExecutionTrace.findMany({ where: { jobId: row.jobId, status: 'running' }, select: { id: true } });
            for (const trace of traces) await this.traces.fail(trace.id, 'execution_error', tx);
            await tx.aiAgentRun.update({ where: { id }, data: { status: uncertain ? 'unknown' : 'failed', failureCode: code, completedAt: new Date(), ...(uncertain ? {} : { estimatedCostNanos: 0n, budgetStatus: 'released' }) } });
        });
    }
    private async execute(job: Parameters<JobHandler>[0]) {
        if (!job.payload || typeof job.payload !== 'object' || Array.isArray(job.payload) || Object.keys(job.payload).join() !== 'runId' || typeof (job.payload as Record<string, unknown>).runId !== 'string')
            throw new Error('AI_AGENT_JOB_INVALID');
        const id = (job.payload as {
            runId: string;
        }).runId;
        let attempted = false, objectKey: string | undefined, assetCommitted = false;
        try {
            const run = await this.prisma.aiAgentRun.findUniqueOrThrow({ where: { id } });
            if (run.jobId !== job.id)
                throw new Error('AI_JOB_SCOPE_INVALID');
            if (['succeeded', 'failed', 'unknown'].includes(run.status))
                return { resultReference: { runId: id, status: run.status } };
            if (run.status === 'running') {
                await this.finishFailure(id, !!run.attemptedAt, 'PREVIOUS_ATTEMPT_UNCERTAIN');
                return { resultReference: { runId: id } };
            }
            await this.context(run.memberId, run.workspaceId, P.aiExecute);
            const current = await this.prisma.$transaction(tx => this.configuration.current(tx));
            if (current.projectId !== run.projectId || run.expiresAt.getTime() <= Date.now() || !run.input || !run.snapshot)
                throw new Error('AI_CONFIGURATION_CHANGED');
            const s = run.snapshot as unknown as AiAgentSnapshot;
            if (!isDeepStrictEqual(this.snapshot(current.catalog, run.agentCode), s))
                throw new Error('AI_CONFIGURATION_CHANGED');
            this.provider.assertLive(s, this.configuration.approvedBases());
            const credential = await this.secrets.resolveTrusted(s.provider.credentialRef);
            const changed = await this.prisma.aiAgentRun.updateMany({ where: { id, status: 'queued' }, data: { status: 'running' } });
            if (changed.count !== 1)
                return { resultReference: { runId: id } };
            const trace = await this.traces.start({ jobId: job.id, attempt: job.attempt ?? 1, correlationId: job.correlationId || job.id, projectId: run.projectId, capabilityCode: s.model.capability === 'image' ? 'image.generate' : 'text.generate', input: run.input });
            await this.traces.setProvider(trace.id, s.provider.code, s.model.code);
            const signal = AbortSignal.any([job.signal, AbortSignal.timeout(170000)]);
            signal.throwIfAborted();
            const entering = await this.prisma.aiAgentRun.updateMany({ where: { id, status: 'running', expiresAt: { gt: new Date() } }, data: { attemptedAt: new Date() } });
            if (entering.count !== 1)
                throw new Error('AI_RUN_EXPIRED');
            attempted = true;
            const result = await this.provider.invoke(s, run.input as Record<string, string>, credential, signal);
            signal.throwIfAborted();
            let asset: Prisma.FileAssetUncheckedCreateInput | undefined;
            if (result.bytes) {
                objectKey = randomUUID();
                const stored = await this.storage.write(objectKey, result.bytes), assetId = randomUUID();
                asset = { id: assetId, originalName: 'generated-avatar.png', filename: objectKey + '.png', mimeType: 'image/png', size: stored.size, path: stored.path, url: '/api/client/ai/runs/' + id + '/image', storageType: 'local', objectKey, checksum: createHash('sha256').update(result.bytes).digest('hex'), projectId: run.projectId, workspaceId: run.workspaceId, pluginCode: 'aij-ai', ownerType: 'ai-run', ownerId: id, uploaderId: run.memberId, status: 'active' };
            }
            const amount = this.budget.estimate(s.model, result.usage);
            await this.prisma.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM ai_agent_run WHERE id=${id} FOR UPDATE`;
                const r = await tx.aiAgentRun.findUniqueOrThrow({ where: { id } });
                if (r.status !== 'running' || r.expiresAt.getTime() <= Date.now())
                    throw new Error('AI_RUN_NO_LONGER_WRITABLE');
                if (asset)
                    await tx.fileAsset.create({ data: asset });
                await this.budget.settle(tx, id, amount);
                await this.traces.succeed(trace.id, { output: result.output, usage: result.usage }, tx);
                await tx.aiAgentRun.update({ where: { id }, data: { status: 'succeeded', output: json(result.output), estimatedCostNanos: amount, budgetStatus: 'settled', imageAssetId: asset?.id ?? null, completedAt: new Date() } });
            });
            assetCommitted = true;
            return { resultReference: { runId: id, status: 'succeeded' } };
        }
        catch {
            if (objectKey && !assetCommitted)
                await this.storage.remove(objectKey).catch(() => undefined);
            await this.finishFailure(id, attempted, attempted ? 'UPSTREAM_RESULT_UNCERTAIN' : 'AI_EXECUTION_DENIED');
            return { resultReference: { runId: id, status: attempted ? 'unknown' : 'failed' } };
        }
    }
    async image(memberId: string, workspaceId: string, id: string) {
        await this.context(memberId, workspaceId, P.aiRead);
        const projectId = await this.prisma.$transaction(tx => this.plugins.projectId(tx));
        const run = await this.prisma.aiAgentRun.findFirst({ where: { id, projectId, workspaceId, memberId, status: 'succeeded' } });
        const file = run?.imageAssetId ? await this.prisma.fileAsset.findFirst({ where: { id: run.imageAssetId, projectId, workspaceId, pluginCode: 'aij-ai', ownerType: 'ai-run', ownerId: id, uploaderId: memberId, status: 'active', deletedAt: null } }) : null;
        if (!file)
            throw new NotFoundException('AI image unavailable');
        return { bytes: await this.content.read(file), mimeType: file.mimeType };
    }
    async cleanup(now = new Date()) {
        const rows = await this.prisma.aiAgentRun.findMany({ where: { contentPurgedAt: null, expiresAt: { lte: now } }, take: 100, orderBy: { expiresAt: 'asc' } });
        for (const row of rows) {
            if (['queued', 'running'].includes(row.status))
                await this.finishFailure(row.id, !!row.attemptedAt, 'RETENTION_EXPIRED');
            await this.prisma.aiAgentRun.update({ where: { id: row.id }, data: { input: Prisma.DbNull, output: Prisma.DbNull, snapshot: Prisma.DbNull, contentPurgedAt: now } });
        }
        return rows.length;
    }
}
