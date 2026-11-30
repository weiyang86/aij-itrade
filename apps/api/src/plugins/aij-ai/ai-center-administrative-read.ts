import { HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../auth/auth.types";
import type { AuthService } from "../../auth/auth.service";
import type { PrismaService } from "../../prisma/prisma.service";
import type { PermissionsService } from "../../rbac/permissions.service";
import type { ManagementAccessService } from "../../rbac/management-access.service";
import type { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import { projectAiTraceMetadata } from "./ai-trace-query.service";

export type AdministrativeRunQuery = { page: number; pageSize: number; status?: string; modelCode?: string; startAt?: string; endAt?: string };
type Run = { id: string; agentCode: string; agentRevision: number; catalogVersion: number; status: string; budgetStatus: string;
  failureCode: string | null; estimatedCostNanos: string; createdAt: Date | string; attemptedAt: Date | string | null;
  completedAt: Date | string | null; jobId: string | null; modelCode: string | null };
type RawTrace = Parameters<typeof projectAiTraceMetadata>[0];
type JsonTrace = Omit<RawTrace, "startedAt" | "completedAt" | "costAmountNanos"> & { startedAt: string; completedAt: string | null; costAmountNanos: string | null };
const runColumns = Prisma.sql`r.id,r.agent_code AS "agentCode",r.agent_revision AS "agentRevision",r.catalog_version AS "catalogVersion",
  r.status,r.budget_status AS "budgetStatus",r.failure_code AS "failureCode",r.estimated_cost_nanos::text AS "estimatedCostNanos",
  r.created_at AS "createdAt",r.attempted_at AS "attemptedAt",r.completed_at AS "completedAt",r.job_id AS "jobId",
  r.snapshot#>>'{model,code}' AS "modelCode"`;
// JSON timestamp values represent original UTC timestamp(3), never the server's local timezone.
const iso = (value: Date | string) => new Date(typeof value === "string" && !/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value + "Z" : value).toISOString();
export type AdministrativeRunBinding = { runId: string; jobId: string | null; projectId: string };
function summary(row: Run) {
  return { runId: row.id, agentCode: row.agentCode, agentRevision: row.agentRevision, catalogVersion: row.catalogVersion,
    status: row.status, budgetStatus: row.budgetStatus, failureCode: row.failureCode,
    modelCode: row.modelCode && /^[a-z][a-z0-9._:-]{0,63}$/.test(row.modelCode) ? row.modelCode : null,
    estimatedCostNanos: row.estimatedCostNanos, createdAt: iso(row.createdAt), completedAt: row.completedAt ? iso(row.completedAt) : null };
}

/** Extends the original Foundation AI read owner. No execution, reconciliation, configuration write or copied Run ledger. */
export class AiCenterAdministrativeReadOwner {
  constructor(private readonly prisma: PrismaService, private readonly management: Pick<ManagementAccessService, "database">,
    private readonly permissions: Pick<PermissionsService, "authorizeInTransaction">, private readonly auth: Pick<AuthService, "assertSessionInTransaction">,
    private readonly plugins: PluginRuntimeAccessService) {}

  private claims(request: AdminRequest): AdminSessionClaims {
    const c = request.adminSession;
    if (!c || c.sub !== request.user?.id || !c.sessionId || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0 ||
      !["cookie", "bearer"].includes(c.transport)) throw new UnauthorizedException("Administrator session required");
    return Object.freeze({ ...c });
  }
  private run<T>(request: AdminRequest, extra: string[], action: string, id: string | undefined,
    operation: (tx: Prisma.TransactionClient, projectId: string) => Promise<T>) {
    const claims = this.claims(request);
    let admittedProjectId: string | undefined;
    return this.management.database(() => this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
      const check = async () => {
        await this.auth.assertSessionInTransaction(tx, claims);
        await this.permissions.authorizeInTransaction(tx, claims.sub, ["admin.runtime.read", ...extra]);
        const projectId = await this.plugins.projectId(tx);
        await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
        await this.plugins.assertEnabledInTransaction(tx, projectId, "aij-ai");
        return projectId;
      };
      const projectId = await check(); admittedProjectId = projectId;
      const result = await operation(tx, projectId);
      await tx.auditLog.create({ data: { module: "aij-ai", action, userId: claims.sub, status: "success", method: "GET",
        resourceType: "ai_agent_run", resourceId: id, path: "/api/plugins/ai-itrade/admin/model-operations/runs",
        requestSummary: { projectId, redacted: true, correlationId: request.correlationId ?? "unavailable" } } });
      await check();
      if (JSON.stringify(request.adminSession) !== JSON.stringify(claims) || request.user?.id !== claims.sub)
        throw new UnauthorizedException("Administrator session changed");
      return result;
    }, { maxWait: 3000, timeout: 10000 })).catch(async error => {
      // Original query transaction has rolled back; never retain exception text, input/output or headers.
      try { await this.prisma.auditLog.create({ data: { module: "aij-ai", action, userId: claims.sub, status: "failed", method: "GET",
        resourceType: "ai_agent_run", resourceId: id, path: "/api/plugins/ai-itrade/admin/model-operations/runs",
        requestSummary: { redacted: true, correlationId: request.correlationId ?? "unavailable", projectId: admittedProjectId ?? null },
        errorMessage: "Run metadata request rejected (" + (error instanceof HttpException ? error.getStatus() : 503) + ")" } }); }
      catch { throw new ServiceUnavailableException("Audit unavailable"); }
      throw error;
    });
  }

  list(request: AdminRequest, query: AdministrativeRunQuery) {
    return this.run(request, [], "run_metadata_listed", undefined, async (tx, projectId) => {
      const where = Prisma.sql`r.project_id=${projectId}
        ${query.status ? Prisma.sql`AND r.status=${query.status}` : Prisma.empty}
        ${query.startAt ? Prisma.sql`AND r.created_at>=${new Date(query.startAt)}` : Prisma.empty}
        ${query.endAt ? Prisma.sql`AND r.created_at<=${new Date(query.endAt)}` : Prisma.empty}
        ${query.modelCode ? Prisma.sql`AND (r.snapshot#>>'{model,code}'=${query.modelCode} OR EXISTS (
          SELECT 1 FROM public.ai_execution_trace t WHERE t.project_id=r.project_id AND t.job_id=r.job_id AND t.model_code=${query.modelCode}))` : Prisma.empty}`;
      // One statement snapshot: concurrent runtime settlement cannot split the count and filtered page.
      const [result] = await tx.$queryRaw<{ total: number; items: Run[] }[]>(Prisma.sql`WITH visible AS (
        SELECT ${runColumns} FROM public.ai_agent_run r WHERE ${where})
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT coalesce(jsonb_agg(p ORDER BY p."createdAt" DESC,p.id DESC),'[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY "createdAt" DESC,id DESC LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}) p) AS items`);
      return { items: result.items.map(summary), total: result.total, page: query.page, pageSize: query.pageSize };
    });
  }

  read<T>(request: AdminRequest, runId: string, extra: string[], augment: (tx: Prisma.TransactionClient, binding: AdministrativeRunBinding) => Promise<T>) {
    return this.run(request, extra, extra.length ? "run_metadata_exported" : "run_metadata_read", runId, async (tx, projectId) => {
      // Run and its safe Trace columns share one SQL snapshot. Raw input/output/snapshot never leave the original owner query.
      const [row] = await tx.$queryRaw<(Run & { traces: JsonTrace[] })[]>(Prisma.sql`SELECT ${runColumns},
        (SELECT coalesce(jsonb_agg(t ORDER BY t.attempt,t.id),'[]'::jsonb) FROM (
          SELECT x.id,x.attempt,x.capability_code AS "capabilityCode",x.provider_code AS "providerCode",x.model_code AS "modelCode",
            x.status,x.failure_category AS "failureCategory",x.input_shape AS "inputShape",x.output_shape AS "outputShape",
            x.prompt_tokens AS "promptTokens",x.completion_tokens AS "completionTokens",x.cached_tokens AS "cachedTokens",
            x.cost_amount_nanos::text AS "costAmountNanos",x.cost_currency AS "costCurrency",x.cost_source AS "costSource",
            x.started_at AS "startedAt",x.completed_at AS "completedAt"
          FROM public.ai_execution_trace x WHERE x.project_id=r.project_id AND x.job_id=r.job_id) t) AS traces
        FROM public.ai_agent_run r WHERE r.id=${runId} AND r.project_id=${projectId}`);
      if (!row) throw new NotFoundException("Run unavailable");
      const traces = row.traces.map(value => { const safe = projectAiTraceMetadata({ ...value, startedAt: new Date(iso(value.startedAt)),
        completedAt: value.completedAt ? new Date(iso(value.completedAt)) : null, costAmountNanos: value.costAmountNanos === null ? null : BigInt(value.costAmountNanos) }); return { ...safe,
        costAmountNanos: safe.costSource === "provider_reported" ? safe.costAmountNanos : null,
        costCurrency: safe.costSource === "provider_reported" ? safe.costCurrency : null,
        startedAt: safe.startedAt.toISOString(), completedAt: safe.completedAt?.toISOString() ?? null }; });
      let auditIds: string[] = [];
      try { await this.permissions.authorizeInTransaction(tx, request.user!.id, ["admin.log.read"]);
        auditIds = (await tx.auditLog.findMany({ where: { resourceType: "ai_agent_run", resourceId: runId,
          requestSummary: { path: ["projectId"], equals: projectId } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true } })).map(a => a.id);
      } catch (error) { if (!(error instanceof Error) || !("getStatus" in error) || (error as { getStatus(): number }).getStatus() !== 403) throw error; }
      return { ...summary(row), promptVersion: null, durationMs: row.completedAt && row.attemptedAt ? Math.max(0, Date.parse(iso(row.completedAt)) - Date.parse(iso(row.attemptedAt))) : null,
        traces, auditIds, ...await augment(tx, { runId, jobId: row.jobId, projectId }) };
    });
  }
}
