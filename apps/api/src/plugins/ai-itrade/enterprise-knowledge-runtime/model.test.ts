import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { AiCenterRunDriver, MarketingModelStore } from "../model-execution/types";
import { ITradeEnterpriseKnowledgeModelService } from "./enterprise-knowledge-model.service";
import { EnterpriseKnowledgeRuntimeController } from "./enterprise-knowledge-runtime.controller";
import { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime.service";
import { ENTERPRISE_KNOWLEDGE_AGENT_CODE as CODE, ENTERPRISE_KNOWLEDGE_INPUT_FIELDS as FIELDS, ENTERPRISE_KNOWLEDGE_INSTRUCTIONS as PROMPT,
  ENTERPRISE_KNOWLEDGE_PROMPT_VERSION as VERSION, ENTERPRISE_KNOWLEDGE_MAX_OUTPUT_TOKENS as TOKENS } from "./prompt";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import type { KnowledgeModelInput } from "./types";
const context = { projectId: "project", workspaceId: "workspace", memberId: "member", correlationId: "cid-test" };
const input = (): KnowledgeModelInput => ({ idempotencyKey: "a".repeat(64), input: {
  questionText: "交付期？", evidenceJson: JSON.stringify({ excerptLimit: 300, sources: [{ source: "a", excerpt: "交付期为三周。" }] })
} });
const isStatus = (value: number) => (e: unknown) => e instanceof HttpException && e.getStatus() === value;
/** Original driver/store substitutes; no provider, live DB, credentials or network. */
function fixture() {
  let depth = 0, submits = 0, reads = 0, status = "queued", trace = true, traceStatus = "succeeded", traceJob = "original-job";
  let findCount = 0, mutateAfterRead: (() => void) | undefined;
  const model = { code: "flash", providerCode: "deepseek", capability: "text", maxOutputTokens: TOKENS };
  const agent = { code: CODE, instructions: PROMPT, inputFields: [...FIELDS] as string[], outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "flash" };
  const row = { id: "original-run", projectId: context.projectId, workspaceId: context.workspaceId, memberId: context.memberId, agentCode: CODE,
    jobId: "original-job", idempotencyKey: input().idempotencyKey, input: { ...input().input }, expiresAt: new Date(Date.now() + 60000), contentPurgedAt: null,
    snapshot: { agent, skills: [], model, provider: { code: "deepseek" } } };
  const tx = { scopedConfig: { findUnique: async () => ({ status: "active", deletedAt: null, valueType: "string",
    configValue: JSON.stringify({ agents: [agent], models: [model] }) }) } } as unknown as Prisma.TransactionClient;
  const store = { $transaction: async <T>(fn: (t: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await fn(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: async (q: { where: Record<string, unknown> }) => {
      findCount++; return Object.entries(q.where).every(([k, v]) => row[k as keyof typeof row] === v) ? structuredClone(row) : null;
    } }, aiExecutionTrace: { findFirst: async (q: { where: Record<string, unknown> }) => {
      assert.equal(q.where.jobId, row.jobId); assert.equal(q.where.projectId, context.projectId);
      return trace && q.where.jobId === traceJob ? { id: "original-trace", status: traceStatus, promptTokens: 100, completionTokens: 50, costSource: "provider_reported",
        costAmountNanos: 1000n, costCurrency: "CNY" } : null;
    } }
  } as unknown as MarketingModelStore;
  const result = () => ({ id: row.id, agentCode: CODE, status, output: '{"answer":"交付期为三周。","citations":[{"source":"a","quote":"交付期为三周。"}]}', failureCode: null });
  const driver: AiCenterRunDriver = {
    submit: async (memberId, workspaceId, code, raw, correlationId) => {
      assert.equal(depth, 0); submits++; assert.equal(memberId, context.memberId); assert.equal(workspaceId, context.workspaceId);
      assert.equal(code, CODE); assert.equal(correlationId, context.correlationId); assert.deepEqual(raw, input()); return result();
    },
    read: async (_m, _w, id) => { assert.equal(depth, 0); assert.equal(id, row.id); reads++; mutateAfterRead?.(); return result(); }
  };
  return { service: new ITradeEnterpriseKnowledgeModelService(store, driver, { projectId: async () => context.projectId }), row, model, agent, driver,
    setStatus: (s: string) => { status = s; }, setTrace: (v: boolean) => { trace = v; }, setTraceStatus: (v: string) => { traceStatus = v; },
    setTraceJob: (v: string) => { traceJob = v; },
    afterRead: (fn: () => void) => { mutateAfterRead = fn; }, counts: () => ({ submits, reads, findCount }) };
}

test("narrow fixed projection returns only the real original Job and preserves original Trace/cost", async () => {
  const f = fixture(); const submitted = await f.service.submit(context, input());
  assert.equal(submitted.runId, f.row.id); assert.equal(submitted.jobId, f.row.jobId); assert.equal(submitted.promptVersion, VERSION);
  f.setStatus("succeeded"); const result = await f.service.read(context, f.row.id, input());
  assert.equal(result.traceId, "original-trace"); assert.equal(result.usage?.costAmountNanos, "1000"); assert.equal(result.usage?.costCurrency, "CNY");
  assert.equal(f.counts().submits, 1); assert.equal(f.counts().reads, 1);
});
test("exact fixed prompt and original token ceiling reject before charged admission", async () => {
  for (const kind of ["prompt", "fields", "tokens", "agent"]) {
    const f = fixture();
    if (kind === "prompt") f.agent.instructions = "changed prompt";
    if (kind === "fields") f.agent.inputFields.push("identity");
    if (kind === "tokens") f.model.maxOutputTokens = TOKENS + 1;
    if (kind === "agent") f.agent.code = "arbitrary-agent";
    await assert.rejects(f.service.submit(context, input()), isStatus(503)); assert.equal(f.counts().submits, 0);
  }
});
test("no arbitrary Job, private identifiers, non-redacted data or malformed provider payload accepted", async () => {
  const good = input();
  for (const raw of [null, { ...good, jobId: "from-http" }, { ...good, idempotencyKey: "client-key" },
    { ...good, input: { ...good.input, questionText: "mail test@example.com" } },
    { ...good, input: { ...good.input, evidenceJson: JSON.stringify({ documentId: "private-document", sources: [] }) } },
    { ...good, input: { ...good.input, evidenceJson: "x".repeat(2001) } },
    { ...good, input: { ...good.input, evidenceJson: JSON.stringify({ excerptLimit: 300, sources: [{ source: "z", excerpt: "x" }] }) } },
    { ...good, input: { ...good.input, questionText: "x".repeat(2001) } },
    { ...good, input: { ...good.input, questionText: "Bearer secret-secret-secret" } }
  ]) {
    const f = fixture(); await assert.rejects(f.service.submit(context, raw as KnowledgeModelInput), isStatus(400)); assert.equal(f.counts().submits, 0);
  }
});
test("wrong project/Workspace/member/fixed Agent is rejected before read reconciliation", async () => {
  for (const field of ["projectId", "workspaceId", "memberId", "agentCode"] as const) {
    const f = fixture(); f.row[field] = "other"; await assert.rejects(f.service.read(context, f.row.id, input()), isStatus(404)); assert.equal(f.counts().reads, 0);
  }
});
test("old Run with different original key or evidence cannot reconcile as the bound question", async () => {
  const f = fixture(); f.row.idempotencyKey = "b".repeat(64);
  await assert.rejects(f.service.read(context, f.row.id, input()), isStatus(409)); assert.equal(f.counts().reads, 0);
  const g = fixture(); g.row.input.questionText = "another question";
  await assert.rejects(g.service.read(context, g.row.id, input()), isStatus(409)); assert.equal(g.counts().reads, 0);
  const h = fixture(); await assert.rejects(h.service.read(context, h.row.id), isStatus(400)); assert.equal(h.counts().reads, 0);
});
test("original Job/input changes during reconciliation are rejected with no fabricated binding", async () => {
  for (const change of ["job", "input"]) {
    const f = fixture(); f.afterRead(() => { if (change === "job") f.row.jobId = "different-job"; else f.row.input.questionText = "changed"; });
    await assert.rejects(f.service.read(context, f.row.id, input()), isStatus(409)); assert.equal(f.counts().submits, 0);
  }
});
test("unknown original outcome remains explainable and never submits another original request", async () => {
  const f = fixture(); f.setStatus("unknown"); f.setTrace(false);
  const result = await f.service.read(context, f.row.id, input()); assert.equal(result.status, "failed"); assert.equal(result.errorCode, "MODEL_OUTCOME_UNKNOWN");
  assert.equal(result.jobId, "original-job"); assert.equal(result.traceId, undefined); assert.equal(result.usage, undefined); assert.equal(f.counts().submits, 0);
});
test("a successful Run cannot accept a failed Trace as successful evidence", async () => {
  const f = fixture(); f.setStatus("succeeded"); f.setTraceStatus("failed");
  await assert.rejects(f.service.read(context, f.row.id, input()), isStatus(409)); assert.equal(f.counts().submits, 0);
  const g = fixture(); g.setStatus("succeeded"); g.setTraceJob("different-job");
  const result = await g.service.read(context, g.row.id, input()); assert.equal(result.traceId, undefined); assert.equal(result.jobId, "original-job");
});
test("provider/store exception details are not forwarded from the narrow binding projection", async () => {
  const f = fixture(); f.driver.submit = async () => { throw new Error("Bearer private-config@example.com"); };
  await assert.rejects(f.service.submit(context, input()), (e: unknown) => {
    assert.ok(e instanceof HttpException); assert.equal(e.getStatus(), 503);
    assert.ok(!JSON.stringify(e.getResponse()).includes("private-config")); return true;
  });
});
test("refresh Controller reuses original metadata, Origin guard and private cache behavior", async () => {
  const method = EnterpriseKnowledgeRuntimeController.prototype.refresh;
  assert.equal(Reflect.getMetadata("path", EnterpriseKnowledgeRuntimeController), "client/plugins/ai-itrade/enterprise-knowledge");
  assert.equal(Reflect.getMetadata("path", method), "questions/:id/refresh");
  assert.deepEqual(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, method), { kind: "enterprise-knowledge", action: "operate", event: "enterprise-knowledge.question-refresh" });
  const headers = Reflect.getMetadata("__headers__", method) as { name: string; value: string }[];
  assert.ok(headers.some(h => h.name === "Cache-Control" && h.value === "private, no-store"));
  assert.equal((Reflect.getMetadata("__guards__", EnterpriseKnowledgeRuntimeController) as unknown[]).length, 3);
  let calls = 0;
  const service = { refresh: async () => { calls++; return {}; } } as unknown as EnterpriseKnowledgeRuntimeService;
  const controller = new EnterpriseKnowledgeRuntimeController(service, new ConfigService({ webUrl: "http://localhost:3655" }));
  const request = { headers: { origin: "http://hostile.example" } } as unknown as ClientRequest;
  assert.throws(() => controller.refresh(request, "ignored", { enterpriseId: "enterprise" }), isStatus(403)); assert.equal(calls, 0);
  request.headers.origin = "http://localhost:3655"; await controller.refresh(request, "ignored", { enterpriseId: "enterprise" }); assert.equal(calls, 1);
  request.headers["sec-fetch-site"] = "cross-site";
  assert.throws(() => controller.refresh(request, "ignored", {}), isStatus(403));
});
