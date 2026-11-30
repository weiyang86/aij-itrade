import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { ForbiddenException, HttpException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AdminRequest } from "../src/auth/auth.types";
import type { ClientRequest } from "../src/client-auth/client-auth.security";
import { AiCenterAdministrativeReadOwner } from "../src/plugins/aij-ai/ai-center-administrative-read";
import { ITradeKnowledgeSharingAccess } from "../src/plugins/ai-itrade/knowledge-sharing-owner.bridge";
import type { BusinessAccessPort } from "../src/plugins/ai-itrade/business-access/types";
import type { SharingSelection } from "../src/plugins/ai-itrade/knowledge-sharing/ports";

const status = (n: number) => (e: unknown) => e instanceof HttpException && e.getStatus() === n;
/** Actual owner executes; DB/session/RBAC are explicit substitutes. Real PostgreSQL lock barriers live in b13-boundaries-http.mjs. */
function harness() {
  const request = { user: { id: "sys-user", username: "synthetic", realName: "Synthetic", isSuperAdmin: false },
    adminSession: { sub: "sys-user", sessionId: "session", tokenVersion: 1, transport: "cookie" }, correlationId: "test-cid" } as AdminRequest;
  const state = { status: "running", traceStatus: "running", transition: false, revokeAfterData: false, session: true,
    permissions: new Set(["admin.runtime.read"]), statements: [] as string[], locks: [] as string[], audits: [] as Record<string, unknown>[], rollbacks: 0 };
  const row = () => ({ id: "run-one", agentCode: "synthetic-agent", agentRevision: 1, catalogVersion: 1, status: state.status,
    budgetStatus: "reserved", failureCode: null, estimatedCostNanos: "999999999999999999", modelCode: "synthetic-model",
    createdAt: "2026-11-30T01:00:00.000", attemptedAt: "2026-11-30T01:00:00.000", completedAt: null, jobId: "job-one" });
  const trace = () => ({ id: "trace-one", attempt: 1, capabilityCode: "text.generate", providerCode: "synthetic-provider", modelCode: "synthetic-model",
    status: state.traceStatus, failureCategory: null, inputShape: { kind: "object", fieldCount: "1-4", secret: "never-project" }, outputShape: null,
    promptTokens: 12, completionTokens: null, cachedTokens: null, costAmountNanos: "123", costCurrency: "CNY", costSource: "unreported",
    startedAt: "2026-11-30T01:00:00.000", completedAt: null });
  const audit = { create: async ({ data }: { data: Record<string, unknown> }) => { state.audits.push(data); return { id: "audit-one" }; }, findMany: async () => [] };
  const tx = { auditLog: audit, $executeRaw: async () => { state.locks.push("admin-write"); return 1; },
    $queryRaw: async (sql: Prisma.Sql) => {
      state.statements.push(sql.text);
      const saved = structuredClone({ ...row(), traces: [trace()] });
      const wanted = sql.values.find(value => ["running", "unknown"].includes(String(value)));
      const items = wanted && saved.status !== wanted ? [] : [saved];
      if (state.transition) { state.status = "unknown"; state.traceStatus = "failed"; }
      if (state.revokeAfterData) state.permissions.delete("admin.runtime.read");
      return sql.text.includes("WITH visible") ? [{ total: items.length, items }] : [saved];
    } };
  const prisma = { auditLog: audit, $transaction: async <T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) => {
    const count = state.audits.length;
    try { return await operation(tx as unknown as Prisma.TransactionClient); }
    catch (error) { state.audits.splice(count); state.rollbacks++; throw error; }
  } };
  const permission = { authorizeInTransaction: async (_tx: unknown, id: string, required: string[]) => {
    assert.equal(id, "sys-user"); if (required.some(code => !state.permissions.has(code))) throw new ForbiddenException();
  } };
  const plugins = { projectId: async () => "project-one", assertEnabledInTransaction: async (_tx: unknown, project: string, code: string) => {
    assert.equal(project, "project-one"); state.locks.push(code);
  } };
  const owner = new AiCenterAdministrativeReadOwner(prisma as unknown as ConstructorParameters<typeof AiCenterAdministrativeReadOwner>[0],
    { database: operation => operation() }, permission as unknown as ConstructorParameters<typeof AiCenterAdministrativeReadOwner>[2],
    { assertSessionInTransaction: async () => { if (!state.session) throw new UnauthorizedException(); } } as unknown as ConstructorParameters<typeof AiCenterAdministrativeReadOwner>[3],
    plugins as unknown as ConstructorParameters<typeof AiCenterAdministrativeReadOwner>[4]);
  return { owner, request, state };
}

test("original Admin read takes lifecycle locks in the same order as business knowledge, and never returns a private payload", async () => {
  const h = harness();
  const page = await h.owner.list(h.request, { page: 1, pageSize: 25 });
  assert.deepEqual(h.state.locks.slice(0, 3), ["admin-write", "ai-itrade", "aij-ai"]);
  assert.equal(page.items[0].estimatedCostNanos, "999999999999999999");
  assert.equal(page.items[0].createdAt, "2026-11-30T01:00:00.000Z");
  for (const key of ["snapshot", "input", "output", "memberId", "workspaceId", "jobId"]) assert.equal(key in page.items[0], false);
});
test("status transition between operations cannot split a filtered page and count", async () => {
  const h = harness(); h.state.transition = true;
  const first = await h.owner.list(h.request, { page: 1, pageSize: 25, status: "unknown" });
  assert.equal(first.total, 0); assert.equal(first.items.length, 0);
  const next = await h.owner.list(h.request, { page: 1, pageSize: 25, status: "unknown" });
  assert.equal(next.total, 1); assert.equal(next.items.length, 1); assert.equal(next.items[0].status, "unknown");
  assert.equal(h.state.statements.length, 2);
});
test("Run and Trace metadata use one data snapshot; unreported supplier cost stays null", async () => {
  const h = harness(); h.state.transition = true;
  const first = await h.owner.read(h.request, "run-one", [], async () => ({ source: null }));
  assert.equal(first.status, "running"); assert.equal(first.traces[0].status, "running");
  assert.equal(first.traces[0].costAmountNanos, null); assert.equal(first.traces[0].costCurrency, null);
  assert.deepEqual(first.traces[0].inputShape, { redacted: true, kind: "object", fieldCount: "1-4" });
  const next = await h.owner.read(h.request, "run-one", [], async () => ({ source: null }));
  assert.equal(next.status, "unknown"); assert.equal(next.traces[0].status, "failed");
});
test("post-read permission loss rolls back success audit and returns no result", async () => {
  const h = harness(); h.state.revokeAfterData = true;
  await assert.rejects(h.owner.list(h.request, { page: 1, pageSize: 25 }), status(403));
  assert.equal(h.state.rollbacks, 1); assert.equal(h.state.audits.length, 1); assert.equal(h.state.audits[0].status, "failed");
});
test("metadata export needs both original read and explicit export permission before data access", async () => {
  const h = harness();
  await assert.rejects(h.owner.read(h.request, "run-one", ["plugin.ai-itrade.model-operations.export"], async () => ({})), status(403));
  assert.equal(h.state.statements.length, 0);
});
test("mixed administrator/client identity and a changed live session never enter a data query", async () => {
  const h = harness(); h.request.user = { ...h.request.user!, id: "client-member" };
  await assert.rejects(async () => h.owner.list(h.request, { page: 1, pageSize: 25 }), status(401));
  assert.equal(h.state.statements.length, 0);
});
test("missing original knowledge owner rejects empty shared pages before the Gate callback", async () => {
  let entered = false;
  const access = new ITradeKnowledgeSharingAccess({ run: async () => { entered = true; throw new Error("must not enter"); } } as BusinessAccessPort,
    { permissionsInTransaction: async () => [] }, () => { throw new ServiceUnavailableException("Original owner missing"); });
  const selection: SharingSelection = { enterpriseId: "enterprise-one", kind: "enterprise-knowledge", event: "enterprise-knowledge.sharing-published" };
  await assert.rejects(async () => access.run({} as ClientRequest, "view", selection, async () => []), status(503));
  assert.equal(entered, false);
});
