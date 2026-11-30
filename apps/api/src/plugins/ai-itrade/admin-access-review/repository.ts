import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ReviewDirectoryScope, ReviewScope } from "./ports";
import { page, type EnterpriseItem, type Page, type PageQuery, type RequestState } from "./dto";

export const ADMIN_ACCESS_REVIEW_REPOSITORY = "ITRADE_ADMIN_ACCESS_REVIEW_REPOSITORY";
export type RequestRecord = {
  id: string; namespace: string; projectId: string; enterpriseId: string; workspaceId: string;
  applicantSysUserId: string; applicantName: string; targetSysUserId: string; targetName: string;
  applicantSessionId: string; applicantTokenVersion: number; applicantTransport: "cookie" | "bearer";
  applicantAuthorityFingerprint: string; targetFingerprint: string; beforeGrantFingerprint: string | null;
  requestKey: string; requestHash: string; schemaVersion: 1;
  reason: string; state: RequestState; revision: number; createdAt: Date | string; expiresAt: Date | string;
  reviewerSysUserId: string | null; reviewerName: string | null; decision: "approve" | "return" | null;
  decisionReason: string | null; decisionKey: string | null; decisionHash: string | null; decidedAt: Date | string | null;
  grantId: string | null; grantFingerprint: string | null;
};
export type NewRequest = Omit<RequestRecord, "applicantName" | "targetName" | "reviewerName">;
export type DecisionUpdate = Pick<RequestRecord, "reviewerSysUserId" | "decision" | "decisionReason" | "decisionKey" |
  "decisionHash" | "decidedAt" | "grantId" | "grantFingerprint"> & { state: "approved" | "returned" };
export interface ReviewRepositoryPort {
  directory(scope: ReviewDirectoryScope, query: PageQuery): Promise<Page<EnterpriseItem>>;
  lockCreateKey(scope: ReviewScope, key: string): Promise<void>;
  findByCreateKey(scope: ReviewScope, key: string): Promise<RequestRecord | null>;
  create(scope: ReviewScope, input: NewRequest): Promise<void>;
  find(scope: ReviewScope, id: string, lock: boolean): Promise<RequestRecord | null>;
  list(scope: ReviewScope, query: PageQuery): Promise<{ items: RequestRecord[]; total: number }>;
  assertDecisionKeyAvailable(scope: ReviewScope, key: string, id: string): Promise<void>;
  decide(scope: ReviewScope, id: string, expectedRevision: number, update: DecisionUpdate): Promise<void>;
}
const columns = Prisma.sql`r.id,r.namespace,r.project_id AS "projectId",r.enterprise_id AS "enterpriseId",r.workspace_id AS "workspaceId",
  r.applicant_sys_user_id AS "applicantSysUserId",a.real_name AS "applicantName",r.target_sys_user_id AS "targetSysUserId",t.real_name AS "targetName",
  r.applicant_session_id AS "applicantSessionId",r.applicant_token_version AS "applicantTokenVersion",r.applicant_transport AS "applicantTransport",
  r.applicant_authority_fingerprint AS "applicantAuthorityFingerprint",r.target_fingerprint AS "targetFingerprint",
  r.before_grant_fingerprint AS "beforeGrantFingerprint",r.request_key AS "requestKey",r.request_hash AS "requestHash",r.schema_version AS "schemaVersion",
  r.reason,r.state,r.revision,r.created_at AS "createdAt",r.expires_at AS "expiresAt",
  r.reviewer_sys_user_id AS "reviewerSysUserId",v.real_name AS "reviewerName",r.decision,r.decision_reason AS "decisionReason",
  r.decision_key AS "decisionKey",r.decision_hash AS "decisionHash",r.decided_at AS "decidedAt",
  r.grant_id AS "grantId",r.grant_fingerprint AS "grantFingerprint"`;
const source = Prisma.sql`public.ai_itrade_admin_access_request r
  JOIN public.sys_user a ON a.id=r.applicant_sys_user_id JOIN public.sys_user t ON t.id=r.target_sys_user_id
  LEFT JOIN public.sys_user v ON v.id=r.reviewer_sys_user_id`;
const scopeWhere = (scope: ReviewScope) => Prisma.sql`r.namespace=${scope.namespace} AND r.project_id=${scope.projectId}
  AND r.enterprise_id=${scope.enterpriseId} AND r.workspace_id=${scope.workspaceId}`;

/** Metadata only; parameterized original tx SQL. Never reads credentials or writes grants/audit. */
export class ReviewRepository implements ReviewRepositoryPort {
  async directory(scope: ReviewDirectoryScope, query: PageQuery): Promise<Page<EnterpriseItem>> {
    const allowed = scope.workspaceIds.length ? Prisma.sql`e.workspace_id IN (${Prisma.join([...scope.workspaceIds])})` : Prisma.sql`FALSE`;
    const rows = await scope.tx.$queryRaw<{ items: EnterpriseItem[]; total: number }[]>(Prisma.sql`WITH scoped AS (
      SELECT e.id AS "enterpriseId",e.name,e.workspace_id AS "workspaceId",e.synthetic
      FROM public.ai_itrade_enterprise e JOIN public.client_workspace w ON w.id=e.workspace_id
      WHERE e.project_id=${scope.projectId} AND e.status='active' AND w.status='active' AND w.deleted_at IS NULL
      AND w.kind='organization' AND w.personal_owner_member_id IS NULL AND ${allowed} FOR SHARE OF e,w)
      SELECT (SELECT count(*)::int FROM scoped) AS total,(SELECT COALESCE(jsonb_agg(p ORDER BY p.name,p."enterpriseId"),'[]'::jsonb)
      FROM (SELECT * FROM scoped ORDER BY name,"enterpriseId" LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}) p) AS items`);
    if (rows.length !== 1) throw new ConflictException("Directory snapshot changed");
    return page(rows[0].items, rows[0].total, query, row => ({ enterpriseId: row.enterpriseId, name: row.name,
      workspaceId: row.workspaceId, synthetic: row.synthetic }));
  }
  async lockCreateKey(scope: ReviewScope, key: string): Promise<void> {
    const lock = JSON.stringify(["itrade-access-review:create", scope.namespace, scope.projectId, scope.actorSysUserId, key]);
    await scope.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock},0))`;
  }
  async findByCreateKey(scope: ReviewScope, key: string): Promise<RequestRecord | null> {
    const rows = await scope.tx.$queryRaw<RequestRecord[]>(Prisma.sql`SELECT ${columns} FROM ${source}
      WHERE r.namespace=${scope.namespace} AND r.project_id=${scope.projectId} AND r.applicant_sys_user_id=${scope.actorSysUserId}
      AND r.request_key=${key} FOR UPDATE OF r`);
    return rows[0] ?? null;
  }
  async create(scope: ReviewScope, r: NewRequest): Promise<void> {
    await scope.tx.$executeRaw`INSERT INTO public.ai_itrade_admin_access_request
      (id,namespace,project_id,enterprise_id,workspace_id,applicant_sys_user_id,target_sys_user_id,
       applicant_session_id,applicant_token_version,applicant_transport,applicant_authority_fingerprint,
       target_fingerprint,before_grant_fingerprint,request_key,request_hash,schema_version,reason,state,revision,created_at,expires_at)
      VALUES (${r.id},${scope.namespace},${scope.projectId},${scope.enterpriseId},${scope.workspaceId},${scope.actorSysUserId},${r.targetSysUserId},
       ${r.applicantSessionId},${r.applicantTokenVersion},${r.applicantTransport},${r.applicantAuthorityFingerprint},
       ${r.targetFingerprint},${r.beforeGrantFingerprint},${r.requestKey},${r.requestHash},1,${r.reason},'pending',1,
       ${new Date(r.createdAt)},${new Date(r.expiresAt)})`;
  }
  async find(scope: ReviewScope, id: string, lock: boolean): Promise<RequestRecord | null> {
    const rows = await scope.tx.$queryRaw<RequestRecord[]>(Prisma.sql`SELECT ${columns} FROM ${source}
      WHERE ${scopeWhere(scope)} AND r.id=${id} ${lock ? Prisma.sql`FOR UPDATE OF r` : Prisma.empty}`);
    return rows[0] ?? null;
  }
  async list(scope: ReviewScope, query: PageQuery): Promise<{ items: RequestRecord[]; total: number }> {
    const rows = await scope.tx.$queryRaw<{ items: RequestRecord[]; total: number }[]>(Prisma.sql`WITH scoped AS (
      SELECT ${columns} FROM ${source} WHERE ${scopeWhere(scope)})
      SELECT (SELECT count(*)::int FROM scoped) AS total,
      (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC,p.id DESC),'[]'::jsonb)
       FROM (SELECT * FROM scoped ORDER BY "createdAt" DESC,id DESC LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}) p) AS items`);
    if (rows.length !== 1) throw new ConflictException("Request snapshot changed");
    return rows[0];
  }
  async assertDecisionKeyAvailable(scope: ReviewScope, key: string, id: string): Promise<void> {
    const lock = JSON.stringify(["itrade-access-review:decision", scope.namespace, scope.projectId, scope.actorSysUserId, key]);
    await scope.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock},0))`;
    const rows = await scope.tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.ai_itrade_admin_access_request
      WHERE namespace=${scope.namespace} AND project_id=${scope.projectId} AND reviewer_sys_user_id=${scope.actorSysUserId}
      AND decision_key=${key}`;
    if (rows.some(row => row.id !== id)) throw new ConflictException("Decision key already used");
  }
  async decide(scope: ReviewScope, id: string, expectedRevision: number, r: DecisionUpdate): Promise<void> {
    const affected = await scope.tx.$executeRaw`UPDATE public.ai_itrade_admin_access_request SET
      state=${r.state},revision=revision+1,reviewer_sys_user_id=${scope.actorSysUserId},decision=${r.decision},
      decision_reason=${r.decisionReason},decision_key=${r.decisionKey},decision_hash=${r.decisionHash},decided_at=${new Date(r.decidedAt!)},
      grant_id=${r.grantId},grant_fingerprint=${r.grantFingerprint}
      WHERE namespace=${scope.namespace} AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId}
      AND workspace_id=${scope.workspaceId} AND id=${id} AND state='pending' AND revision=${expectedRevision}`;
    if (affected !== 1) throw new ConflictException("Request revision changed");
  }
}
