import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type BusinessScope, type ITradeBusinessAccess } from "./business-access.port";
import { CreateMarketingTaskDto, MarketingEnterpriseQueryDto, marketingInput, marketingRecordId, MarketingTaskListDto, UpdateMarketingTaskDto,
  type MarketingTaskDto, type MarketingTaskPageDto, type MarketingTaskVersionDto } from "./marketing-tasks.dto";

type TaskRow = Omit<MarketingTaskDto, "createdAt" | "updatedAt"> & { createdAt: Date | string; updatedAt: Date | string };
type VersionRow = Omit<MarketingTaskVersionDto, "createdAt"> & { createdAt: Date | string };
const enterpriseWide = (scope: BusinessScope) => scope.role !== "user" && scope.recordVisibility === "enterprise";
const oneRow = (count: number) => { if (count !== 1) throw new ServiceUnavailableException("Marketing task storage unavailable"); };
const iso = (value: Date | string) => new Date(value).toISOString();
function taskDto(row: TaskRow): MarketingTaskDto {
  if (row.draft?.enterpriseId !== row.enterpriseId) throw new ServiceUnavailableException("Marketing task storage unavailable");
  return { ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}

/** All persistence and success auditing remain inside the shared gate transaction. */
@Injectable()
export class MarketingTasksService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess) {}

  list(request: ClientRequest, input: unknown): Promise<MarketingTaskPageDto> {
    const q = marketingInput(MarketingTaskListDto, input);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.list" }, async scope => {
      // One statement gives the count and page the same snapshot, including an empty/out-of-range page.
      const [result] = await scope.tx.$queryRaw<{ total: number; items: TaskRow[] }[]>`
        WITH visible AS (
          SELECT r.id, r.enterprise_id AS "enterpriseId", r.owner_member_id AS "ownerMemberId",
            t.revision, t.draft, t.step, r.created_at AS "createdAt", t.updated_at AS "updatedAt", r.synthetic
          FROM ai_itrade_scoped_record r JOIN ai_itrade_marketing_task t ON t.record_id = r.id
          WHERE r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
            AND r.kind = 'marketing-task' AND r.status = 'active'
            AND (${enterpriseWide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
              SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id
                AND a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId}
            ))
        )
        SELECT (SELECT count(*)::int FROM visible) AS total,
          (SELECT COALESCE(jsonb_agg(p ORDER BY p."updatedAt" DESC, p.id DESC), '[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY "updatedAt" DESC, id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;
      if (!result) throw new ServiceUnavailableException("Marketing task storage unavailable");
      return { items: result.items.map(taskDto), total: result.total, page: q.page, pageSize: q.pageSize };
    });
  }

  create(request: ClientRequest, input: unknown): Promise<MarketingTaskDto> {
    const body = marketingInput(CreateMarketingTaskDto, input);
    return this.access.run(request, "operate", { enterpriseId: body.enterpriseId, kind: "marketing-task", create: true, event: "marketing-task.create" }, async scope => {
      const id = randomUUID();
      const draft = JSON.stringify(body.draft);
      oneRow(await scope.tx.$executeRaw`
        INSERT INTO ai_itrade_scoped_record
          (id, project_id, enterprise_id, source_key, kind, title, source_ref, owner_member_id, synthetic, status, created_at, updated_at)
        VALUES (${id}, ${scope.projectId}, ${scope.enterpriseId}, ${"marketing-task:" + id}, 'marketing-task', ${body.draft.product},
          ${"urn:ai-itrade:marketing-task:" + id}, ${scope.memberId}, ${scope.synthetic}, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
      oneRow(await scope.tx.$executeRaw`
        INSERT INTO ai_itrade_marketing_task (record_id, revision, draft, step, updated_by, updated_at)
        VALUES (${id}, 1, ${draft}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`);
      oneRow(await scope.tx.$executeRaw`
        INSERT INTO ai_itrade_marketing_task_version (record_id, revision, draft, step, actor_member_id, created_at)
        VALUES (${id}, 1, ${draft}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`);
      return this.read(scope, id);
    });
  }

  detail(request: ClientRequest, id: string, input: unknown): Promise<MarketingTaskDto> {
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    marketingRecordId(id);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", recordId: id, event: "marketing-task.read" }, scope => this.read(scope, id));
  }

  update(request: ClientRequest, id: string, input: unknown): Promise<MarketingTaskDto> {
    const body = marketingInput(UpdateMarketingTaskDto, input);
    marketingRecordId(id);
    return this.access.run(request, "operate", { enterpriseId: body.enterpriseId, kind: "marketing-task", recordId: id, event: "marketing-task.update" }, async scope => {
      // Shared lock order: gate's identity/grant locks → ScopedRecord → task. Never lock task first.
      const locked = await scope.tx.$queryRaw<{ id: string }[]>`
        SELECT r.id FROM ai_itrade_scoped_record r WHERE r.id = ${id}
          AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
          AND r.kind = 'marketing-task' AND r.status = 'active'
          AND (${enterpriseWide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
            SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id
              AND a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId}
          )) FOR UPDATE OF r`;
      if (locked.length !== 1) throw new NotFoundException("Marketing task unavailable");
      const draft = JSON.stringify(body.draft);
      const updated = await scope.tx.$queryRaw<{ revision: number }[]>`
        UPDATE ai_itrade_marketing_task SET revision = revision + 1, draft = ${draft}::jsonb,
          step = ${body.step}, updated_by = ${scope.memberId}, updated_at = CURRENT_TIMESTAMP
        WHERE record_id = ${id} AND revision = ${body.expectedRevision} RETURNING revision`;
      if (updated.length === 0) throw new ConflictException("Marketing task revision conflict");
      if (updated.length !== 1 || updated[0].revision !== body.expectedRevision + 1) throw new ServiceUnavailableException("Marketing task storage unavailable");
      oneRow(await scope.tx.$executeRaw`
        INSERT INTO ai_itrade_marketing_task_version (record_id, revision, draft, step, actor_member_id, created_at)
        VALUES (${id}, ${updated[0].revision}, ${draft}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`);
      oneRow(await scope.tx.$executeRaw`
        UPDATE ai_itrade_scoped_record SET title = ${body.draft.product}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}`);
      return this.read(scope, id);
    });
  }

  versions(request: ClientRequest, id: string, input: unknown): Promise<MarketingTaskVersionDto[]> {
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    marketingRecordId(id);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", recordId: id, event: "marketing-task.versions" }, async scope => {
      await this.read(scope, id);
      const rows = await scope.tx.$queryRaw<VersionRow[]>`
        SELECT v.revision, v.draft, v.step, v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt"
        FROM ai_itrade_marketing_task_version v WHERE v.record_id = ${id} ORDER BY v.revision DESC LIMIT 1001`;
      if (rows.length > 1000 || rows.some(row => row.draft?.enterpriseId !== scope.enterpriseId)) {
        throw new ServiceUnavailableException("Marketing task version window unavailable");
      }
      return rows.map(row => ({ ...row, createdAt: iso(row.createdAt) }));
    });
  }

  exportSnapshot(request: ClientRequest, id: string, input: unknown) {
    const q = marketingInput(MarketingEnterpriseQueryDto, input);
    marketingRecordId(id);
    // Return a JSON value, never send a response/bytes inside the callback. run must commit AuditLog first.
    return this.access.run(request, "export", { enterpriseId: q.enterpriseId, kind: "marketing-task", recordId: id, event: "marketing-task.export" }, async scope => ({
      format: "ai-itrade-marketing-task/v1" as const, exportedAt: new Date().toISOString(), task: await this.read(scope, id),
    }));
  }

  private async read(scope: BusinessScope, id: string): Promise<MarketingTaskDto> {
    const rows = await scope.tx.$queryRaw<TaskRow[]>`
      SELECT r.id, r.enterprise_id AS "enterpriseId", r.owner_member_id AS "ownerMemberId",
        t.revision, t.draft, t.step, r.created_at AS "createdAt", t.updated_at AS "updatedAt", r.synthetic
      FROM ai_itrade_scoped_record r JOIN ai_itrade_marketing_task t ON t.record_id = r.id
      WHERE r.id = ${id} AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
        AND r.kind = 'marketing-task' AND r.status = 'active'
        AND (${enterpriseWide(scope)}::boolean OR r.owner_member_id = ${scope.memberId} OR EXISTS (
          SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id = r.id
            AND a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.member_id = ${scope.memberId}
        ))`;
    if (rows.length !== 1) throw new NotFoundException("Marketing task unavailable");
    return taskDto(rows[0]);
  }
}
