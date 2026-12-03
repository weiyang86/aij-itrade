import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { randomUUID, createHash } from "node:crypto";
import { PrismaService } from "../../../prisma/prisma.service";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { RuntimeRegistry } from "../../../async-runtime/registry";
import { JobService } from "../../../async-runtime/job.service";
import { ConfigurationService } from "../../../configuration/configuration.service";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import type { BusinessAccessPort } from "../business-access/types";
import { ITradeKnowledgeOwnerBridge } from "../enterprise-knowledge-owner.bridge";
import { knowledgeInput, KnowledgeEnterpriseDto, KnowledgePageDto } from "../enterprise-knowledge/enterprise-knowledge.dto";
import { NEWS_SECRET_KEY } from "./contract";
import { NEWS_CATEGORIES, NEWS_CLASSIFICATION_VERSION, newsCategoryExpression } from "./categories";
import { boundedNewsResponse, parseBochaResults, parseWtoFeed, WTO_FEED, type NewsItem } from "./providers";
export const NEWS_REFRESH_JOB = 'ai-itrade.public-news-refresh';
type FeedRow = { id: string; title: string; url: string; summary: string; publisher: string; publishedAt: Date | null; fetchedAt: Date; provider: string };
@Injectable()
export class TradeNewsFeedService {
  constructor(private readonly prisma: PrismaService, private readonly modules: ModuleRef, private readonly plugins: PluginRuntimeAccessService,
    @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort) {}
  private config() { return this.modules.get(ConfigurationService, { strict: false }); }
  onModuleInit() {
    const registry = this.modules.get(RuntimeRegistry, { strict: false });
    registry.registerOrchestratedJob(NEWS_REFRESH_JOB, 1, async job => {
      const p = job.payload as { scheduledAt?: string; force?: boolean };
      if (!p || Object.keys(p).sort().join() !== 'force,scheduledAt' || typeof p.force !== 'boolean' || typeof p.scheduledAt !== 'string' || !Number.isFinite(Date.parse(p.scheduledAt))) throw new Error('NEWS_JOB_INVALID');
      return { resultReference: await this.refresh(job.id, p.force, job.signal) };
    });
    registry.registerSchedule({ code: NEWS_REFRESH_JOB, intervalMs: 300000, job: now => ({ type: NEWS_REFRESH_JOB, version: 1,
      payload: { scheduledAt: now.toISOString(), force: false }, scope: { type: 'global', id: 'ai-itrade-public-news' },
      idempotencyKey: 'public-news:' + now.toISOString(), maxAttempts: 1, timeoutMs: 30000 }) });
  }
  async adminRead(r: AdminRequest) {
    const config = await this.config().readITradeNewsSettings(r);
    const status = await this.prisma.$transaction(async tx => {
      const projectId = await this.plugins.projectId(tx); await this.plugins.assertEnabledInTransaction(tx, projectId, 'ai-itrade');
      return (await tx.$queryRaw<Record<string, unknown>[]>`SELECT provider,status,last_attempt_at,last_success_at,error_code,item_count,runtime_job_id FROM public.ai_itrade_news_feed_state WHERE project_id=${projectId}`)[0] ?? null;
    });
    return { ...config, status, bochaCredential: '通过原密钥引用和项目配置 itrade.news.apiKey 设置' };
  }
  adminSave(r: AdminRequest, value: unknown) { return this.config().saveITradeNewsSettings(r, value); }
  async enqueue(r: AdminRequest) {
    await this.config().readITradeNewsSettings(r); // Original real session/config permission rechecked.
    const projectId = await this.prisma.$transaction(tx => this.plugins.projectId(tx));
    const job = await this.modules.get(JobService, { strict: false }).enqueueIdempotent({ type: NEWS_REFRESH_JOB, version: 1,
      payload: { scheduledAt: new Date(Math.floor(Date.now()/60000)*60000).toISOString(), force: true }, scope: { type: 'plugin', id: projectId, pluginCode: 'ai-itrade' },
      idempotencyKey: 'news-manual:' + Math.floor(Date.now()/60000), maxAttempts: 1, timeoutMs: 30000, correlationId: r.correlationId });
    return { jobId: job.id, status: 'queued' as const };
  }
  async list(r: ClientRequest, raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadRequestException('Invalid news query');
    const v = raw as Record<string, unknown>, { query = '', category = 'all', ...page } = v;
    if (typeof category !== 'string' || !['all', ...NEWS_CATEGORIES.map(c => c.id)].includes(category)) throw new BadRequestException('Invalid news category');
    if (typeof query !== 'string' || query.length > 100 || [...query].some(c => c.charCodeAt(0) < 32)) throw new BadRequestException('Invalid news query');
    const d = knowledgeInput(KnowledgePageDto, page);
    return this.access.run(r, 'view', { enterpriseId: d.enterpriseId, kind: 'enterprise-knowledge', event: 'enterprise-knowledge.news-view' }, async c => {
      await this.modules.get<ITradeKnowledgeOwnerBridge>('ITRADE_ENTERPRISE_KNOWLEDGE_OWNER', { strict: false }).assertQueryAccess({ ...c, claims: r.clientClaims!, visibility: 'own' });
      const config = await this.config().readITradeNewsSettingsInTransaction(c.tx, c.projectId);
      const escaped = '%' + query.trim().replace(/[\\%_]/g, '\\$&') + '%';
      const base = Prisma.sql`project_id=${c.projectId} AND provider=${config.settings.provider} AND (title ILIKE ${escaped} OR summary ILIKE ${escaped})`;
      const kind = newsCategoryExpression(), where = category === 'all' ? base : Prisma.sql`${base} AND (${kind})=${category}`;
      const counts = await c.tx.$queryRaw<{ category: string; count: number }[]>(Prisma.sql`SELECT ${kind} AS category,count(*)::int AS count FROM public.ai_itrade_news_feed_item WHERE ${base} GROUP BY 1`);
      const [{ total }] = await c.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_itrade_news_feed_item WHERE ${where}`);
      const rows = await c.tx.$queryRaw<(FeedRow & { category: string })[]>(Prisma.sql`SELECT id,title,url,summary,publisher,published_at AS "publishedAt",fetched_at AS "fetchedAt",provider,${kind} AS category FROM public.ai_itrade_news_feed_item WHERE ${where}
        ORDER BY published_at DESC NULLS LAST,fetched_at DESC,id ASC OFFSET ${(d.page-1)*d.pageSize} LIMIT ${d.pageSize}`);
      const state = (await c.tx.$queryRaw<Record<string, unknown>[]>`SELECT provider,status,last_attempt_at,last_success_at,error_code,item_count FROM public.ai_itrade_news_feed_state WHERE project_id=${c.projectId}`)[0] ?? null;
      const categories = [{ id: 'all', label: '全部资讯', count: counts.reduce((sum,c) => sum+c.count,0) }, ...NEWS_CATEGORIES.map(c => ({ id: c.id, label: c.label, count: counts.find(v => v.category === c.id)?.count ?? 0 }))];
      return { items: rows.map(v => ({ ...v, publishedAt: v.publishedAt?.toISOString() ?? null, fetchedAt: v.fetchedAt.toISOString() })), total, page: d.page, pageSize: d.pageSize, category, categories, classificationVersion: NEWS_CLASSIFICATION_VERSION,
        settings: { enabled: config.settings.enabled, intervalMinutes: config.settings.intervalMinutes, provider: config.settings.provider }, state };
    });
  }
  importMaterial(r: ClientRequest, raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).sort().join() !== 'enterpriseId,itemId') throw new BadRequestException('Invalid news selection');
    const v = raw as { enterpriseId: string; itemId: string }, d = knowledgeInput(KnowledgeEnterpriseDto, { enterpriseId: v.enterpriseId });
    if (typeof v.itemId !== 'string' || !/^[a-f0-9]{64}$/.test(v.itemId)) throw new BadRequestException('Invalid news selection');
    return this.access.run(r, 'operate', { enterpriseId: d.enterpriseId, kind: 'enterprise-knowledge', event: 'enterprise-knowledge.import' }, async c => {
      const owner = this.modules.get<ITradeKnowledgeOwnerBridge>('ITRADE_ENTERPRISE_KNOWLEDGE_OWNER', { strict: false });
      const [row] = await c.tx.$queryRaw<FeedRow[]>`SELECT id,title,url,summary,publisher,published_at AS "publishedAt",fetched_at AS "fetchedAt",provider FROM public.ai_itrade_news_feed_item WHERE project_id=${c.projectId} AND id=${v.itemId} FOR SHARE`;
      if (!row) throw new NotFoundException('News unavailable');
      const content = `${row.title}\n来源：${row.publisher}\n原文：${row.url}\n发布时间：${row.publishedAt?.toISOString() ?? '来源未报告'}\n采集时间：${row.fetchedAt.toISOString()}\n\n${row.summary}\n\n以上为公开资讯摘要，全文与最新状态请核对原文，不构成合规或经营结论。`;
      const digest = createHash('sha256').update(content).digest('hex'), code = 'news-' + digest.slice(0, 40);
      await c.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${c.projectId + ':' + c.memberId + ':' + code},0))`;
      const [existing] = await c.tx.$queryRaw<{ id: string; status: string }[]>`SELECT id,status FROM public.ai_knowledge_document WHERE workspace_id=${c.workspaceId} AND application_code='ai-itrade' AND application_scope_id=${c.enterpriseId} AND created_by_member_id=${c.memberId} AND document_code=${code} AND deleted_at IS NULL FOR SHARE`;
      if (existing?.status === 'inactive') throw new ConflictException('Previously saved news material is inactive');
      const ctx = { ...c, claims: r.clientClaims!, correlationId: r.correlationId, visibility: 'own' as const };
      const doc = existing ? await owner.read(ctx, existing.id) : await owner.create(ctx, { documentCode: code, title: row.title.slice(0, 160), content });
      await c.tx.$executeRaw`INSERT INTO public.ai_itrade_news_material(document_id,source_revision,project_id,enterprise_id,owner_member_id,feed_item_id,content_digest)
        VALUES(${doc.id},1,${c.projectId},${c.enterpriseId},${c.memberId},${row.id},${digest}) ON CONFLICT(document_id,source_revision) DO NOTHING`;
      return { documentId: doc.id, title: doc.title, saved: true, repeated: !!existing, questionSuggestion: row.title.slice(0, 280) + '：请概括这条资讯的要点与需要进一步核实的信息。' };
    });
  }
  async refresh(jobId: string, force: boolean, outerSignal: AbortSignal) {
    const lease = randomUUID();
    const admission = await this.prisma.$transaction(async tx => {
      const projectId = await this.plugins.projectId(tx); await this.plugins.assertEnabledInTransaction(tx, projectId, 'ai-itrade');
      const config = await this.config().readITradeNewsSettingsInTransaction(tx, projectId);
      if (!config.settings.enabled) return null;
      const minAge = force ? 60000 : config.settings.intervalMinutes * 60000;
      const rows = await tx.$queryRaw<{ project_id: string }[]>`INSERT INTO public.ai_itrade_news_feed_state(project_id,provider,lease_id,lease_until,last_attempt_at,status,config_version,runtime_job_id)
        VALUES(${projectId},${config.settings.provider},${lease},clock_timestamp()+interval '45 seconds',clock_timestamp(),'running',${config.version},${jobId})
        ON CONFLICT(project_id) DO UPDATE SET provider=EXCLUDED.provider,lease_id=EXCLUDED.lease_id,lease_until=EXCLUDED.lease_until,last_attempt_at=EXCLUDED.last_attempt_at,status='running',error_code=NULL,config_version=EXCLUDED.config_version,runtime_job_id=EXCLUDED.runtime_job_id
        WHERE (ai_itrade_news_feed_state.lease_until IS NULL OR ai_itrade_news_feed_state.lease_until<clock_timestamp())
          AND (ai_itrade_news_feed_state.last_attempt_at IS NULL OR ai_itrade_news_feed_state.last_attempt_at<clock_timestamp()-${minAge}*interval '1 millisecond') RETURNING project_id`;
      return rows.length ? { projectId, config } : null;
    });
    if (!admission) return { status: 'not-due-or-disabled' };
    const { projectId, config } = admission;
    try {
      const signal = AbortSignal.any([outerSignal, AbortSignal.timeout(15000)]); let items: NewsItem[];
      if (config.settings.provider === 'wto') items = parseWtoFeed(await boundedNewsResponse(await fetch(WTO_FEED, { signal, redirect: 'error' })));
      else {
        const key = await this.config().resolveTrustedSecret(NEWS_SECRET_KEY);
        const response = await fetch('https://api.bochaai.com/v1/web-search', { method: 'POST', redirect: 'error', signal,
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: config.settings.searchQuery, freshness: 'oneWeek', summary: true, count: 10 }) });
        items = parseBochaResults(JSON.parse(await boundedNewsResponse(response)));
      }
      return await this.prisma.$transaction(async tx => {
        await this.plugins.assertEnabledInTransaction(tx, projectId, 'ai-itrade');
        const current = await this.config().readITradeNewsSettingsInTransaction(tx, projectId);
        if (!current.settings.enabled || current.version !== config.version) throw new Error('NEWS_CONFIG_CHANGED');
        const lock = await tx.$queryRaw<{ lease_id: string }[]>`SELECT lease_id FROM public.ai_itrade_news_feed_state WHERE project_id=${projectId} AND lease_id=${lease} FOR UPDATE`;
        if (!lock.length || outerSignal.aborted) throw new Error('NEWS_REFRESH_CANCELLED');
        for (const v of items) await tx.$executeRaw`INSERT INTO public.ai_itrade_news_feed_item(project_id,id,provider,title,url,summary,publisher,published_at,fetched_at,content_digest)
          VALUES(${projectId},${v.id},${v.provider},${v.title},${v.url},${v.summary},${v.publisher},${v.publishedAt ? new Date(v.publishedAt) : null},clock_timestamp(),${createHash('sha256').update(JSON.stringify(v)).digest('hex')})
          ON CONFLICT(project_id,id) DO UPDATE SET title=EXCLUDED.title,url=EXCLUDED.url,summary=EXCLUDED.summary,publisher=EXCLUDED.publisher,published_at=EXCLUDED.published_at,fetched_at=EXCLUDED.fetched_at,content_digest=EXCLUDED.content_digest`;
        await tx.$executeRaw`DELETE FROM public.ai_itrade_news_feed_item WHERE project_id=${projectId} AND id IN (SELECT id FROM public.ai_itrade_news_feed_item WHERE project_id=${projectId} ORDER BY fetched_at DESC,id OFFSET 500)`;
        await tx.auditLog.create({ data: { module: 'ai-itrade', action: 'public_news_refreshed', status: 'success', method: 'JOB', path: 'ai-itrade.public-news-refresh', resourceType: 'public_news_feed', resourceId: projectId,
          requestSummary: { correlationId: jobId }, afterData: { provider: config.settings.provider, count: items.length, configurationVersion: config.version } } });
        await tx.$executeRaw`UPDATE public.ai_itrade_news_feed_state SET status='succeeded',last_success_at=clock_timestamp(),lease_id=NULL,lease_until=NULL,error_code=NULL,item_count=${items.length} WHERE project_id=${projectId} AND lease_id=${lease}`;
        return { status: 'succeeded', count: items.length };
      }, { maxWait: 2000, timeout: 5000 });
    } catch (error) {
      // External errors/headers/keys are never persisted or returned.
      const code = error instanceof Error && /^NEWS_[A-Z_]+$/.test(error.message) ? error.message : config.settings.provider === 'bocha' ? 'NEWS_SEARCH_UNAVAILABLE_OR_UNCONFIGURED' : 'NEWS_FEED_UNAVAILABLE';
      await this.prisma.$transaction(async tx => {
        await tx.$executeRaw`UPDATE public.ai_itrade_news_feed_state SET status='failed',lease_id=NULL,lease_until=NULL,error_code=${code} WHERE project_id=${projectId} AND lease_id=${lease}`;
        await tx.auditLog.create({ data: { module: 'ai-itrade', action: 'public_news_refresh_failed', status: 'failure', method: 'JOB', path: 'ai-itrade.public-news-refresh', resourceType: 'public_news_feed', resourceId: projectId, requestSummary: { correlationId: jobId }, afterData: { errorCode: code } } });
      });
      return { status: 'failed', errorCode: code };
    }
  }
}
