import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { AiKnowledgeApplicationOwner } from "./owner";
import { applicationEvidence, knowledgeLocations } from "./evidence";
import { knowledgeTerms, retrieveKnowledgeEvidence } from "../ai-knowledge-retrieval";
import { parseKnowledgeCsv } from "../knowledge-csv-parser";
import { KNOWLEDGE_CITATION_RETENTION_MS } from "../knowledge-citation";
import type { KnowledgeDocument, KnowledgeOwnerContext } from "./types";

const member = "cmember000000000000000001", workspace = "cworkspace000000000000001", enterprise = "enterprise-one";
const id = (number: number) => "c" + String(number).padStart(24, "0");
type StoredDocument = {
  id: string; workspaceId: string; documentCode: string; title: string; content: string; status: string;
  sourceFilename: string | null; sourceChecksum: string | null; createdAt: Date; updatedAt: Date;
  createdByMemberId: string; applicationCode: string | null; applicationScopeId: string | null; revision: number; deletedAt: Date | null;
};
type StoredQuestion = {
  id: string; workspaceId: string; memberId: string; query: string; status: string; answer: string | null; citations: unknown;
  refusalCode: string | null; failureCode: string | null; requestFingerprint: string; idempotencyKeyHash: string;
  aiRunId: string | null; runtimeJobId: string | null; traceId: string | null; applicationContext: unknown;
  applicationCode: string | null; applicationScopeId: string | null; createdAt: Date; updatedAt: Date; contentPurgedAt: Date | null; deletedAt: Date | null;
};
type StoredVersion = {
  documentId: string; revision: number; title: string; content: string; status: string;
  sourceFilename: string | null; sourceChecksum: string | null; actorMemberId: string; createdAt: Date;
};

/** Narrow in-memory substitute for this helper's transaction, NOT a DB/SQL proof.
 * It evaluates parameterized scope predicates and fails closed on unknown SQL.
 * Original service ports assert the exact same tx, actor and permission.
 */
function harness() {
  let documents: StoredDocument[] = [], questions: StoredQuestion[] = [], versions: StoredVersion[] = [], audits: unknown[] = [];
  const statements: Prisma.Sql[] = [];
  const permissions: string[] = [];
  let serial = 0;
  let now = new Date("2026-11-29T12:00:00.000Z");
  let sessionValid = true, permissionValid = true, enabled = true, auditValid = true;
  let originalSessionValid = true, casValid = true, authorizationCalls = 0, revokeAfter = Infinity;
  const sql = (input: Prisma.Sql | TemplateStringsArray, values: unknown[]) => Array.isArray(input)
    ? Prisma.sql(input as TemplateStringsArray, ...values) : input as Prisma.Sql;
  const param = (statement: Prisma.Sql, column: string, operation = "=") => {
    const match = statement.text.match(new RegExp("\\b" + column + "\\s*" + operation + "\\s*\\$(\\d+)", "i"));
    return match ? statement.values[Number(match[1]) - 1] : undefined;
  };
  const whereParam = (statement: Prisma.Sql, column: string, operation = "=") => {
    // Keep outer-table predicate simulation separate from correlated source SQL.
    const where = statement.text.slice(statement.text.indexOf("WHERE")).split("AND NOT EXISTS")[0]
      .split("AND (application_context->'selectedSource'")[0];
    const match = where.match(new RegExp("\\b" + column + "\\s*" + operation + "\\s*\\$(\\d+)", "i"));
    return match ? statement.values[Number(match[1]) - 1] : undefined;
  };
  const scope = (statement: Prisma.Sql, row: StoredDocument | StoredQuestion) => {
    for (const [column, value] of [["workspace_id", row.workspaceId], ["application_code", row.applicationCode],
      ["application_scope_id", row.applicationScopeId], ["created_by_member_id", "createdByMemberId" in row ? row.createdByMemberId : undefined],
      ["member_id", "memberId" in row ? row.memberId : undefined], ["id", row.id]] as const) {
      const expected = whereParam(statement, column);
      if (expected !== undefined && value !== expected) return false;
    }
    if (statement.text.includes("deleted_at IS NULL") && row.deletedAt !== null) return false;
    if (statement.text.includes("status = 'active'") && row.status !== "active") return false;
    if ("content" in row && statement.text.includes("/* own-content-sha256 */")
      && createHash("sha256").update(row.content, "utf8").digest("hex") !== statement.values.at(-1)) return false;
    if ("content" in row && statement.text.includes("content ILIKE")) {
      const terms = [...statement.text.matchAll(/content ILIKE \$(\d+)/g)].map(match => String(statement.values[Number(match[1]) - 1]).slice(1, -1).toLowerCase());
      if (!terms.some(term => row.content.toLowerCase().includes(term))) return false;
    }
    const status = whereParam(statement, "status");
    if (status !== undefined && !statement.text.startsWith("UPDATE") && row.status !== status) return false;
    const hash = param(statement, "idempotency_key_hash");
    if (hash !== undefined && !("idempotencyKeyHash" in row && row.idempotencyKeyHash === hash)) return false;
    if ("contentPurgedAt" in row) {
      if (statement.text.includes("content_purged_at IS NULL") && row.contentPurgedAt) return false;
      const cutoff = param(statement, "created_at", ">") as Date | undefined;
      if (cutoff && row.createdAt <= cutoff) return false;
      const expired = param(statement, "created_at", "<=") as Date | undefined;
      if (expired && row.createdAt > expired) return false;
    }
    return true;
  };
  const page = <T>(statement: Prisma.Sql, rows: T[]) => {
    const offset = statement.text.match(/OFFSET \$(\d+)/), limit = statement.text.match(/LIMIT \$(\d+)/);
    const start = offset ? Number(statement.values[Number(offset[1]) - 1]) : 0;
    return rows.slice(start, limit ? start + Number(statement.values[Number(limit[1]) - 1]) : undefined);
  };
  const raw = {
    async $queryRaw<T>(input: Prisma.Sql | TemplateStringsArray, ...values: unknown[]): Promise<T> {
      const statement = sql(input, values); statements.push(statement);
      let result: unknown;
      if (statement.text.includes("clock_timestamp()")) result = [{ now: new Date(now) }];
      else if (statement.text.includes("FROM public.ai_knowledge_document_version")) {
        const rows = versions.filter(row => row.documentId === param(statement, "document_id")
          && (param(statement, "revision") === undefined || row.revision === param(statement, "revision"))).sort((a, b) => b.revision - a.revision);
        result = statement.text.includes("count(*)") ? [{ total: rows.length }] : page(statement, rows);
      } else if (statement.text.includes("FROM public.ai_knowledge_document") && !statement.text.includes("FROM public.ai_knowledge_question")) {
        const rows = documents.filter(row => scope(statement, row)).sort((a, b) => statement.text.includes("ORDER BY document_code")
          ? a.documentCode.localeCompare(b.documentCode) || a.id.localeCompare(b.id)
          : b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
        result = statement.text.includes("count(*)") ? [{ total: rows.length }] : page(statement, rows);
      } else if (statement.text.includes("FROM public.ai_knowledge_question")) {
        const rows = questions.filter(row => scope(statement, row)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
        result = statement.text.includes("count(*)") ? [{ total: rows.length }] : page(statement, rows);
      } else throw new Error("Unhandled query: " + statement.text);
      return structuredClone(result) as T;
    },
    async $executeRaw(input: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) {
      const statement = sql(input, values); statements.push(statement);
      if (statement.text.includes("pg_advisory_xact_lock")) return 1;
      if (statement.text.includes("INSERT INTO public.ai_knowledge_document_version")) {
        const [documentId, revision, title, content, status, sourceFilename, sourceChecksum, actorMemberId, createdAt] = statement.values;
        assert.ok(!versions.some(row => row.documentId === documentId && row.revision === revision));
        versions.push({ documentId, revision, title, content, status, sourceFilename, sourceChecksum, actorMemberId, createdAt } as StoredVersion);
        return 1;
      }
      if (statement.text.includes("UPDATE public.ai_knowledge_document")) {
        const row = documents.find(row => scope(statement, row));
        if (!row) return 0;
        if (statement.text.includes("revision = revision + 1")) {
          if (!casValid || row.updatedAt.getTime() !== (whereParam(statement, "updated_at") as Date).getTime() || row.revision !== whereParam(statement, "revision")) return 0;
          row.title = param(statement, "title") as string; row.content = param(statement, "content") as string;
          row.status = param(statement, "status") as string; row.updatedAt = param(statement, "updated_at") as Date; row.revision++;
        } else {
          row.applicationCode = param(statement, "application_code") as string;
          row.applicationScopeId = param(statement, "application_scope_id") as string; row.revision = 1;
        }
        return 1;
      }
      if (statement.text.includes("UPDATE public.ai_knowledge_question")) {
        const rows = questions.filter(row => scope(statement, row));
        for (const row of rows) {
          if (statement.text.includes("content_purged_at =")) {
            row.query = ""; row.answer = null; row.citations = null; row.contentPurgedAt = param(statement, "content_purged_at") as Date;
          } else if (statement.text.includes("SET ai_run_id =")) {
            if (row.aiRunId || row.runtimeJobId || row.status !== "queued") return 0;
            row.aiRunId = param(statement, "ai_run_id") as string; row.runtimeJobId = param(statement, "runtime_job_id") as string; row.status = "running";
            row.applicationContext = JSON.parse(param(statement, "application_context") as string);
          } else if (statement.text.includes("SET status =")) {
            if (row.status !== "running" || row.aiRunId !== whereParam(statement, "ai_run_id")) return 0;
            row.status = param(statement, "status") as string; row.traceId = param(statement, "trace_id") as string;
            row.answer = param(statement, "answer") as string | null; row.failureCode = param(statement, "failure_code") as string | null;
            row.refusalCode = null;
          } else {
            row.applicationCode = param(statement, "application_code") as string;
            row.applicationScopeId = param(statement, "application_scope_id") as string;
            row.applicationContext = JSON.parse(param(statement, "application_context") as string);
          }
          const updatedAt = param(statement, "updated_at") as Date | undefined;
          if (updatedAt) row.updatedAt = updatedAt;
        }
        return rows.length;
      }
      throw new Error("Unhandled execute: " + statement.text);
    },
    aiKnowledgeDocument: {
      async create(args: Prisma.AiKnowledgeDocumentCreateArgs) {
        const data = args.data;
        const row: StoredDocument = { id: id(++serial), workspaceId: String(data.workspaceId), createdByMemberId: String(data.createdByMemberId),
          documentCode: data.documentCode, title: data.title, content: data.content, status: "active",
          sourceFilename: data.sourceFilename ?? null, sourceChecksum: data.sourceChecksum ?? null,
          applicationCode: null, applicationScopeId: null, revision: 1, createdAt: new Date(now), updatedAt: new Date(now), deletedAt: null };
        if (documents.some(other => other.workspaceId === row.workspaceId && other.documentCode === row.documentCode)) throw Object.assign(new Error("P2002"), { code: "P2002" });
        documents.push(row); return structuredClone(row);
      }
    },
    aiKnowledgeQuestion: {
      async create(args: Prisma.AiKnowledgeQuestionCreateArgs) {
        const data = args.data;
        const row: StoredQuestion = { id: id(++serial), workspaceId: String(data.workspaceId), memberId: String(data.memberId),
          query: data.query, status: data.status ?? "queued", answer: null, citations: structuredClone(data.citations),
          refusalCode: data.refusalCode ?? null, failureCode: null, requestFingerprint: data.requestFingerprint, idempotencyKeyHash: data.idempotencyKeyHash,
          aiRunId: null, runtimeJobId: null, traceId: null, applicationContext: null, applicationCode: null, applicationScopeId: null,
          createdAt: new Date(now), updatedAt: new Date(now), contentPurgedAt: null, deletedAt: null };
        if (questions.some(other => other.workspaceId === row.workspaceId && other.idempotencyKeyHash === row.idempotencyKeyHash)) throw new Error("P2002");
        questions.push(row); return structuredClone(row);
      }
    },
    auditLog: { async create(args: unknown) { if (!auditValid) throw new Error("AUDIT_UNAVAILABLE"); audits.push(args); return args; } }
  };
  const tx = raw as unknown as Prisma.TransactionClient;
  const context: KnowledgeOwnerContext = { tx, projectId: "project-one", enterpriseId: enterprise, workspaceId: workspace, memberId: member,
    claims: { sub: member, sessionId: "session-one", tokenVersion: 1 }, visibility: "own" };
  const owner = new AiKnowledgeApplicationOwner({ async assertSessionInTransaction(same, claims) {
    assert.equal(same, tx); authorizationCalls++;
    if (!sessionValid || authorizationCalls > revokeAfter || (claims.sessionId === "session-one" && !originalSessionValid)) throw new UnauthorizedException();
  } }, { async assertWritePermissionInTransaction(same, actor, space, permission) {
    assert.equal(same, tx); assert.ok(actor); assert.ok(space); permissions.push(permission);
    if (!permissionValid) throw new ForbiddenException();
  } }, { async projectId(same) { assert.equal(same, tx); return "project-one"; },
    async assertEnabledInTransaction(same, projectId, plugin) { assert.equal(same, tx); assert.equal(projectId, "project-one"); assert.equal(plugin, "aij-ai"); if (!enabled) throw new NotFoundException(); }
  }, file => ({ content: parseKnowledgeCsv(file.buffer.toString("utf8")), sourceFilename: "sample.csv", sourceChecksum: "a".repeat(64) }));
  return {
    owner, context, statements, permissions,
    get documents() { return documents; }, get questions() { return questions; }, get versions() { return versions; }, get audits() { return audits; },
    set now(value: Date) { now = value; }, get now() { return now; },
    set sessionValid(value: boolean) { sessionValid = value; }, set permissionValid(value: boolean) { permissionValid = value; },
    set enabled(value: boolean) { enabled = value; }, set auditValid(value: boolean) { auditValid = value; },
    set originalSessionValid(value: boolean) { originalSessionValid = value; }, set casValid(value: boolean) { casValid = value; },
    set revokeAfter(value: number) { revokeAfter = value; },
    async call<T>(operation: () => Promise<T>): Promise<T> {
      const before = structuredClone({ documents, questions, versions, audits });
      try { return await operation(); }
      catch (error) { ({ documents, questions, versions, audits } = before); throw error; }
    }
  };
}
type Harness = ReturnType<typeof harness>;
async function create(h: Harness, code = "doc-1", content = "Solar battery warranty lasts ten years. Solar battery repairs take five days.") {
  return h.call(() => h.owner.create(h.context, { documentCode: code, title: "Private source", content }));
}
async function submitted(h: Harness, key = "key-1") {
  return h.call(() => h.owner.submitQuestion(h.context, { query: "solar battery warranty", idempotencyKey: key }));
}
const fails = (status: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === status;

test("query-only source metadata retains original private author/enterprise/workspace scope and omits bodies", async () => {
  const h = harness(), document = await create(h);
  h.documents.push({ ...h.documents[0], id: id(900), createdByMemberId: "another-author" });
  h.permissions.length = 0;
  const result = await h.owner.listQueryableVersionSources(h.context, { page: 1, pageSize: 20 });
  assert.equal(result.total, 1); assert.equal(result.items[0].documentId, document.id);
  assert.equal(Object.hasOwn(result.items[0], "content"), false);
  assert.ok(h.permissions.length >= 2 && h.permissions.every(p => p === "workspace.knowledge.query"));
  assert.equal((await h.owner.listQueryableVersionSources({ ...h.context, enterpriseId: "other" }, { page: 1, pageSize: 20 })).total, 0);
  assert.equal((await h.owner.listQueryableVersionSources({ ...h.context, workspaceId: "other" }, { page: 1, pageSize: 20 })).total, 0);
  h.permissionValid = false;
  await assert.rejects(h.owner.listQueryableVersionSources(h.context, { page: 1, pageSize: 20 }), fails(403));
});

test("private checksum lookup reuses original active author/enterprise/workspace scope and actual revision", async () => {
  const h = harness(), first = await create(h), checksum = createHash("sha256").update(first.content).digest("hex");
  assert.deepEqual(await h.owner.findByChecksum(h.context, checksum), { documentId: first.id, revision: 1 });
  assert.equal(await h.owner.findByChecksum(h.context, "0".repeat(64)), null);
  assert.equal(await h.owner.findByChecksum({ ...h.context, enterpriseId: "other-enterprise" }, checksum), null);
  assert.equal(await h.owner.findByChecksum({ ...h.context, workspaceId: "other-workspace" }, checksum), null);
  h.documents.push({ ...h.documents[0], id: id(999), createdByMemberId: "other-member" });
  h.documents[0].status = "inactive";
  assert.equal(await h.owner.findByChecksum(h.context, checksum), null, "another author's identical body never leaks through deduplication");
  h.documents[0].status = "active"; h.documents[0].deletedAt = h.now;
  assert.equal(await h.owner.findByChecksum(h.context, checksum), null);
});

test("private checksum lookup enforces original permissions, live session, lifecycle and audit failures", async () => {
  for (const mode of ["permission", "session", "plugin", "audit"] as const) {
    const h = harness(), doc = await create(h), checksum = createHash("sha256").update(doc.content).digest("hex");
    if (mode === "permission") h.permissionValid = false;
    if (mode === "session") h.sessionValid = false;
    if (mode === "plugin") h.enabled = false;
    if (mode === "audit") h.auditValid = false;
    await assert.rejects(h.call(() => h.owner.findByChecksum(h.context, checksum)), mode === "audit" ? /AUDIT_UNAVAILABLE/ : fails(mode === "permission" ? 403 : mode === "session" ? 401 : 404));
  }
});

test("private checksum lookup rejects malformed hash before SQL and checks authorization again before returning", async () => {
  const h = harness(), doc = await create(h), checksum = createHash("sha256").update(doc.content).digest("hex");
  const count = h.statements.length;
  await assert.rejects(h.owner.findByChecksum(h.context, "not-a-hash"), fails(400));
  assert.equal(h.statements.length, count);
  const audits = h.audits.length; h.revokeAfter = 3;
  await assert.rejects(h.call(() => h.owner.findByChecksum(h.context, checksum)), fails(401));
  assert.equal(h.audits.length, audits);
});

test("indexed original questions persist only range bindings, model evidence excludes outside matches, generic reads fail closed and withdrawal rejects", async () => {
  const h = harness();
  const content = "Solar battery warranty ninety years outside retrieved chunk.\n😀 Approved solar battery warranty ten years.";
  const start = content.indexOf("😀"), end = content.length;
  const reference = { mode: "chunk-lexical/v1" as const, indexId: "17c67d17-d877-418e-aec4-561313645403", indexVersion: 1,
    sourceDigest: createHash("sha256").update(content).digest("hex"), chunks: [{ id: "27c67d17-d877-418e-aec4-561313645403", start, end }] };
  let available = true, resolverCalls = 0;
  const context: KnowledgeOwnerContext = { ...h.context, resolveIndexedSource: async ref => {
    resolverCalls++; assert.deepEqual(ref, reference);
    if (!available) throw new NotFoundException("Source withdrawn");
    return { source: { documentId: id(55), documentCode: "indexed-source", sourceRevision: 3, sourceDigest: reference.sourceDigest,
      authorMemberId: "separate-author", title: "Accurate indexed version", content, savedAt: "2026-11-29T11:00:00.000Z" }, ranges: [{ start, end }] };
  } };
  const input = { query: "solar battery warranty", idempotencyKey: "index-original-1", source: reference };
  const question = await h.call(() => h.owner.submitIndexedQuestion(context, input));
  assert.equal(question.status, "queued"); assert.equal(h.questions.length, 1); assert.equal(h.documents.length, 0);
  assert.ok(question.citations.every(c => !c.excerpt.includes("ninety") && c.locations.every(p => p.start >= start && content.slice(p.start, p.end) === p.text)));
  const prepared = await h.owner.prepareQuestion(context, question.id);
  assert.equal(JSON.stringify(prepared.evidence).includes("ninety"), false);
  assert.equal((await h.owner.submitIndexedQuestion(context, input)).idempotentReplay, true);
  await assert.rejects(h.owner.readQuestion(h.context, question.id), fails(404), "generic calls without trusted current-source resolver cannot bypass");
  await assert.rejects(h.owner.submitIndexedQuestion(context, { ...input, source: { ...reference, indexVersion: 2 } }));
  await h.owner.bindRun(context, question.id, { runId: "indexed-run", jobId: "indexed-job", promptVersion: "original-v1" });
  await h.owner.settleQuestion(context, question.id, { runId: "indexed-run", traceId: "indexed-trace", status: "answered", answer: "Ten years from retrieved chunk." });
  assert.equal((await h.owner.readQuestion(context, question.id)).answer, "Ten years from retrieved chunk.");
  assert.ok(resolverCalls >= 6);
  available = false;
  await assert.rejects(h.owner.readQuestion(context, question.id), fails(404));
  await assert.rejects(h.owner.citation(context, question.id, id(55)), fails(404));
  assert.equal(h.questions[0].aiRunId, "indexed-run");
});

test("published questions retain exact immutable evidence across private drafts and deny withdrawn or untrusted reads", async () => {
  const h = harness();
  const content = "Solar battery warranty lasts ten years. Solar battery repairs take five days.";
  const ref = { publicationId: "17c67d17-d877-418e-aec4-561313645403", documentId: id(50), revision: 3,
    sourceDigest: createHash("sha256").update(content).digest("hex"), authorMemberId: "another-author" };
  let published = true, calls = 0;
  const context: KnowledgeOwnerContext = { ...h.context, resolvePublishedSource: async reference => {
    calls++; assert.deepEqual(reference, ref); if (!published) throw new NotFoundException("Release withdrawn");
    return { documentId: ref.documentId, documentCode: "approved-source", sourceRevision: ref.revision, sourceDigest: ref.sourceDigest,
      authorMemberId: ref.authorMemberId, title: "Approved solar warranty", content, savedAt: "2026-11-29T11:00:00.000Z" };
  } };
  const input = { query: "solar battery warranty", idempotencyKey: "published-1", source: ref };
  const q = await h.call(() => h.owner.submitPublishedQuestion(context, input));
  assert.equal(q.status, "queued"); assert.equal(q.citations[0].documentId, ref.documentId);
  assert.equal(h.documents.length, 0, "does not copy shared body into a private document");
  assert.equal(h.questions.length, 1); assert.equal((await h.owner.submitPublishedQuestion(context, input)).idempotentReplay, true);
  assert.equal((await h.owner.prepareQuestion(context, q.id)).sources[0].revision, 3);
  await assert.rejects(h.owner.readQuestion(h.context, q.id), fails(404));
  await h.owner.bindRun(context, q.id, { runId: "original-run", jobId: "original-job", promptVersion: "original-v1" });
  await h.owner.settleQuestion(context, q.id, { runId: "original-run", traceId: "original-trace", status: "answered", answer: "Ten years." });
  assert.equal((await h.owner.citation(context, q.id, ref.documentId)).content, content);
  assert.equal((await h.owner.readQuestion(context, q.id)).answer, "Ten years.");
  assert.ok(calls >= 7, "all original read/bind/settle/citation calls revalidate release");
  published = false;
  await assert.rejects(h.owner.readQuestion(context, q.id), fails(404));
  await assert.rejects(h.owner.citation(context, q.id, ref.documentId), fails(404));
  await assert.rejects(h.owner.submitPublishedQuestion(context, input), fails(404));
  assert.equal(h.questions[0].aiRunId, "original-run", "withdrawal never erases consumed original runtime");
});

test("unified question merges own and released sources under the caller and revokes historical access", async () => {
  const h = harness();
  const own = await h.call(() => h.owner.create(h.context, { documentCode: 'own-solar', title: 'Own solar product', content: 'Solar battery product warranty lasts ten years.' }));
  const content = 'Solar battery overseas market channels require local support.';
  const ref = { publicationId: '17c67d17-d877-418e-aec4-561313645403', documentId: id(80), revision: 2, sourceDigest: createHash('sha256').update(content).digest('hex'), authorMemberId: 'other-author' };
  let live = true;
  const c = { ...h.context, resolvePublishedSource: async () => { if (!live) throw new NotFoundException(); return { documentId: ref.documentId, documentCode: 'shared-solar', sourceRevision: 2, sourceDigest: ref.sourceDigest, authorMemberId: ref.authorMemberId, title: 'Shared solar market', content, savedAt: '2026-11-29T11:00:00.000Z' }; } };
  const input = { query: 'solar battery', idempotencyKey: 'unified-solar-1', publications: [ref] };
  const q = await h.call(() => h.owner.submitUnifiedQuestion(c, input));
  assert.deepEqual(new Set(q.citations.map(v => v.documentId)), new Set([own.id, ref.documentId]));
  assert.equal(h.documents.length, 1, 'shared body never copied');
  assert.equal((await h.owner.submitUnifiedQuestion(c, { ...input, publications: [] })).idempotentReplay, true, 'replay retains captured references, not a fresh candidate set');
  await h.owner.bindRun(c, q.id, { runId: 'original-run', jobId: 'original-job', promptVersion: 'original-v1' });
  await h.owner.settleQuestion(c, q.id, { runId: 'original-run', traceId: 'original-trace', status: 'answered', answer: 'Solar battery warranty and market support.' });
  assert.equal((await h.owner.citation(c, q.id, ref.documentId)).content, content);
  live = false;
  await assert.rejects(h.owner.readQuestion(c, q.id), fails(404));
  await assert.rejects(h.owner.citation(c, q.id, own.id), fails(404), 'a private citation cannot recover an answer with a withdrawn shared source');
  await assert.rejects(h.owner.submitUnifiedQuestion(c, input), fails(404));
  assert.equal(h.questions[0].aiRunId, 'original-run');
});
test("published refusal still binds release, digest substitution rejects, and original audit rollback is retained", async () => {
  const h = harness(), content = "Solar battery warranty lasts ten years.";
  const ref = { publicationId: "17c67d17-d877-418e-aec4-561313645403", documentId: id(51), revision: 1,
    sourceDigest: createHash("sha256").update(content).digest("hex"), authorMemberId: "another-author" };
  let valid = true;
  const context: KnowledgeOwnerContext = { ...h.context, resolvePublishedSource: async () => ({ documentId: ref.documentId,
    documentCode: "approved-source", sourceRevision: 1, sourceDigest: ref.sourceDigest, authorMemberId: ref.authorMemberId,
    title: "Approved source", content: valid ? content : "substituted", savedAt: "2026-11-29T11:00:00.000Z" }) };
  const input = { query: "unrelated market", idempotencyKey: "published-refusal", source: ref };
  h.auditValid = false;
  await assert.rejects(h.call(() => h.owner.submitPublishedQuestion(context, input)), /AUDIT_UNAVAILABLE/);
  assert.equal(h.questions.length, 0); h.auditValid = true;
  const q = await h.call(() => h.owner.submitPublishedQuestion(context, input));
  assert.equal(q.status, "refused"); assert.deepEqual(q.citations, []);
  valid = false; await assert.rejects(h.owner.readQuestion(context, q.id), fails(404));
  assert.equal(h.questions[0].aiRunId, null);
});

test("selected-source intent excludes another matching private source and binds idempotency to the saved version", async () => {
  const h = harness(), first = await create(h, "selected"), second = await create(h, "another", "Solar battery warranty includes a separate private price.");
  const input = { query: "solar battery warranty", idempotencyKey: "selected-1", documentId: first.id, revision: 1 };
  const q = await h.call(() => h.owner.submitSelectedQuestion(h.context, input));
  assert.deepEqual(q.citations.map(row => row.documentId), [first.id]);
  assert.equal(JSON.stringify(q).includes("private price"), false);
  assert.equal((await h.owner.submitSelectedQuestion(h.context, input)).idempotentReplay, true);
  await assert.rejects(h.owner.submitSelectedQuestion(h.context, { ...input, documentId: second.id }), fails(409));
  await assert.rejects(h.owner.submitQuestion(h.context, { query: input.query, idempotencyKey: input.idempotencyKey }), fails(409));
  assert.equal(h.questions.length, 1);
  assert.equal((await h.owner.prepareQuestion(h.context, q.id)).sources[0].revision, 1);
});

test("selected-source requires exact active own source and revision before creating the original question", async () => {
  const h = harness(), doc = await create(h);
  const input = { query: "solar battery warranty", idempotencyKey: "selected-2", documentId: doc.id, revision: 1 };
  for (const revision of [0, 1.5, Number.NaN]) await assert.rejects(h.owner.submitSelectedQuestion(h.context, { ...input, revision }), fails(400));
  await assert.rejects(h.owner.submitSelectedQuestion(h.context, { ...input, revision: 2 }), fails(409));
  h.documents[0].createdByMemberId = "foreign-member";
  await assert.rejects(h.owner.submitSelectedQuestion(h.context, input), fails(404));
  h.documents[0].createdByMemberId = member; h.documents[0].status = "inactive";
  await assert.rejects(h.owner.submitSelectedQuestion(h.context, input), fails(404));
  assert.equal(h.questions.length, 0);
});

test("selected-source refusal uses original owner retention and audit rollback, never a generated answer", async () => {
  const h = harness(), doc = await create(h);
  const input = { query: "unrelated market", idempotencyKey: "selected-3", documentId: doc.id, revision: 1 };
  h.auditValid = false;
  await assert.rejects(h.call(() => h.owner.submitSelectedQuestion(h.context, input)), /AUDIT_UNAVAILABLE/);
  assert.equal(h.questions.length, 0); h.auditValid = true;
  const q = await h.call(() => h.owner.submitSelectedQuestion(h.context, input));
  assert.equal(q.status, "refused"); assert.equal(q.answer, null); assert.equal(h.questions[0].aiRunId, null);
  h.now = new Date(q.createdAt); h.now = new Date(h.now.getTime() + KNOWLEDGE_CITATION_RETENTION_MS);
  await assert.rejects(h.owner.readQuestion(h.context, q.id), fails(410));
});

test("an explicitly selected source remains bound even when evidence refuses, including original read and replay", async () => {
  for (const invalidation of ["revision", "inactive", "deleted", "author"] as const) {
    const h = harness(), doc = await create(h);
    const input = { query: "unrelated market", idempotencyKey: "selected-refusal-binding", documentId: doc.id, revision: 1 };
    const q = await h.call(() => h.owner.submitSelectedQuestion(h.context, input));
    assert.equal(q.status, "refused"); assert.deepEqual(q.citations, []);
    assert.deepEqual((h.questions[0].applicationContext as Record<string, unknown>).selectedSource,
      { documentId: doc.id, revision: 1, updatedAt: doc.updatedAt });
    const source = h.documents[0];
    if (invalidation === "revision") { source.revision++; source.updatedAt = new Date(source.updatedAt.getTime() + 1); }
    if (invalidation === "inactive") source.status = "inactive";
    if (invalidation === "deleted") source.deletedAt = h.now;
    if (invalidation === "author") source.createdByMemberId = "other-author";
    const status = invalidation === "revision" ? 409 : 404;
    await assert.rejects(h.owner.readQuestion(h.context, q.id), fails(status));
    await assert.rejects(h.owner.submitSelectedQuestion(h.context, input), fails(status));
    assert.equal(h.questions[0].aiRunId, null);
  }
});

test("original lexical rules, joined sentence locations, UTF-16 and CSV parsed row positions", () => {
  const content = "😀 Solar battery warranty. Unrelated note.\nSolar battery repair!";
  const row = { id: id(1), documentCode: "one", title: "source", content, updatedAt: new Date() };
  const actual = applicationEvidence("solar battery", [row]), original = retrieveKnowledgeEvidence("solar battery", [row]);
  assert.equal(actual.result, original.result); assert.equal(actual.evidenceCoverage, original.evidenceCoverage);
  assert.deepEqual(actual.citations.map(({ updatedAt: _time, locations: _locations, ...citation }) => citation), original.citations);
  assert.equal(content.includes(actual.citations[0].excerpt), false);
  for (const location of actual.citations[0].locations) assert.equal(content.slice(location.start, location.end), location.text);
  assert.equal(actual.citations[0].locations.length, 2);
  assert.deepEqual(knowledgeTerms("光伏电池 solar BATTERY"), ["光伏", "伏电", "电池", "solar", "battery"]);
  assert.equal(applicationEvidence("solar", [row]).result, "REFUSED");
  assert.equal(applicationEvidence(Array.from({ length: 129 }, (_, i) => "term" + i).join(" "), [row]).result, "REFUSED");
  const csv = parseKnowledgeCsv("topic,value\nsolar battery,warranty ten years\nrepair,solar battery five days\n");
  const locations = knowledgeLocations(csv, "solar battery warranty");
  assert.ok(csv.includes("Row 1"));
  for (const location of locations) assert.equal(csv.slice(location.start, location.end), location.text);
  const long = "😀 solar battery " + "😀".repeat(500);
  const parts = knowledgeLocations(long, "solar battery");
  assert.equal(Array.from(parts[0].text).length, 400); assert.equal(long.slice(parts[0].start, parts[0].end), parts[0].text);
});

test("create app-private original CUID row and immutable snapshot together, audit failure rolls back", async () => {
  const h = harness(), doc = await create(h);
  assert.match(doc.id, /^[a-z0-9]{20,32}$/); assert.equal(h.documents[0].applicationCode, "ai-itrade");
  assert.equal(h.documents[0].applicationScopeId, enterprise); assert.equal(h.documents[0].createdByMemberId, member);
  assert.equal(h.versions.length, 1); assert.equal(h.versions[0].content, doc.content); assert.equal(h.versions[0].revision, 1);
  assert.equal(h.audits.length, 1); assert.ok(h.permissions.every(permission => permission === "workspace.knowledge.manage"));
  await assert.rejects(create(h), fails(409));
  h.auditValid = false;
  await assert.rejects(h.call(() => h.owner.create(h.context, { documentCode: "second", title: "second", content: "private" })), /AUDIT_UNAVAILABLE/);
  assert.equal(h.documents.length, 1); assert.equal(h.versions.length, 1);
});

test("all document read/list/retrieval/history/update operations fence author, application, enterprise and workspace before pagination", async () => {
  const h = harness(), doc = await create(h);
  for (const patch of [{ createdByMemberId: "other-member" }, { applicationCode: null, applicationScopeId: null },
    { applicationScopeId: "other-enterprise" }, { workspaceId: "other-workspace" }]) {
    const foreign = { ...h.documents[0], id: id(100 + h.documents.length), documentCode: "aaa-" + h.documents.length, ...patch };
    h.documents.push(foreign);
    await assert.rejects(h.owner.read(h.context, foreign.id), fails(404));
    await assert.rejects(h.owner.documentVersions(h.context, foreign.id, { page: 1, pageSize: 1 }), fails(404));
    await assert.rejects(h.owner.documentVersion(h.context, foreign.id, 1), fails(404));
    await assert.rejects(h.owner.update(h.context, foreign.id, { title: "stolen", expectedUpdatedAt: foreign.updatedAt.toISOString() }), fails(404));
    await assert.rejects(h.owner.source(h.context, foreign.id, foreign.updatedAt.toISOString(), "solar battery"), fails(404));
  }
  const page = await h.owner.list(h.context, { page: 1, pageSize: 1, status: "all" });
  assert.equal(page.total, 1); assert.equal(page.items[0].id, doc.id);
  assert.deepEqual((await h.owner.query(h.context, "solar battery warranty")).citations.map(item => item.documentId), [doc.id]);
  const candidateSql = h.statements.find(statement => statement.text.includes("LIMIT") && statement.text.includes("FOR SHARE"))!;
  for (const column of ["workspace_id", "application_code", "application_scope_id", "created_by_member_id"]) assert.ok(candidateSql.text.indexOf(column + " =") < candidateSql.text.indexOf("LIMIT"));
});

test("original live session, project, plugin and original knowledge permissions are mandatory, including final authorization", async () => {
  for (const failure of ["session", "permission", "plugin", "project", "subject", "visibility", "final"] as const) {
    const h = harness();
    if (failure === "session") h.sessionValid = false;
    if (failure === "permission") h.permissionValid = false;
    if (failure === "plugin") h.enabled = false;
    if (failure === "final") h.revokeAfter = 1;
    const context = { ...h.context,
      ...(failure === "project" ? { projectId: "other" } : {}), ...(failure === "subject" ? { memberId: "other" } : {}),
      ...(failure === "visibility" ? { visibility: "shared" as "own" } : {}) };
    await assert.rejects(h.call(() => h.owner.create(context, { documentCode: "doc-1", title: "private", content: "secret" })), error => error instanceof HttpException);
    assert.equal(h.documents.length, 0);
  }
});

test("original candidate term filter precedes cap; over 500 matching own sources refuses instead of truncating", async () => {
  const h = harness(), doc = await create(h, "zzz-relevant");
  for (let i = 0; i < 501; i++) h.documents.push({ ...h.documents[0], id: id(1000 + i), documentCode: "aaa" + i, content: "unrelated manual" });
  assert.equal((await h.owner.query(h.context, "solar battery warranty")).citations[0].documentId, doc.id);
  for (const row of h.documents) row.content = "Solar battery warranty ten years.";
  assert.equal((await h.owner.query(h.context, "solar battery warranty")).result, "REFUSED");
  await assert.rejects(h.owner.query(h.context, Array.from({ length: 129 }, (_, i) => i.toString(36).padStart(2, "0")).join(" ")), fails(400));
});

test("CAS includes revision; equal-clock updates advance at least 1ms and append every title/status/content version", async () => {
  const h = harness(), initial = await create(h);
  let current: KnowledgeDocument = initial;
  for (const patch of [{ title: "new title" }, { content: "Solar battery warranty ten years." }, { status: "inactive" as const }]) {
    const next = await h.call(() => h.owner.update(h.context, current.id, { ...patch, expectedUpdatedAt: current.updatedAt }));
    assert.equal(Date.parse(next.updatedAt), Date.parse(current.updatedAt) + 1); current = next;
  }
  assert.deepEqual(h.versions.map(row => row.revision), [1, 2, 3, 4]);
  assert.equal((await h.owner.documentVersion(h.context, current.id, 1)).content, initial.content);
  assert.equal((await h.owner.documentVersions(h.context, current.id, { page: 1, pageSize: 2 })).total, 4);
  await assert.rejects(h.owner.update(h.context, initial.id, { title: "stale", expectedUpdatedAt: initial.updatedAt }), fails(409));
  h.casValid = false;
  await assert.rejects(h.call(() => h.owner.update(h.context, current.id, { title: "race", expectedUpdatedAt: current.updatedAt })), fails(409));
  assert.equal(h.versions.length, 4);
  assert.ok(h.statements.some(statement => /WHERE.*id =.*[\s\S]*updated_at =.*AND revision =/.test(statement.text)));
});

test("import delegates original parser; source requires active current version even for title-only changes", async () => {
  const h = harness(), buffer = Buffer.from("topic,value\nsolar battery,warranty ten years\n");
  const doc = await h.owner.importFile(h.context, { documentCode: "csv-1", title: "CSV" }, { buffer, size: buffer.length, originalname: "sample.csv", mimetype: "text/csv" });
  const source = await h.owner.source(h.context, doc.id, doc.updatedAt, "solar battery warranty");
  assert.ok(source.content.includes("Row 1")); assert.equal(doc.sourceChecksum, "a".repeat(64));
  for (const location of source.locations) assert.equal(source.content.slice(location.start, location.end), location.text);
  const updated = await h.owner.update(h.context, doc.id, { title: "title only", expectedUpdatedAt: doc.updatedAt });
  await assert.rejects(h.owner.source(h.context, doc.id, doc.updatedAt, "solar battery"), fails(409));
  await h.owner.update(h.context, doc.id, { status: "inactive", expectedUpdatedAt: updated.updatedAt });
  await assert.rejects(h.owner.source(h.context, doc.id, doc.updatedAt, "solar battery"), fails(404));
});

test("question intent captures safe source refs, no queue/provider, original query/citations only; scoped idempotency and conflict", async () => {
  const h = harness(); await create(h);
  const first = await submitted(h), replay = await submitted(h);
  assert.equal(first.status, "queued"); assert.equal(first.answer, null); assert.equal(h.questions[0].runtimeJobId, null);
  assert.equal(replay.id, first.id); assert.equal(replay.idempotentReplay, true);
  const meta = h.questions[0].applicationContext as Record<string, unknown>;
  assert.deepEqual(Object.keys(meta).sort(), ["claims", "enterpriseId", "projectId", "promptVersion", "schemaVersion", "sources"]);
  const serialized = JSON.stringify(meta);
  for (const secret of ["Solar battery warranty lasts", "excerpt", "answer", "Bearer"]) assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes('"text"'), false);
  await assert.rejects(h.owner.submitQuestion(h.context, { query: "solar battery repair", idempotencyKey: "key-1" }), fails(409));
  for (const scope of [{ memberId: "other-member", claims: { ...h.context.claims, sub: "other-member" } }, { enterpriseId: "other-enterprise" }, { workspaceId: "other-workspace" }]) {
    const other = { ...h.context, ...scope };
    const question = await h.owner.submitQuestion(other, { query: "solar battery warranty", idempotencyKey: "key-1" });
    assert.notEqual(question.id, first.id); assert.equal(question.status, "refused");
    await assert.rejects(h.owner.readQuestion(other, first.id), fails(404));
  }
  assert.equal(new Set(h.questions.map(row => row.idempotencyKeyHash)).size, 4);
  assert.ok(h.permissions.includes("workspace.knowledge.query"));
});

test("refused empty evidence is readable and replayable but cannot bind Run", async () => {
  const h = harness(), result = await submitted(h);
  assert.equal(result.status, "refused"); assert.equal(result.refusalCode, "INSUFFICIENT_EVIDENCE");
  assert.deepEqual((await h.owner.prepareQuestion(h.context, result.id)).evidence.citations, []);
  assert.equal((await h.owner.readQuestion(h.context, result.id)).status, "refused");
  assert.equal((await submitted(h)).idempotentReplay, true);
  await assert.rejects(h.owner.bindRun(h.context, result.id, { runId: "run1", jobId: "job1", promptVersion: "v1" }), fails(409));
});

test("included saved sources are revalidated under locks for list/read/replay/prepare/bind/citation/settle, never just clicked citation", async () => {
  for (const invalidation of ["updated", "inactive", "deleted", "author", "scope", "workspace"] as const) {
    const h = harness(), first = await create(h, "doc-1"), second = await create(h, "doc-2");
    const question = await submitted(h);
    await h.owner.bindRun(h.context, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" });
    await h.owner.settleQuestion(h.context, question.id, { runId: "run1", traceId: "trace1", status: "answered", answer: "Ten years." });
    const row = h.documents.find(row => row.id === second.id)!;
    if (invalidation === "updated") { row.revision++; row.updatedAt = new Date(row.updatedAt.getTime() + 1); }
    if (invalidation === "inactive") row.status = "inactive";
    if (invalidation === "deleted") row.deletedAt = h.now;
    if (invalidation === "author") row.createdByMemberId = "someone-else";
    if (invalidation === "scope") row.applicationScopeId = "other-enterprise";
    if (invalidation === "workspace") row.workspaceId = "other-workspace";
    const expected = invalidation === "updated" ? 409 : 404;
    const operations = [() => h.owner.readQuestion(h.context, question.id), () => h.owner.listQuestions(h.context, { page: 1, pageSize: 20 }),
      () => submitted(h), () => h.owner.prepareQuestion(h.context, question.id),
      () => h.owner.bindRun(h.context, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" }),
      () => h.owner.citation(h.context, question.id, first.id),
      () => h.owner.settleQuestion(h.context, question.id, { runId: "run1", traceId: "trace1", status: "answered", answer: "Ten years." })];
    for (const operation of operations) await assert.rejects(operation(), fails(expected));
  }
});

test("exact source revision equality catches same content and same time revision tamper; malformed metadata fails closed", async () => {
  const h = harness(); await create(h); const question = await submitted(h);
  h.documents[0].revision++;
  await assert.rejects(h.owner.readQuestion(h.context, question.id), fails(409));
  h.documents[0].revision--;
  const saved = structuredClone(h.questions[0].applicationContext);
  h.questions[0].applicationContext = { schemaVersion: 1, sources: [] };
  await assert.rejects(h.owner.readQuestion(h.context, question.id), fails(404));
  h.questions[0].applicationContext = saved;
  h.questions[0].citations = [];
  await assert.rejects(h.owner.readQuestion(h.context, question.id), fails(404));
});

test("Run binding exactly once; settle requires exact Run; answered and failed are immutable with exact replay", async () => {
  for (const status of ["answered", "failed"] as const) {
    const h = harness(); await create(h); const question = await submitted(h);
    const prepared = await h.owner.prepareQuestion(h.context, question.id);
    assert.equal(prepared.aiRunId, null); assert.equal(prepared.evidence.citations.length, 1); assert.equal(prepared.sources[0].revision, 1);
    const binding = { runId: "run1", jobId: "job1", promptVersion: "prompt-v1" };
    const bound = await h.owner.bindRun(h.context, question.id, binding); assert.equal(bound.status, "running");
    assert.equal((await h.owner.bindRun(h.context, question.id, binding)).idempotentReplay, true);
    for (const changed of [{ runId: "run2" }, { jobId: "job2" }, { promptVersion: "v2" }]) await assert.rejects(h.owner.bindRun(h.context, question.id, { ...binding, ...changed }), fails(409));
    const settlement = { runId: "run1", traceId: "trace1", status, ...(status === "answered" ? { answer: "Ten years." } : { failureCode: "PROVIDER_FAILED" }) };
    await assert.rejects(h.owner.settleQuestion(h.context, question.id, { ...settlement, runId: "wrong-run" }), fails(409));
    const result = await h.owner.settleQuestion(h.context, question.id, settlement); assert.equal(result.status, status);
    assert.equal((await h.owner.settleQuestion(h.context, question.id, settlement)).idempotentReplay, true);
    const before = structuredClone(h.questions[0]);
    await assert.rejects(h.owner.settleQuestion(h.context, question.id, status === "answered"
      ? { runId: "run1", traceId: "trace1", status: "failed", failureCode: "LATE_FAILURE" }
      : { runId: "run1", traceId: "trace1", status: "answered", answer: "late overwrite" }), fails(409));
    assert.deepEqual(h.questions[0], before); assert.equal(h.questions[0].aiRunId, "run1"); assert.equal(h.questions[0].traceId, "trace1");
    if (status === "answered") assert.equal((await h.owner.citation(h.context, question.id, h.documents[0].id)).questionId, question.id);
  }
});

test("captured session rechecked before execution even when current session is new and live", async () => {
  const h = harness(); await create(h); const question = await submitted(h);
  const current = { ...h.context, claims: { ...h.context.claims, sessionId: "new-session" } };
  h.originalSessionValid = false;
  assert.equal((await h.owner.readQuestion(current, question.id)).status, "queued");
  await assert.rejects(h.owner.prepareQuestion(current, question.id), fails(401));
  await assert.rejects(h.owner.bindRun(current, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" }), fails(401));
});

test("commit fence refuses sources changed during provider wait and preserves bound original Run", async () => {
  const h = harness(), doc = await create(h), question = await submitted(h);
  await h.owner.prepareQuestion(h.context, question.id);
  await h.owner.bindRun(h.context, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" });
  await h.owner.update(h.context, doc.id, { title: "changed during provider wait", expectedUpdatedAt: doc.updatedAt });
  await assert.rejects(h.call(() => h.owner.settleQuestion(h.context, question.id,
    { runId: "run1", traceId: "trace1", status: "answered", answer: "Old version answer" })), fails(409));
  assert.equal(h.questions[0].status, "running"); assert.equal(h.questions[0].aiRunId, "run1");
  assert.equal(h.questions[0].answer, null); assert.equal(h.questions[0].traceId, null);
});

test("binding/settlement audit failure rolls back state atomically; generic questions remain outside private scope", async () => {
  const h = harness(); await create(h); const question = await submitted(h);
  h.questions.push({ ...structuredClone(h.questions[0]), id: id(100), applicationCode: null, applicationScopeId: null });
  assert.equal((await h.owner.listQuestions(h.context, { page: 1, pageSize: 20 })).total, 1);
  await assert.rejects(h.owner.readQuestion(h.context, id(100)), fails(404));
  h.auditValid = false;
  await assert.rejects(h.call(() => h.owner.bindRun(h.context, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" })), /AUDIT_UNAVAILABLE/);
  assert.equal(h.questions[0].aiRunId, null); assert.equal(h.questions[0].status, "queued");
  h.auditValid = true;
  await h.owner.bindRun(h.context, question.id, { runId: "run1", jobId: "job1", promptVersion: "v1" });
  h.auditValid = false;
  await assert.rejects(h.call(() => h.owner.settleQuestion(h.context, question.id,
    { runId: "run1", traceId: "trace1", status: "answered", answer: "Ten years." })), /AUDIT_UNAVAILABLE/);
  assert.equal(h.questions[0].status, "running"); assert.equal(h.questions[0].aiRunId, "run1");
  assert.equal(h.questions[0].answer, null); assert.equal(h.questions[0].traceId, null);
});

test("original seven-day boundary, list excludes expired, scoped purge removes original text and answer without another copy", async () => {
  const h = harness(); await create(h); const question = await submitted(h);
  h.now = new Date(h.now.getTime() + KNOWLEDGE_CITATION_RETENTION_MS - 1);
  assert.equal((await h.owner.readQuestion(h.context, question.id)).id, question.id);
  h.now = new Date(h.now.getTime() + 1);
  for (const operation of [() => h.owner.readQuestion(h.context, question.id), () => submitted(h), () => h.owner.prepareQuestion(h.context, question.id)]) await assert.rejects(operation(), fails(410));
  assert.equal((await h.owner.listQuestions(h.context, { page: 1, pageSize: 20 })).total, 0);
  assert.equal(await h.owner.purgeExpiredQuestions(h.context), 1);
  assert.equal(h.questions[0].query, ""); assert.equal(h.questions[0].answer, null); assert.equal(h.questions[0].citations, null);
  assert.ok(h.questions[0].contentPurgedAt); assert.equal(JSON.stringify(h.questions[0].applicationContext).includes("Solar battery warranty lasts"), false);
  await assert.rejects(h.owner.readQuestion(h.context, question.id), fails(410));
});

test("schema proposal keeps version PK/FK and rejects version mutation; no generic backfill or new knowledge tables", () => {
  const proposal = readFileSync("src/plugins/aij-ai/knowledge-application/owner-schema.proposal.sql", "utf8");
  assert.match(proposal, /PRIMARY KEY \(document_id, revision\)/);
  assert.match(proposal, /REFERENCES public\.ai_knowledge_document\(id\) ON DELETE RESTRICT/);
  assert.match(proposal, /BEFORE UPDATE OR DELETE/); assert.match(proposal, /RAISE EXCEPTION/);
  assert.equal((proposal.match(/CREATE TABLE/g) ?? []).length, 1);
});
