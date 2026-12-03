import { BadRequestException, ConflictException, ForbiddenException, GoneException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { ClientAuthService } from "../../../client-auth/client-auth.service";
import type { ClientClaims } from "../../../client-auth/client-auth.security";
import { CLIENT_WORKSPACE_PERMISSION } from "../../../client-workspaces/client-workspace-permissions";
import type { WorkspaceContextService } from "../../../client-workspaces/workspace-context.service";
import type { ClientUploadFile } from "../../../files/client-files.dto";
import type { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { AI_KNOWLEDGE_RETRIEVAL_POLICY, knowledgeTerms } from "../ai-knowledge-retrieval";
import { KNOWLEDGE_CITATION_RETENTION_MS } from "../knowledge-citation";
import { applicationEvidence } from "./evidence";
import { indexedApplicationEvidence, indexedReference } from "./indexed-evidence";
import type { BindKnowledgeRun, KnowledgeDocument, KnowledgeDocumentInput, KnowledgeDocumentPatch, KnowledgeDocumentVersion, KnowledgeEvidence, KnowledgeList, KnowledgeOwnerContext, KnowledgePage, KnowledgeQuestion, KnowledgeQuestionSummary, KnowledgeSearch, KnowledgeSource, ParseKnowledgeImport, PreparedKnowledgeQuestion, SettleKnowledgeQuestion } from "./types";
import type { KnowledgeIndexedSource, KnowledgePublishedSource } from "./types";

export const KNOWLEDGE_APPLICATION_CODE = "ai-itrade";
type DocumentRow = {
  id: string; workspaceId: string; documentCode: string; title: string; content: string; status: "active" | "inactive";
  sourceFilename: string | null; sourceChecksum: string | null; createdAt: Date; updatedAt: Date; revision: number;
};
type QuestionRow = {
  id: string; query: string; status: KnowledgeQuestion["status"]; answer: string | null; citations: unknown;
  refusalCode: string | null; failureCode: string | null; requestFingerprint: string;
  aiRunId: string | null; runtimeJobId: string | null; traceId: string | null; applicationContext: unknown;
  createdAt: Date; updatedAt: Date; contentPurgedAt: Date | null;
};
type VersionRow = Omit<KnowledgeDocumentVersion, "createdAt"> & { createdAt: Date };
type CapturedSource = { documentId: string; revision: number; updatedAt: string; locations: { start: number; end: number }[] };
type ApplicationContext = {
  schemaVersion: 1; projectId: string; enterpriseId: string; claims: ClientClaims;
  sources: CapturedSource[]; promptVersion: string | null;
  selectedSource?: { documentId: string; revision: number; updatedAt: string };
  publishedSource?: KnowledgePublishedSource;
  indexedSource?: KnowledgeIndexedSource;
  unifiedSources?: KnowledgePublishedSource[];
};
const documentColumns = Prisma.sql`id, workspace_id AS "workspaceId", document_code AS "documentCode", title, content, status,
  source_filename AS "sourceFilename", source_checksum AS "sourceChecksum", created_at AS "createdAt", updated_at AS "updatedAt", revision`;
const questionColumns = Prisma.sql`id, query, status, answer, citations, refusal_code AS "refusalCode", failure_code AS "failureCode",
  request_fingerprint AS "requestFingerprint", ai_run_id AS "aiRunId", runtime_job_id AS "runtimeJobId", trace_id AS "traceId",
  application_context AS "applicationContext", created_at AS "createdAt", updated_at AS "updatedAt", content_purged_at AS "contentPurgedAt"`;
const versionColumns = Prisma.sql`document_id AS "documentId", revision, title, content, status,
  source_filename AS "sourceFilename", source_checksum AS "sourceChecksum", actor_member_id AS "actorMemberId", created_at AS "createdAt"`;
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const unavailable = (): never => { throw new NotFoundException("KNOWLEDGE_UNAVAILABLE"); };
const changed = (): never => { throw new ConflictException("SOURCE_CHANGED"); };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function text(value: unknown, maxBytes: number): value is string {
  return typeof value === "string" && !!value.trim() && Buffer.byteLength(value, "utf8") <= maxBytes
    && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
}
function identifier(value: string) {
  if (!/^[a-z0-9]{20,32}$/.test(value)) throw new BadRequestException("KNOWLEDGE_ID_INVALID");
}
function pageInput(value: { page: number; pageSize: number }) {
  if (!Number.isInteger(value.page) || value.page < 1 || value.page > 10000
    || !Number.isInteger(value.pageSize) || value.pageSize < 1 || value.pageSize > 100) throw new BadRequestException("KNOWLEDGE_PAGE_INVALID");
}
function queryInput(value: string) {
  if (!text(value, 2000) || value.length > 500) throw new BadRequestException("KNOWLEDGE_QUERY_INVALID");
  const normalized = value.trim().normalize("NFKC");
  if (!text(normalized, 2000) || normalized.length > 500) throw new BadRequestException("KNOWLEDGE_QUERY_INVALID");
  return normalized;
}
function versionTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) throw new BadRequestException("KNOWLEDGE_VERSION_INVALID");
  return date;
}
function documentWire(row: DocumentRow): KnowledgeDocument {
  return { id: row.id, workspaceId: row.workspaceId, documentCode: row.documentCode, title: row.title, content: row.content,
    status: row.status, sourceFilename: row.sourceFilename, sourceChecksum: row.sourceChecksum,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
function metadata(value: unknown): ApplicationContext {
  if (!record(value) || value.schemaVersion !== 1 || typeof value.projectId !== "string" || typeof value.enterpriseId !== "string"
    || !record(value.claims) || typeof value.claims.sub !== "string" || typeof value.claims.sessionId !== "string"
    || !Number.isSafeInteger(value.claims.tokenVersion) || Number(value.claims.tokenVersion) < 0
    || !(value.promptVersion === null || typeof value.promptVersion === "string")
    || !Array.isArray(value.sources) || value.sources.length > 5) return unavailable();
  const sources: CapturedSource[] = [];
  for (const source of value.sources) {
    if (!record(source) || typeof source.documentId !== "string" || !Number.isSafeInteger(source.revision) || Number(source.revision) < 1
      || typeof source.updatedAt !== "string" || !Number.isFinite(Date.parse(source.updatedAt)) || !Array.isArray(source.locations)
      || source.locations.length > 3) return unavailable();
    const locations: { start: number; end: number }[] = [];
    for (const location of source.locations) {
      if (!record(location) || !Number.isSafeInteger(location.start) || !Number.isSafeInteger(location.end)
        || Number(location.start) < 0 || Number(location.end) <= Number(location.start)) return unavailable();
      locations.push({ start: Number(location.start), end: Number(location.end) });
    }
    sources.push({ documentId: source.documentId, revision: Number(source.revision), updatedAt: source.updatedAt, locations });
  }
  if (new Set(sources.map(source => source.documentId)).size !== sources.length) return unavailable();
  let selectedSource: ApplicationContext["selectedSource"];
  if (value.selectedSource !== undefined) {
    const source = value.selectedSource;
    if (!record(source) || typeof source.documentId !== "string" || !/^[a-z0-9]{20,32}$/.test(source.documentId) ||
      !Number.isSafeInteger(source.revision) || Number(source.revision) < 1 || typeof source.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(source.updatedAt))) return unavailable();
    selectedSource = { documentId: source.documentId, revision: Number(source.revision), updatedAt: source.updatedAt };
  }
  let publishedSource: KnowledgePublishedSource | undefined;
  if (value.publishedSource !== undefined) {
    const p = value.publishedSource;
    if (selectedSource || !record(p) || typeof p.publicationId !== "string" || !/^[a-f0-9-]{36}$/.test(p.publicationId) ||
        typeof p.documentId !== "string" || !/^[a-z0-9]{20,32}$/.test(p.documentId) || !Number.isSafeInteger(p.revision) || Number(p.revision) < 1 ||
        typeof p.sourceDigest !== "string" || !/^[a-f0-9]{64}$/.test(p.sourceDigest) || typeof p.authorMemberId !== "string" || !p.authorMemberId) return unavailable();
    publishedSource = { publicationId: p.publicationId, documentId: p.documentId, revision: Number(p.revision), sourceDigest: p.sourceDigest, authorMemberId: p.authorMemberId };
  }
  const indexedSource = value.indexedSource === undefined ? undefined : indexedReference(value.indexedSource);
  if (indexedSource && (selectedSource || publishedSource)) return unavailable();
  let unifiedSources: KnowledgePublishedSource[] | undefined;
  if (value.unifiedSources !== undefined) {
    if (!Array.isArray(value.unifiedSources) || value.unifiedSources.length > 5 || selectedSource || publishedSource || indexedSource) return unavailable();
    unifiedSources = value.unifiedSources.map(p => { const ref = metadata({ ...value, sources: [], unifiedSources: undefined, publishedSource: p }).publishedSource; if (!ref) return unavailable(); return ref; });
    if (new Set(unifiedSources.map(p => p.documentId)).size !== unifiedSources.length || unifiedSources.some(p => !sources.some(s => s.documentId === p.documentId))) return unavailable();
  }
  return { schemaVersion: 1, projectId: value.projectId, enterpriseId: value.enterpriseId,
    claims: { sub: value.claims.sub, sessionId: value.claims.sessionId, tokenVersion: Number(value.claims.tokenVersion) },
    sources, promptVersion: value.promptVersion, ...(selectedSource ? { selectedSource } : {}), ...(publishedSource ? { publishedSource } : {}),
    ...(indexedSource ? { indexedSource } : {}), ...(unifiedSources ? { unifiedSources } : {}) };
}

/** A subordinate helper of AiKnowledgeService, constructed by that original owner.
 * No PrismaService, transaction opener, queue, model gateway or business dependency.
 * Root's enterprise Gate must wrap every call and recheck in this same transaction.
 */
export class AiKnowledgeApplicationOwner {
  constructor(
    private readonly clientAuth: Pick<ClientAuthService, "assertSessionInTransaction">,
    private readonly workspaceContext: Pick<WorkspaceContextService, "assertWritePermissionInTransaction">,
    private readonly pluginAccess: Pick<PluginRuntimeAccessService, "projectId" | "assertEnabledInTransaction">,
    private readonly parseImport: ParseKnowledgeImport
  ) {}

  private documentScope(context: KnowledgeOwnerContext): Prisma.Sql {
    return Prisma.sql`workspace_id = ${context.workspaceId} AND application_code = ${KNOWLEDGE_APPLICATION_CODE}
      AND application_scope_id = ${context.enterpriseId} AND created_by_member_id = ${context.memberId} AND deleted_at IS NULL`;
  }
  private questionScope(context: KnowledgeOwnerContext): Prisma.Sql {
    return Prisma.sql`workspace_id = ${context.workspaceId} AND application_code = ${KNOWLEDGE_APPLICATION_CODE}
      AND application_scope_id = ${context.enterpriseId} AND member_id = ${context.memberId} AND deleted_at IS NULL`;
  }
  private async authorize(context: KnowledgeOwnerContext, permission: string) {
    if (!context.claims || context.claims.sub !== context.memberId) throw new UnauthorizedException("Invalid client session");
    if (context.visibility !== "own") throw new ForbiddenException("Knowledge visibility unavailable");
    const projectId = await this.pluginAccess.projectId(context.tx);
    if (projectId !== context.projectId) throw new ForbiddenException("Knowledge project unavailable");
    await this.pluginAccess.assertEnabledInTransaction(context.tx, projectId, "aij-ai");
    await this.workspaceContext.assertWritePermissionInTransaction(context.tx, context.memberId, context.workspaceId, permission);
    // Original method rechecks wall clock after waiting for session locks.
    await this.clientAuth.assertSessionInTransaction(context.tx, context.claims);
  }
  private async run<T>(context: KnowledgeOwnerContext, permission: string, operation: () => Promise<T>): Promise<T> {
    await this.authorize(context, permission);
    const result = await operation();
    await this.authorize(context, permission);
    return result;
  }
  private async now(context: KnowledgeOwnerContext): Promise<Date> {
    const [row] = await context.tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    if (!row || !Number.isFinite(row.now.getTime())) throw new Error("Knowledge clock unavailable");
    return row.now;
  }
  private async audit(context: KnowledgeOwnerContext, action: string, id: string, kind: "document" | "question", detail: Prisma.InputJsonObject = {}) {
    await context.tx.auditLog.create({ data: {
      module: "aij-ai", action, userId: context.memberId, workspaceId: context.workspaceId, method: "POST",
      path: "/api/client/plugins/ai-itrade/enterprise-knowledge", status: "success",
      resourceType: `ai_knowledge_${kind}`, resourceId: id,
      requestSummary: { correlationId: context.correlationId || "unavailable" },
      afterData: { applicationCode: KNOWLEDGE_APPLICATION_CODE, applicationScopeId: context.enterpriseId, ...detail }
    } });
  }
  private async document(context: KnowledgeOwnerContext, id: string, active = false, write = false): Promise<DocumentRow> {
    identifier(id);
    const [row] = await context.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${documentColumns}
      FROM public.ai_knowledge_document WHERE id = ${id} AND ${this.documentScope(context)}
      ${active ? Prisma.sql`AND status = 'active'` : Prisma.empty} ${write ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}`);
    if (!row) return unavailable();
    return row;
  }
  private async appendVersion(context: KnowledgeOwnerContext, row: DocumentRow) {
    await context.tx.$executeRaw`INSERT INTO public.ai_knowledge_document_version
      (document_id, revision, title, content, status, source_filename, source_checksum, actor_member_id, created_at)
      VALUES (${row.id}, ${row.revision}, ${row.title}, ${row.content}, ${row.status}, ${row.sourceFilename}, ${row.sourceChecksum}, ${context.memberId}, ${row.updatedAt})`;
  }
  private validateDocument(input: KnowledgeDocumentInput) {
    if (!/^[a-z0-9][a-z0-9._-]{1,79}$/.test(input.documentCode) || !text(input.title, 640) || input.title.length > 160
      || !text(input.content, 64 * 1024)) throw new BadRequestException("KNOWLEDGE_DOCUMENT_INVALID");
  }
  private async createInTransaction(context: KnowledgeOwnerContext, input: KnowledgeDocumentInput,
    source?: { sourceFilename: string; sourceChecksum: string }): Promise<KnowledgeDocument> {
    this.validateDocument(input);
    // Existing ORM owns CUID generation and original constraints. No alternative ID system.
    const created = await context.tx.aiKnowledgeDocument.create({ data: {
      workspaceId: context.workspaceId, createdByMemberId: context.memberId,
      documentCode: input.documentCode, title: input.title.trim(), content: input.content.trim(), ...source
    }, select: { id: true } }).catch((error: unknown) => {
      if (record(error) && error.code === "P2002") throw new ConflictException("Knowledge document code already exists in this workspace");
      throw error;
    });
    await context.tx.$executeRaw`UPDATE public.ai_knowledge_document
      SET application_code = ${KNOWLEDGE_APPLICATION_CODE}, application_scope_id = ${context.enterpriseId}, revision = 1
      WHERE id = ${created.id} AND workspace_id = ${context.workspaceId} AND created_by_member_id = ${context.memberId}`;
    const row = await this.document(context, created.id);
    await this.appendVersion(context, row);
    await this.audit(context, source ? "ai_knowledge_document_imported" : "ai_knowledge_document_created", row.id, "document", { revision: row.revision });
    return documentWire(row);
  }
  async create(context: KnowledgeOwnerContext, input: KnowledgeDocumentInput): Promise<KnowledgeDocument> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, () => this.createInTransaction(context, input));
  }
  /** Import deduplication only: exact active private content, inside the caller's original transaction. */
  async findByChecksum(context: KnowledgeOwnerContext, checksum: string): Promise<{ documentId: string; revision: number } | null> {
    if (!/^[a-f0-9]{64}$/.test(checksum)) throw new BadRequestException("KNOWLEDGE_CHECKSUM_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      const [row] = await context.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${documentColumns}
        FROM public.ai_knowledge_document WHERE ${this.documentScope(context)} AND status = 'active'
        AND /* own-content-sha256 */ encode(sha256(convert_to(content, 'UTF8')), 'hex') = ${checksum}
        ORDER BY id LIMIT 1 FOR SHARE`);
      if (!row) return null;
      await this.audit(context, "ai_knowledge_document_read", row.id, "document", { revision: row.revision });
      return { documentId: row.id, revision: row.revision };
    });
  }
  async importFile(context: KnowledgeOwnerContext, input: { documentCode: string; title: string }, file: ClientUploadFile): Promise<KnowledgeDocument> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      const parsed = this.parseImport(file);
      return this.createInTransaction(context, { ...input, content: parsed.content },
        { sourceFilename: parsed.sourceFilename, sourceChecksum: parsed.sourceChecksum });
    });
  }
  /** Trusted extraction composition only, not a new HTTP parser or file store.
   * The caller must validate the original FileAsset before/after extraction. */
  async importExtractedFile(context: KnowledgeOwnerContext, input: KnowledgeDocumentInput,
    source: { sourceFilename: string; sourceChecksum: string }): Promise<KnowledgeDocument> {
    if (!text(source.sourceFilename, 640) || source.sourceFilename.length > 160 || source.sourceFilename.includes("\0") ||
        !/^[a-f0-9]{64}$/.test(source.sourceChecksum)) throw new BadRequestException("KNOWLEDGE_IMPORT_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, () => this.createInTransaction(context, input, source));
  }
  async list(context: KnowledgeOwnerContext, query: KnowledgeList): Promise<KnowledgePage<KnowledgeDocument>> {
    pageInput(query);
    if (!["active", "inactive", "all"].includes(query.status)) throw new BadRequestException("KNOWLEDGE_STATUS_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      const where = Prisma.sql`${this.documentScope(context)} ${query.status === "all" ? Prisma.empty : Prisma.sql`AND status = ${query.status}`}`;
      const [{ total }] = await context.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_knowledge_document WHERE ${where}`);
      const rows = await context.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${documentColumns} FROM public.ai_knowledge_document
        WHERE ${where} ORDER BY created_at DESC, id ASC OFFSET ${(query.page - 1) * query.pageSize} LIMIT ${query.pageSize}`);
      return { page: query.page, pageSize: query.pageSize, total, items: rows.map(documentWire) };
    });
  }
  async read(context: KnowledgeOwnerContext, id: string): Promise<KnowledgeDocument> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => documentWire(await this.document(context, id)));
  }
  /** Read-only saved-source admission for business selectors; original query permission and private namespace remain authoritative. */
  async selectedSourceMetadata(context: KnowledgeOwnerContext, id: string, revision: number) {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.document(context, id, true);
      if (row.revision !== revision) return changed();
      return { documentId: row.id, revision: row.revision, documentCode: row.documentCode, title: row.title, updatedAt: row.updatedAt.toISOString() };
    });
  }
  assertQueryAccess(context: KnowledgeOwnerContext) {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => undefined);
  }
  listVersionSources(context: KnowledgeOwnerContext, page: { page: number; pageSize: number }) {
    return this.versionSources(context, page, CLIENT_WORKSPACE_PERMISSION.knowledgeManage);
  }
  /** Metadata for the existing query scope; never broadens the private author predicate. */
  listQueryableVersionSources(context: KnowledgeOwnerContext, page: { page: number; pageSize: number }) {
    return this.versionSources(context, page, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery);
  }
  private versionSources(context: KnowledgeOwnerContext, page: { page: number; pageSize: number }, permission: string) {
    pageInput(page);
    return this.run(context, permission, async () => {
      const where = Prisma.sql`${this.documentScope(context)} AND status='active'`;
      const [{ total }] = await context.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_knowledge_document WHERE ${where}`);
      const rows = await context.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${documentColumns} FROM public.ai_knowledge_document
        WHERE ${where} ORDER BY id OFFSET ${(page.page - 1) * page.pageSize} LIMIT ${page.pageSize} FOR SHARE`);
      return { ...page, total, items: rows.map(row => ({ documentId: row.id, documentCode: row.documentCode, title: row.title,
        sourceRevision: row.revision, sourceDigest: digest(row.content), authorMemberId: context.memberId, savedAt: row.updatedAt.toISOString() })) };
    });
  }
  /** Internal original-owner version read. The trusted composition supplies a live release/review authority in this SAME transaction.
   * Real actor claims are retained; private generic routes never call this method and visibility remains own.
   */
  readAuthorizedVersion(context: KnowledgeOwnerContext, reference: { documentId: string; sourceRevision: number; sourceDigest?: string; authorMemberId: string; currentOnly?: boolean },
    permission: "workspace.knowledge.manage" | "workspace.knowledge.query", assertAuthority: () => Promise<void>) {
    identifier(reference.documentId);
    if (!Number.isSafeInteger(reference.sourceRevision) || reference.sourceRevision < 1 || typeof assertAuthority !== "function" ||
      ![CLIENT_WORKSPACE_PERMISSION.knowledgeManage, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery].includes(permission)) throw new BadRequestException("KNOWLEDGE_VERSION_INVALID");
    return this.run(context, permission, async () => {
      await assertAuthority();
      const rows = await context.tx.$queryRaw<{ id: string; documentCode: string; revision: number }[]>`
        SELECT d.id,d.document_code AS "documentCode",d.revision FROM public.ai_knowledge_document d
        JOIN public.member_user u ON u.id=d.created_by_member_id
        JOIN public.client_workspace_membership m ON m.member_id=u.id AND m.workspace_id=d.workspace_id
        WHERE d.id=${reference.documentId} AND d.workspace_id=${context.workspaceId}
          AND d.application_code=${KNOWLEDGE_APPLICATION_CODE} AND d.application_scope_id=${context.enterpriseId}
          AND d.created_by_member_id=${reference.authorMemberId} AND d.status='active' AND d.deleted_at IS NULL
          AND u.status='active' AND u.deleted_at IS NULL AND m.status='active' AND m.deleted_at IS NULL
          AND m.disabled_at IS NULL AND m.removed_at IS NULL FOR SHARE OF d,u,m`;
      if (rows.length !== 1) return unavailable();
      if (reference.currentOnly && rows[0].revision !== reference.sourceRevision) return changed();
      const [row] = await context.tx.$queryRaw<VersionRow[]>(Prisma.sql`SELECT ${versionColumns} FROM public.ai_knowledge_document_version
        WHERE document_id=${reference.documentId} AND revision=${reference.sourceRevision} AND status='active'`);
      if (!row) return unavailable();
      if (reference.sourceDigest !== undefined && reference.sourceDigest !== digest(row.content)) return changed();
      await assertAuthority();
      return { documentId: row.documentId, documentCode: rows[0].documentCode, sourceRevision: row.revision,
        title: row.title, content: row.content, sourceDigest: digest(row.content), authorMemberId: reference.authorMemberId, savedAt: row.createdAt.toISOString() };
    });
  }
  async update(context: KnowledgeOwnerContext, id: string, input: KnowledgeDocumentPatch): Promise<KnowledgeDocument> {
    const expected = versionTime(input.expectedUpdatedAt);
    if (input.title === undefined && input.content === undefined && input.status === undefined) throw new BadRequestException("KNOWLEDGE_UPDATE_EMPTY");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      const current = await this.document(context, id, false, true);
      if (current.updatedAt.getTime() !== expected.getTime()) throw new ConflictException("KNOWLEDGE_VERSION_CONFLICT");
      const next = { ...current, title: input.title ?? current.title, content: input.content ?? current.content, status: input.status ?? current.status };
      this.validateDocument(next);
      if (!["active", "inactive"].includes(next.status)) throw new BadRequestException("KNOWLEDGE_STATUS_INVALID");
      const now = await this.now(context);
      const updatedAt = new Date(Math.max(now.getTime(), current.updatedAt.getTime() + 1));
      const count = await context.tx.$executeRaw(Prisma.sql`UPDATE public.ai_knowledge_document
        SET title = ${next.title.trim()}, content = ${next.content.trim()}, status = ${next.status}, revision = revision + 1, updated_at = ${updatedAt}
        WHERE id = ${id} AND ${this.documentScope(context)} AND updated_at = ${expected} AND revision = ${current.revision}`);
      if (count !== 1) throw new ConflictException("KNOWLEDGE_VERSION_CONFLICT");
      const row = await this.document(context, id);
      await this.appendVersion(context, row);
      await this.audit(context, "ai_knowledge_document_updated", id, "document", { revision: row.revision });
      return documentWire(row);
    });
  }
  async documentVersions(context: KnowledgeOwnerContext, id: string, query: { page: number; pageSize: number }): Promise<KnowledgePage<KnowledgeDocumentVersion>> {
    pageInput(query);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      await this.document(context, id);
      const [{ total }] = await context.tx.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM public.ai_knowledge_document_version WHERE document_id = ${id}`;
      const rows = await context.tx.$queryRaw<VersionRow[]>(Prisma.sql`SELECT ${versionColumns} FROM public.ai_knowledge_document_version
        WHERE document_id = ${id} ORDER BY revision DESC OFFSET ${(query.page - 1) * query.pageSize} LIMIT ${query.pageSize}`);
      return { ...query, total, items: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) };
    });
  }
  async documentVersion(context: KnowledgeOwnerContext, id: string, revision: number): Promise<KnowledgeDocumentVersion> {
    if (!Number.isSafeInteger(revision) || revision < 1) throw new BadRequestException("KNOWLEDGE_VERSION_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeManage, async () => {
      await this.document(context, id);
      const [row] = await context.tx.$queryRaw<VersionRow[]>(Prisma.sql`SELECT ${versionColumns} FROM public.ai_knowledge_document_version WHERE document_id = ${id} AND revision = ${revision}`);
      if (!row) return unavailable();
      return { ...row, createdAt: row.createdAt.toISOString() };
    });
  }
  private async evidence(context: KnowledgeOwnerContext, query: string): Promise<{ evidence: KnowledgeSearch; documents: DocumentRow[]; overflow?: boolean }> {
    const terms = knowledgeTerms(query);
    if (terms.length < AI_KNOWLEDGE_RETRIEVAL_POLICY.minimumMatchedTerms) return { evidence: applicationEvidence(query, []), documents: [] };
    if (terms.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumQueryTerms) throw new BadRequestException("Knowledge query is too broad");
    // Apply all private boundaries BEFORE candidate limit and original lexical ranking.
    // As in original queryDocuments: lexical candidate predicate, 501 sentinel,
    // and refusal rather than a silently truncated answer when >500 match.
    // knowledgeTerms contains letters/numbers only, never SQL LIKE wildcards.
    const matching = Prisma.join(terms.map(term => Prisma.sql`content ILIKE ${"%" + term + "%"}`), " OR ");
    const documents = await context.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${documentColumns} FROM public.ai_knowledge_document
      WHERE ${this.documentScope(context)} AND status = 'active' AND (${matching}) ORDER BY document_code ASC, id ASC
      LIMIT ${AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates + 1} FOR SHARE`);
    if (documents.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates) return { evidence: applicationEvidence(query, []), documents: [], overflow: true };
    return { evidence: applicationEvidence(query, documents), documents };
  }
  async query(context: KnowledgeOwnerContext, input: string): Promise<KnowledgeSearch> {
    const query = queryInput(input);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => (await this.evidence(context, query)).evidence);
  }
  /** Trusted application composition. Publications are resolved under this caller,
   * never under their authors. Only original, current private sources are merged. */
  private async unifiedEvidence(context: KnowledgeOwnerContext, query: string, publications: KnowledgePublishedSource[]) {
    if (publications.length > 100) throw new ConflictException("KNOWLEDGE_SCOPE_TOO_LARGE");
    const own = await this.evidence(context, query), documents = [...own.documents], published: KnowledgePublishedSource[] = [];
    if (own.overflow) throw new ConflictException("KNOWLEDGE_SCOPE_TOO_LARGE");
    for (const ref of [...publications].sort((a, b) => a.documentId.localeCompare(b.documentId))) {
      if (documents.some(d => d.id === ref.documentId)) continue;
      const doc = await this.publishedDocument(context, ref);
      if (applicationEvidence(query, [doc]).citations.length) { documents.push(doc); published.push(ref); }
    }
    if (documents.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates) throw new ConflictException("KNOWLEDGE_SCOPE_TOO_LARGE");
    return { documents, evidence: applicationEvidence(query, documents), published };
  }
  async queryUnified(context: KnowledgeOwnerContext, input: string, publications: KnowledgePublishedSource[]) {
    const query = queryInput(input);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => (await this.unifiedEvidence(context, query, publications)).evidence);
  }
  async submitUnifiedQuestion(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string; publications: KnowledgePublishedSource[] }) {
    return this.submitQuestionWithSource(context, input, undefined, undefined, undefined, input.publications);
  }
  private sourceWire(row: DocumentRow, citation: KnowledgeEvidence, questionId?: string): KnowledgeSource {
    return { documentId: row.id, documentCode: row.documentCode, title: row.title, content: row.content,
      excerpt: citation.excerpt, updatedAt: row.updatedAt.toISOString(), checksum: digest(row.content),
      locations: citation.locations, sourceState: "CURRENT", ...(questionId ? { questionId } : {}) };
  }
  async source(context: KnowledgeOwnerContext, id: string, expectedUpdatedAt: string, input: string): Promise<KnowledgeSource> {
    const expected = versionTime(expectedUpdatedAt), query = queryInput(input);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.document(context, id, true);
      if (row.updatedAt.getTime() !== expected.getTime()) return changed();
      const citation = applicationEvidence(query, [row]).citations[0];
      if (!citation) return unavailable();
      return this.sourceWire(row, citation);
    });
  }

  private async question(context: KnowledgeOwnerContext, id: string): Promise<QuestionRow> {
    identifier(id);
    const [row] = await context.tx.$queryRaw<QuestionRow[]>(Prisma.sql`SELECT ${questionColumns} FROM public.ai_knowledge_question
      WHERE id = ${id} AND ${this.questionScope(context)} FOR UPDATE`);
    if (!row) return unavailable();
    return row;
  }
  private async assertNotExpired(context: KnowledgeOwnerContext, row: QuestionRow) {
    const now = await this.now(context);
    if (row.contentPurgedAt || now.getTime() >= row.createdAt.getTime() + KNOWLEDGE_CITATION_RETENTION_MS) throw new GoneException("KNOWLEDGE_QUESTION_EXPIRED");
  }
  private async publishedDocument(context: KnowledgeOwnerContext, reference: KnowledgePublishedSource): Promise<DocumentRow> {
    // No fallback to private/all visibility and no author impersonation. A generic
    // caller with no trusted publication adapter cannot recover a shared answer.
    if (typeof context.resolvePublishedSource !== "function") return unavailable();
    const source = await context.resolvePublishedSource(reference);
    if (!source || source.documentId !== reference.documentId || source.sourceRevision !== reference.revision ||
        source.sourceDigest !== reference.sourceDigest || source.authorMemberId !== reference.authorMemberId ||
        digest(source.content) !== reference.sourceDigest || !text(source.content, 64 * 1024) || !text(source.title, 640)) return unavailable();
    const savedAt = versionTime(source.savedAt);
    return { id: source.documentId, workspaceId: context.workspaceId, documentCode: source.documentCode,
      title: source.title, content: source.content, revision: source.sourceRevision, status: "active",
      sourceFilename: null, sourceChecksum: reference.sourceDigest, createdAt: savedAt, updatedAt: savedAt };
  }
  private async validatedQuestion(context: KnowledgeOwnerContext, row: QuestionRow, execution = false) {
    await this.assertNotExpired(context, row);
    const meta = metadata(row.applicationContext);
    if (meta.projectId !== context.projectId || meta.enterpriseId !== context.enterpriseId || meta.claims.sub !== context.memberId) return unavailable();
    if (execution) await this.clientAuth.assertSessionInTransaction(context.tx, meta.claims);
    if (meta.indexedSource) {
      const prepared = await this.indexedEvidence(context, row.query, meta.indexedSource);
      const refs = this.capturedSources(prepared.evidence, prepared.documents);
      if (!prepared.evidence.citations.length || !isDeepStrictEqual(row.citations, prepared.evidence.citations) || !isDeepStrictEqual(meta.sources, refs)) return unavailable();
      await this.assertNotExpired(context, row);
      return { meta, ...prepared };
    }
    const documents: DocumentRow[] = [];
    const published = meta.publishedSource ? await this.publishedDocument(context, meta.publishedSource) : undefined;
    const unified = new Map<string, DocumentRow>();
    for (const ref of [...(meta.unifiedSources ?? [])].sort((a, b) => a.documentId.localeCompare(b.documentId))) unified.set(ref.documentId, await this.publishedDocument(context, ref));
    // Stable lock order. Every saved source is checked even for a single citation/list/replay.
    for (const source of [...meta.sources].sort((a, b) => a.documentId.localeCompare(b.documentId))) {
      const row = unified.get(source.documentId) ?? (published ? published.id === source.documentId ? published : unavailable() : await this.document(context, source.documentId, true));
      if (row.revision !== source.revision || row.updatedAt.toISOString() !== source.updatedAt) return changed();
      documents.push(row);
    }
    if (meta.selectedSource) {
      const selected = meta.selectedSource;
      const source = documents.find(row => row.id === selected.documentId) ?? await this.document(context, selected.documentId, true);
      if (source.revision !== selected.revision || source.updatedAt.toISOString() !== selected.updatedAt) return changed();
      if (!documents.some(row => row.id === source.id)) documents.push(source);
    }
    const evidence = applicationEvidence(row.query, documents);
    if ((meta.sources.length === 0 && row.status !== "refused") || !isDeepStrictEqual(row.citations, evidence.citations)) return unavailable();
    const refs = evidence.citations.map(item => ({ documentId: item.documentId, revision: documents.find(doc => doc.id === item.documentId)!.revision,
      updatedAt: item.updatedAt, locations: item.locations.map(({ start, end }) => ({ start, end })) }));
    if (!isDeepStrictEqual(meta.sources, refs)) return unavailable();
    await this.assertNotExpired(context, row);
    return { meta, evidence, documents };
  }
  private questionWire(row: QuestionRow, evidence: KnowledgeSearch, replay = false): KnowledgeQuestion {
    return { id: row.id, status: row.status, answer: row.answer, citations: evidence.citations,
      refusalCode: row.refusalCode === "INSUFFICIENT_EVIDENCE" ? row.refusalCode : null, failureCode: row.failureCode,
      idempotentReplay: replay, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
  }
  async submitQuestion(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string }): Promise<KnowledgeQuestion> {
    return this.submitQuestionWithSource(context, input);
  }
  /** Original owner, explicit saved source only. Business adapters never supply trusted text. */
  async submitSelectedQuestion(context: KnowledgeOwnerContext, input: {
    query: string; idempotencyKey: string; documentId: string; revision: number;
  }): Promise<KnowledgeQuestion> {
    identifier(input.documentId);
    if (!Number.isSafeInteger(input.revision) || input.revision < 1) throw new BadRequestException("KNOWLEDGE_VERSION_INVALID");
    return this.submitQuestionWithSource(context, input, { documentId: input.documentId, revision: input.revision });
  }
  /** A trusted publication reference, never a supplied body. Original persistence,
   * retention, evidence, idempotency and runtime ownership remain unchanged. */
  async submitPublishedQuestion(context: KnowledgeOwnerContext, input: {
    query: string; idempotencyKey: string; source: KnowledgePublishedSource;
  }): Promise<KnowledgeQuestion> {
    const source = metadata({ schemaVersion: 1, projectId: context.projectId, enterpriseId: context.enterpriseId,
      claims: context.claims, sources: [], promptVersion: null, publishedSource: input.source }).publishedSource!;
    return this.submitQuestionWithSource(context, input, undefined, source);
  }
  /** Original persistence with trusted, reauthorized derived ranges; no HTTP body text. */
  submitIndexedQuestion(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string; source: KnowledgeIndexedSource }) {
    return this.submitQuestionWithSource(context, input, undefined, undefined, indexedReference(input.source));
  }
  private capturedSources(evidence: KnowledgeSearch, documents: readonly DocumentRow[]): CapturedSource[] {
    return evidence.citations.map(item => ({ documentId: item.documentId, revision: documents.find(d => d.id === item.documentId)!.revision,
      updatedAt: item.updatedAt, locations: item.locations.map(({ start, end }) => ({ start, end })) }));
  }
  private async indexedEvidence(context: KnowledgeOwnerContext, query: string, raw: KnowledgeIndexedSource) {
    const reference = indexedReference(raw);
    if (!context.resolveIndexedSource) return unavailable();
    const resolved = await context.resolveIndexedSource(reference), s = resolved?.source;
    if (!s || digest(s.content) !== reference.sourceDigest || s.sourceDigest !== reference.sourceDigest || !text(s.content, 64 * 1024) ||
      !text(s.title, 640) || !isDeepStrictEqual(resolved.ranges, reference.chunks.map(({ start, end }) => ({ start, end })))) return unavailable();
    identifier(s.documentId);
    const stamp = versionTime(s.savedAt);
    const document: DocumentRow = { id: s.documentId, documentCode: s.documentCode, title: s.title, content: s.content, revision: s.sourceRevision,
      workspaceId: context.workspaceId, status: "active", createdAt: stamp, updatedAt: stamp, sourceFilename: null, sourceChecksum: s.sourceDigest };
    return { evidence: indexedApplicationEvidence(query, document, resolved.ranges), documents: [document] };
  }
  private async submitQuestionWithSource(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string },
    selected?: { documentId: string; revision: number }, published?: KnowledgePublishedSource, indexed?: KnowledgeIndexedSource, unified?: KnowledgePublishedSource[]): Promise<KnowledgeQuestion> {
    const query = queryInput(input.query);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(input.idempotencyKey)) throw new BadRequestException("KNOWLEDGE_KEY_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const fingerprint = unified ? digest(JSON.stringify(["enterprise-unified/v1", query])) : indexed ? digest(JSON.stringify([query, indexed])) : published ? digest(JSON.stringify([query, published])) : selected ? digest(JSON.stringify([query, selected.documentId, selected.revision])) : digest(query);
      const key = digest(JSON.stringify([context.workspaceId, KNOWLEDGE_APPLICATION_CODE, context.enterpriseId, context.memberId, input.idempotencyKey]));
      // Serialize same-key creation without trying to recover a poisoned PostgreSQL tx after P2002.
      await context.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"knowledge-application:" + key}, 0))`;
      const [previous] = await context.tx.$queryRaw<QuestionRow[]>(Prisma.sql`SELECT ${questionColumns} FROM public.ai_knowledge_question
        WHERE ${this.questionScope(context)} AND idempotency_key_hash = ${key} FOR UPDATE`);
      if (previous) {
        const checked = await this.validatedQuestion(context, previous);
        if (previous.requestFingerprint !== fingerprint) throw new ConflictException("KNOWLEDGE_KEY_CONFLICT");
        return this.questionWire(previous, checked.evidence, true);
      }
      let prepared: { evidence: KnowledgeSearch; documents: DocumentRow[]; published?: KnowledgePublishedSource[] };
      if (unified) prepared = await this.unifiedEvidence(context, query, unified);
      else if (indexed) prepared = await this.indexedEvidence(context, query, indexed);
      else if (published) {
        const source = await this.publishedDocument(context, published);
        prepared = { evidence: applicationEvidence(query, [source]), documents: [source] };
      } else if (selected) {
        const source = await this.document(context, selected.documentId, true);
        if (source.revision !== selected.revision) return changed();
        prepared = { evidence: applicationEvidence(query, [source]), documents: [source] };
      } else prepared = await this.evidence(context, query);
      const { evidence, documents } = prepared;
      const meta: ApplicationContext = { schemaVersion: 1, projectId: context.projectId, enterpriseId: context.enterpriseId,
        claims: { sub: context.claims.sub, sessionId: context.claims.sessionId, tokenVersion: context.claims.tokenVersion }, promptVersion: null,
        sources: evidence.citations.map(item => ({ documentId: item.documentId, revision: documents.find(doc => doc.id === item.documentId)!.revision,
          updatedAt: item.updatedAt, locations: item.locations.map(({ start, end }) => ({ start, end })) })),
        ...(selected ? { selectedSource: { documentId: selected.documentId, revision: selected.revision,
          updatedAt: documents[0].updatedAt.toISOString() } } : {}), ...(published ? { publishedSource: published } : {}), ...(indexed ? { indexedSource: indexed } : {}),
        ...(unified ? { unifiedSources: (prepared.published ?? []).filter(p => evidence.citations.some(v => v.documentId === p.documentId)) } : {}) };
      const created = await context.tx.aiKnowledgeQuestion.create({ data: {
        workspaceId: context.workspaceId, memberId: context.memberId, idempotencyKeyHash: key, requestFingerprint: fingerprint, query,
        status: evidence.result === "EVIDENCE_FOUND" ? "queued" : "refused", refusalCode: evidence.refusalCode,
        citations: evidence.citations.map(item => ({ ...item, locations: item.locations.map(location => ({ ...location })) }))
      }, select: { id: true } });
      await context.tx.$executeRaw`UPDATE public.ai_knowledge_question SET application_code = ${KNOWLEDGE_APPLICATION_CODE},
        application_scope_id = ${context.enterpriseId}, application_context = ${JSON.stringify(meta)}::jsonb
        WHERE id = ${created.id} AND workspace_id = ${context.workspaceId} AND member_id = ${context.memberId}`;
      const row = await this.question(context, created.id);
      await this.audit(context, "ai_knowledge_question_submitted", row.id, "question", { status: row.status });
      // An intent only: no runtime Job exists until root binds the original AiCenter Run.
      return this.questionWire(row, evidence);
    });
  }
  async listQuestions(context: KnowledgeOwnerContext, query: { page: number; pageSize: number }): Promise<KnowledgePage<KnowledgeQuestionSummary>> {
    pageInput(query);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const now = await this.now(context), cutoff = new Date(now.getTime() - KNOWLEDGE_CITATION_RETENTION_MS);
      // Exclude inaccessible/stale sources BEFORE count and pagination. A single
      // invalid old answer must not make every later, still-authorized history
      // entry unusable. Each included answer is revalidated under locks below.
      const where = Prisma.sql`${this.questionScope(context)} AND content_purged_at IS NULL AND created_at > ${cutoff}
        AND application_context->'publishedSource' IS NULL
        AND application_context->'indexedSource' IS NULL
        AND application_context->'unifiedSources' IS NULL
        AND application_context->>'projectId'=${context.projectId}
        AND application_context->>'enterpriseId'=${context.enterpriseId}
        AND application_context->'claims'->>'sub'=${context.memberId}
        AND jsonb_typeof(application_context->'sources')='array'
        AND (status='refused' OR jsonb_array_length(application_context->'sources')>0)
        AND (application_context->'selectedSource' IS NULL OR EXISTS (SELECT 1 FROM public.ai_knowledge_document selected
          WHERE selected.id=application_context->'selectedSource'->>'documentId' AND selected.workspace_id=${context.workspaceId}
            AND selected.application_code=${KNOWLEDGE_APPLICATION_CODE} AND selected.application_scope_id=${context.enterpriseId}
            AND selected.created_by_member_id=${context.memberId} AND selected.deleted_at IS NULL AND selected.status='active'
            AND selected.revision::text=application_context->'selectedSource'->>'revision'
            AND to_char(selected.updated_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=application_context->'selectedSource'->>'updatedAt'))
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(application_context->'sources')='array'
          THEN application_context->'sources' ELSE '[]'::jsonb END) saved_source
          WHERE NOT EXISTS (SELECT 1 FROM public.ai_knowledge_document d
            WHERE d.id=saved_source->>'documentId' AND d.workspace_id=${context.workspaceId}
              AND d.application_code=${KNOWLEDGE_APPLICATION_CODE} AND d.application_scope_id=${context.enterpriseId}
              AND d.created_by_member_id=${context.memberId} AND d.deleted_at IS NULL AND d.status='active'
              AND d.revision::text=saved_source->>'revision'
              AND to_char(d.updated_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=saved_source->>'updatedAt'))`;
      const [{ total }] = await context.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_knowledge_question WHERE ${where}`);
      const rows = await context.tx.$queryRaw<QuestionRow[]>(Prisma.sql`SELECT ${questionColumns} FROM public.ai_knowledge_question
        WHERE ${where} ORDER BY created_at DESC, id ASC OFFSET ${(query.page - 1) * query.pageSize} LIMIT ${query.pageSize} FOR UPDATE`);
      const items: KnowledgeQuestionSummary[] = [];
      for (const row of rows) {
        await this.validatedQuestion(context, row);
        items.push({ id: row.id, query: row.query, status: row.status, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
      }
      return { ...query, total, items };
    });
  }
  async readQuestion(context: KnowledgeOwnerContext, id: string): Promise<KnowledgeQuestion> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, id), checked = await this.validatedQuestion(context, row);
      return this.questionWire(row, checked.evidence);
    });
  }
  async indexedQuestionReference(context: KnowledgeOwnerContext, id: string) {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, id), checked = await this.validatedQuestion(context, row);
      if (!checked.meta.indexedSource) return unavailable();
      return { reference: checked.meta.indexedSource, query: row.query };
    });
  }
  async listIndexedQuestions(context: KnowledgeOwnerContext, query: { page: number; pageSize: number }): Promise<KnowledgePage<KnowledgeQuestionSummary>> {
    pageInput(query);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const cutoff = new Date((await this.now(context)).getTime() - KNOWLEDGE_CITATION_RETENTION_MS);
      const rows = await context.tx.$queryRaw<QuestionRow[]>(Prisma.sql`SELECT ${questionColumns} FROM public.ai_knowledge_question
        WHERE ${this.questionScope(context)} AND application_context->'indexedSource' IS NOT NULL
          AND content_purged_at IS NULL AND created_at>${cutoff} ORDER BY created_at DESC,id ASC LIMIT 201 FOR UPDATE`);
      if (rows.length > 200) throw new ConflictException("KNOWLEDGE_INDEX_HISTORY_LIMIT");
      const visible: KnowledgeQuestionSummary[] = [];
      for (const row of rows) {
        try { await this.validatedQuestion(context, row); }
        catch (error) { if (error instanceof ForbiddenException || error instanceof NotFoundException || error instanceof ConflictException || error instanceof GoneException) continue; throw error; }
        visible.push({ id: row.id, query: row.query, status: row.status, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
      }
      return { ...query, total: visible.length, items: visible.slice((query.page - 1) * query.pageSize, query.page * query.pageSize) };
    });
  }
  async listUnifiedQuestions(context: KnowledgeOwnerContext, query: { page: number; pageSize: number }): Promise<KnowledgePage<KnowledgeQuestionSummary>> {
    pageInput(query);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const cutoff = new Date((await this.now(context)).getTime() - KNOWLEDGE_CITATION_RETENTION_MS);
      const rows = await context.tx.$queryRaw<QuestionRow[]>(Prisma.sql`SELECT ${questionColumns} FROM public.ai_knowledge_question
        WHERE ${this.questionScope(context)} AND application_context->'unifiedSources' IS NOT NULL
          AND content_purged_at IS NULL AND created_at>${cutoff} ORDER BY created_at DESC,id ASC LIMIT 201 FOR UPDATE`);
      if (rows.length > 200) throw new ConflictException("KNOWLEDGE_HISTORY_LIMIT");
      const visible: KnowledgeQuestionSummary[] = [];
      for (const row of rows) {
        try { await this.validatedQuestion(context, row); }
        catch (error) { if (error instanceof ForbiddenException || error instanceof NotFoundException || error instanceof ConflictException || error instanceof GoneException) continue; throw error; }
        visible.push({ id: row.id, query: row.query, status: row.status, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
      }
      return { ...query, total: visible.length, items: visible.slice((query.page - 1) * query.pageSize, query.page * query.pageSize) };
    });
  }
  async citation(context: KnowledgeOwnerContext, questionId: string, documentId: string): Promise<KnowledgeSource> {
    identifier(documentId);
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, questionId), checked = await this.validatedQuestion(context, row);
      if (row.status !== "answered") return unavailable();
      const citation = checked.evidence.citations.find(item => item.documentId === documentId);
      const document = checked.documents.find(item => item.id === documentId);
      if (!citation || !document) return unavailable();
      return this.sourceWire(document, citation, row.id);
    });
  }
  async prepareQuestion(context: KnowledgeOwnerContext, id: string): Promise<PreparedKnowledgeQuestion> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, id), checked = await this.validatedQuestion(context, row, true);
      return { questionId: row.id, query: row.query, evidence: checked.evidence,
        sources: checked.meta.sources.map(({ documentId, revision, updatedAt }) => ({ documentId, revision, updatedAt })),
        aiRunId: row.aiRunId, runtimeJobId: row.runtimeJobId, promptVersion: checked.meta.promptVersion };
    });
  }
  async bindRun(context: KnowledgeOwnerContext, id: string, input: BindKnowledgeRun): Promise<KnowledgeQuestion> {
    if (!text(input.runId, 128) || !text(input.jobId, 128) || !text(input.promptVersion, 128)) throw new BadRequestException("KNOWLEDGE_RUN_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, id), checked = await this.validatedQuestion(context, row, true);
      if (row.aiRunId) {
        if (row.aiRunId !== input.runId || row.runtimeJobId !== input.jobId || checked.meta.promptVersion !== input.promptVersion) throw new ConflictException("KNOWLEDGE_RUN_CONFLICT");
        return this.questionWire(row, checked.evidence, true);
      }
      if (row.status !== "queued" || row.runtimeJobId) throw new ConflictException("KNOWLEDGE_STATE_CONFLICT");
      const meta = { ...checked.meta, promptVersion: input.promptVersion };
      const updatedAt = new Date(Math.max((await this.now(context)).getTime(), row.updatedAt.getTime() + 1));
      const count = await context.tx.$executeRaw(Prisma.sql`UPDATE public.ai_knowledge_question SET ai_run_id = ${input.runId}, runtime_job_id = ${input.jobId},
        application_context = ${JSON.stringify(meta)}::jsonb, status = 'running', updated_at = ${updatedAt}
        WHERE id = ${id} AND ${this.questionScope(context)} AND ai_run_id IS NULL AND runtime_job_id IS NULL AND status = 'queued'`);
      if (count !== 1) throw new ConflictException("KNOWLEDGE_RUN_CONFLICT");
      await this.audit(context, "ai_knowledge_question_run_bound", id, "question", { runId: input.runId });
      return this.questionWire(await this.question(context, id), checked.evidence);
    });
  }
  async settleQuestion(context: KnowledgeOwnerContext, id: string, input: SettleKnowledgeQuestion): Promise<KnowledgeQuestion> {
    if (!text(input.runId, 128) || !text(input.traceId, 128) || !["answered", "failed"].includes(input.status)
      || (input.status === "answered" && !text(input.answer, 8000))
      || (input.status === "failed" && (!text(input.failureCode, 128) || !/^[A-Z0-9_]+$/.test(input.failureCode)))) throw new BadRequestException("KNOWLEDGE_RESULT_INVALID");
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const row = await this.question(context, id), checked = await this.validatedQuestion(context, row, true);
      if (row.aiRunId !== input.runId) throw new ConflictException("KNOWLEDGE_RUN_CONFLICT");
      if (row.status === "answered" || row.status === "failed") {
        const answer = input.status === "answered" ? input.answer!.trim() : null;
        const failure = input.status === "failed" ? input.failureCode : null;
        if (row.status !== input.status || row.traceId !== input.traceId || row.answer !== answer || row.failureCode !== failure) throw new ConflictException("KNOWLEDGE_RESULT_CONFLICT");
        return this.questionWire(row, checked.evidence, true);
      }
      if (row.status !== "running" || !row.runtimeJobId) throw new ConflictException("KNOWLEDGE_STATE_CONFLICT");
      const updatedAt = new Date(Math.max((await this.now(context)).getTime(), row.updatedAt.getTime() + 1));
      const count = await context.tx.$executeRaw(Prisma.sql`UPDATE public.ai_knowledge_question
        SET status = ${input.status}::public."AiKnowledgeQuestionStatus", trace_id = ${input.traceId},
          answer = ${input.status === "answered" ? input.answer!.trim() : null}, failure_code = ${input.status === "failed" ? input.failureCode : null},
          refusal_code = NULL, updated_at = ${updatedAt}
        WHERE id = ${id} AND ${this.questionScope(context)} AND ai_run_id = ${input.runId} AND status = 'running'`);
      if (count !== 1) throw new ConflictException("KNOWLEDGE_STATE_CONFLICT");
      await this.audit(context, "ai_knowledge_question_settled", id, "question", { runId: input.runId, status: input.status, traceId: input.traceId });
      return this.questionWire(await this.question(context, id), checked.evidence);
    });
  }
  /** Optional scoped entry for root cleanup. Existing global original-owner purge
   * also remains valid: metadata contains no query/answer/excerpt/raw text to scrub.
   * Do not call and then throw 410 in the same tx: that would roll back the purge.
   */
  async purgeExpiredQuestions(context: KnowledgeOwnerContext): Promise<number> {
    return this.run(context, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery, async () => {
      const now = await this.now(context), cutoff = new Date(now.getTime() - KNOWLEDGE_CITATION_RETENTION_MS);
      return context.tx.$executeRaw(Prisma.sql`UPDATE public.ai_knowledge_question SET query = '', answer = NULL, citations = NULL,
        content_purged_at = ${now}, updated_at = ${now} WHERE ${this.questionScope(context)} AND content_purged_at IS NULL AND created_at <= ${cutoff}`);
    });
  }
}
