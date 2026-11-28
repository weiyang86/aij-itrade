import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpException } from "@nestjs/common";
import type { AiAgentRun, AiExecutionTrace, Prisma } from "@prisma/client";
import { AiCenterRunService } from "../../aij-ai/ai-center-run.service";
import type { PrismaService } from "../../../prisma/prisma.service";
import type { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { ITradeMarketingModelService } from "./marketing-model.service";
import { MARKETING_AGENT_CODE, MARKETING_INPUT_FIELDS, MARKETING_INSTRUCTIONS, MARKETING_PROMPT_VERSION,
  type AiCenterRunDriver, type AiCenterRunResult, type MarketingModelContext, type MarketingModelInput, type MarketingModelStore } from "./types";

// Compile the exact root factory's constructor against all three existing host services, without instantiating a DB client.
const hostFactory = (prisma: PrismaService, runs: AiCenterRunService, plugins: PluginRuntimeAccessService) =>
  new ITradeMarketingModelService(prisma, runs, plugins);
void hostFactory;

// Every database/queue/provider below is simulated. No PostgreSQL, server or external model is contacted.
const scope = (): MarketingModelContext => ({ projectId: "project-A", workspaceId: "workspace-A", memberId: "member-A", correlationId: "cid-A" });
const input = (): MarketingModelInput => ({ idempotencyKey: "marketing-request-001", input: {
  product: "合成工业设备", markets: "东南亚", countries: "越南", language: "英语", goal: "获取潜在客户询盘"
} });
function snapshot() {
  return {
    agent: { code: MARKETING_AGENT_CODE, name: "Marketing draft", instructions: MARKETING_INSTRUCTIONS, inputFields: [...MARKETING_INPUT_FIELDS],
      outputFormat: "text", outputFields: [], skillCodes: [], modelCode: "deepseek-flash", enabled: true, published: true, revision: 1 },
    model: { code: "deepseek-flash", name: "Flash", providerCode: "deepseek", capability: "text", upstreamModel: "deepseek-flash", contextTokens: 8192,
      maxOutputTokens: 1500, tokenParameter: "max_tokens", enabled: true, revision: 1 },
    provider: { code: "deepseek", name: "DeepSeek", vendor: "deepseek", baseUrl: "https://api.deepseek.com/v1",
      credentialRef: "simulated-reference", enabled: true, liveEnabled: true, revision: 1 }, skills: []
  };
}
function row(): AiAgentRun {
  return { id: "run-A", ...scope(), agentCode: MARKETING_AGENT_CODE, agentRevision: 1, jobId: "job-A", snapshot: snapshot(),
    status: "queued", output: null, failureCode: null, contentPurgedAt: null, expiresAt: new Date(Date.now() + 600_000), estimatedCostNanos: 900n,
    budgetStatus: "reserved", createdAt: new Date(), imageAssetId: null } as unknown as AiAgentRun;
}
const publicRun = (r: AiAgentRun): AiCenterRunResult => ({ id: r.id, agentCode: r.agentCode, status: r.status, output: r.output, failureCode: r.failureCode });
function fixture() {
  let current = row(), trace: AiExecutionTrace | null = null, depth = 0, project = scope().projectId;
  const calls: { method: string; args: unknown[] }[] = [];
  const config = { configValue: JSON.stringify({ agents: [snapshot().agent] }), status: "active", valueType: "string", deletedAt: null };
  const tx = { scopedConfig: { findUnique: async () => config } } as unknown as Prisma.TransactionClient;
  const query = async (raw: unknown) => {
    const args = raw as { where: Record<string, unknown>; select: Record<string, boolean> };
    calls.push({ method: "locate", args: [raw] });
    assert.equal(args.select.input, undefined, "never query the original user prompt/input");
    const matches = Object.entries(args.where).every(([k, v]) => current[k as keyof AiAgentRun] === v);
    return matches ? current : null;
  };
  const store = {
    $transaction: async <T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) => { depth++; try { return await operation(tx); } finally { depth--; } },
    aiAgentRun: { findFirst: query },
    aiExecutionTrace: { findFirst: async (args: unknown) => { calls.push({ method: "trace", args: [args] }); return trace; } }
  } as unknown as MarketingModelStore;
  const driver: AiCenterRunDriver = {
    async submit(...args) { assert.equal(depth, 0); calls.push({ method: "submit", args }); return publicRun(current); },
    async read(...args) { assert.equal(depth, 0); calls.push({ method: "read", args }); return publicRun(current); }
  };
  const service = new ITradeMarketingModelService(store, driver, { async projectId() { return project; } });
  return { service, store, driver, calls, config, row: () => current, setRow: (r: AiAgentRun) => { current = r; },
    setProject: (p: string) => { project = p; }, setTrace: (t: Partial<AiExecutionTrace> | null) => { trace = t as AiExecutionTrace | null; } };
}
async function rejected(operation: Promise<unknown>, status: number, code: string) {
  await assert.rejects(operation, (error: unknown) => {
    assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status);
    assert.deepEqual(error.getResponse(), { code, message: code });
    assert.equal(JSON.stringify(error.getResponse()).includes("sk-simulatedsecret"), false);
    return true;
  });
}

test("submit uses only the fixed AIJ Agent, preserves original idempotency key and trusted identity outside bridge transactions", async () => {
  const f = fixture(), result = await f.service.submit(scope(), input());
  assert.deepEqual(f.calls.find(c => c.method === "submit")?.args, ["member-A", "workspace-A", MARKETING_AGENT_CODE, input(), "cid-A"]);
  assert.deepEqual(result, { runId: "run-A", status: "queued", promptVersion: MARKETING_PROMPT_VERSION, modelCode: "deepseek-flash", providerCode: "deepseek" });
  const lookup = f.calls.find(c => c.method === "locate")!.args[0] as { where: object };
  assert.deepEqual(lookup.where, { id: "run-A", projectId: "project-A", workspaceId: "workspace-A", memberId: "member-A", agentCode: MARKETING_AGENT_CODE });
  await f.service.submit({ ...scope(), correlationId: undefined }, input());
});

test("strict business contract rejects prompt/model/identity overrides, invalid keys, fields and bounds before owner submission", async () => {
  for (const raw of [null, {}, { ...input(), modelCode: "attacker" }, { ...input(), agentCode: "other-agent" }, { ...input(), prompt: "override" },
    { ...input(), idempotencyKey: "short" }, { ...input(), idempotencyKey: "key/invalid" }, { ...input(), input: { ...input().input, memberId: "foreign" } },
    { ...input(), input: { ...input().input, goal: " " } }, { ...input(), input: { ...input().input, product: "x".repeat(2001) } },
    { ...input(), input: { ...input().input, countries: "a\0b" } }, { ...input(), input: { ...input().input, markets: [] } }]) {
    const f = fixture(); await rejected(f.service.submit(scope(), raw as MarketingModelInput), 400, "MODEL_INPUT_INVALID");
    assert.equal(f.calls.some(c => c.method === "submit"), false);
  }
  for (const raw of [null, {}, { ...scope(), memberId: "" }, { ...scope(), projectId: "../foreign" }, { ...scope(), ownerId: "attacker" },
    { ...scope(), correlationId: "sk-simulatedsecret\n" }]) {
    const f = fixture(); await rejected(f.service.submit(raw as MarketingModelContext, input()), 400, "MODEL_INPUT_INVALID");
    assert.equal(f.calls.some(c => c.method === "submit"), false);
  }
});

test("submission snapshots caller context and input before async work", async () => {
  const f = fixture(), context = { ...scope() }, body = { ...input(), input: { ...input().input } };
  const operation = f.service.submit(context, body);
  context.memberId = "mutated"; body.idempotencyKey = "mutated-key"; body.input.product = "mutated";
  await operation;
  assert.deepEqual(f.calls.find(c => c.method === "submit")?.args, ["member-A", "workspace-A", MARKETING_AGENT_CODE, input(), "cid-A"]);
});

test("wrong runtime project is rejected before submission or reconciliation", async () => {
  for (const method of ["submit", "read"] as const) {
    const f = fixture(); f.setProject("project-B");
    await rejected(method === "submit" ? f.service.submit(scope(), input()) : f.service.read(scope(), "run-A"), 404, "MODEL_RUN_UNAVAILABLE");
    assert.equal(f.calls.length, 0);
  }
});

test("read rejects wrong Agent, member, workspace, project and nonexistent run before invoking original read", async () => {
  for (const change of [{ agentCode: "another-agent" }, { memberId: "member-B" }, { workspaceId: "workspace-B" }, { projectId: "project-B" }, { id: "run-B" }]) {
    const f = fixture(); f.setRow({ ...f.row(), ...change });
    await rejected(f.service.read(scope(), "run-A"), 404, "MODEL_RUN_UNAVAILABLE");
    assert.equal(f.calls.some(c => c.method === "read"), false);
  }
  await rejected(fixture().service.read(scope(), "../../run-A"), 400, "MODEL_INPUT_INVALID");
});

test("fixed prompt contract is checked before submit and on stored snapshots; personal/workflow/image/JSON runs cannot enter marketing", async () => {
  for (const change of [{ instructions: "foreign prompt" }, { code: "foreign-agent" }, { outputFormat: "json" }, { skillCodes: ["another-skill"] },
    { inputFields: ["product"] }, { outputFields: ["text"] }]) {
    const f = fixture(); f.config.configValue = JSON.stringify({ agents: [{ ...snapshot().agent, ...change }] });
    await rejected(f.service.submit(scope(), input()), 503, "MODEL_UNAVAILABLE");
    assert.equal(f.calls.some(c => c.method === "submit"), false);
  }
  for (const change of [{ source: { type: "personal" } }, { skills: [{ instructions: "injected" }] }, { agent: { ...snapshot().agent, instructions: "other" } },
    { model: { ...snapshot().model, capability: "image" } }, { model: { ...snapshot().model, providerCode: "other-provider" } }]) {
    const f = fixture(); f.row().snapshot = { ...snapshot(), ...change } as unknown as Prisma.JsonValue;
    await assert.rejects(f.service.read(scope(), "run-A"));
    assert.equal(f.calls.some(c => c.method === "read"), false);
  }
});

test("read performs original permission call and pre/post scope and snapshot checks before exposing output", async () => {
  for (const change of [{ memberId: "member-B" }, { projectId: "project-B" }, { jobId: "job-B" },
    { snapshot: { ...snapshot(), provider: { ...snapshot().provider, revision: 2 } } as unknown as Prisma.JsonValue }]) {
    const f = fixture();
    f.driver.read = async (...args) => { f.calls.push({ method: "read", args }); const result = publicRun(f.row()); f.setRow({ ...f.row(), ...change }); return result; };
    await assert.rejects(f.service.read(scope(), "run-A"));
    assert.equal(f.calls.filter(c => c.method === "read").length, 1);
    assert.equal(f.calls.some(c => c.method === "trace"), false);
  }
  const f = fixture(); f.driver.read = async () => { f.setProject("project-B"); return publicRun(f.row()); };
  await rejected(f.service.read(scope(), "run-A"), 404, "MODEL_RUN_UNAVAILABLE");
});

test("a driver cannot inject a different result id or Agent into a scoped marketing run", async () => {
  for (const change of [{ id: "run-B" }, { agentCode: "foreign-agent" }]) {
    const f = fixture(); f.driver.read = async () => ({ ...publicRun(f.row()), ...change, status: "succeeded", output: "foreign output" });
    await rejected(f.service.read(scope(), "run-A"), 404, "MODEL_RUN_UNAVAILABLE");
    assert.equal(f.calls.some(c => c.method === "trace"), false);
  }
});

test("succeeded maps only plain text and scoped original Trace; credentials are masked and reserved estimate is not reported as actual cost", async () => {
  const f = fixture(); f.row().status = "succeeded"; f.row().output = "Draft sk-simulatedsecret Bearer simulated-token contact@example.test";
  f.setTrace({ id: "trace-A", status: "succeeded", promptTokens: 123, completionTokens: 40, costAmountNanos: null, costCurrency: null, costSource: "unreported" });
  const result = await f.service.read(scope(), "run-A");
  assert.deepEqual(result, { runId: "run-A", status: "succeeded", text: "Draft [CREDENTIAL] [CREDENTIAL] [EMAIL]", modelCode: "deepseek-flash",
    providerCode: "deepseek", traceId: "trace-A", promptVersion: MARKETING_PROMPT_VERSION, usage: { promptTokens: 123, completionTokens: 40 } });
  const query = f.calls.find(c => c.method === "trace")!.args[0] as { where: object; select: object };
  assert.deepEqual(query.where, { jobId: "job-A", projectId: "project-A", capabilityCode: "text.generate", modelCode: "deepseek-flash", providerCode: "deepseek" });
  assert.equal(JSON.stringify(result).includes("simulated-reference"), false);
  assert.equal(JSON.stringify(result).includes(MARKETING_INSTRUCTIONS), false);
  assert.equal("estimatedCostNanos" in result, false);
});

test("provider-reported cost preserves exact bigint and currency; absent or malformed usage is not invented", async () => {
  const f = fixture(); f.row().status = "succeeded"; f.row().output = "Draft";
  f.setTrace({ id: "trace-A", status: "succeeded", promptTokens: null, completionTokens: null, costAmountNanos: 123456789012345678n, costCurrency: "CNY", costSource: "provider_reported" });
  assert.deepEqual((await f.service.read(scope(), "run-A")).usage, { costAmountNanos: "123456789012345678", costCurrency: "CNY" });
  f.setTrace({ id: "trace-A", status: "succeeded", promptTokens: -1, completionTokens: NaN, costAmountNanos: 900n, costCurrency: "CNY", costSource: "unreported" });
  assert.equal((await f.service.read(scope(), "run-A")).usage, undefined);
  f.setTrace(null); assert.equal((await f.service.read(scope(), "run-A")).traceId, undefined);
});

test("failure and uncertain timeout never expose partial output, raw upstream errors, prompts, or costs", async () => {
  for (const status of ["failed", "unknown"]) {
    const f = fixture(); f.row().status = status; f.row().output = "sk-simulatedsecret raw partial prompt"; f.row().failureCode = "sk-simulatedsecret upstream error";
    f.setTrace({ id: "trace-A", status: "failed", promptTokens: 10, completionTokens: 1, costAmountNanos: 900n, costCurrency: "CNY", costSource: "provider_reported" });
    const result = await f.service.read(scope(), "run-A");
    assert.equal(result.status, "failed"); assert.equal(result.errorCode, status === "unknown" ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED");
    assert.equal(result.text, undefined); assert.equal(result.usage, undefined); assert.equal(JSON.stringify(result).includes("simulatedsecret"), false);
  }
});

test("permission, conflict, rate-limit, timeout and unexpected errors are sanitized for both operations", async () => {
  for (const status of [400, 401, 403, 404, 409, 410, 429, 500, 503]) {
    for (const method of ["submit", "read"] as const) {
      const f = fixture(); f.driver[method] = async () => { throw new HttpException({ key: "sk-simulatedsecret", prompt: MARKETING_INSTRUCTIONS }, status); };
      const code = ({ 400: "MODEL_INPUT_INVALID", 401: "MODEL_SESSION_REQUIRED", 403: "MODEL_ACCESS_DENIED", 404: "MODEL_RUN_UNAVAILABLE",
        409: "MODEL_CONFLICT", 410: "MODEL_CONTENT_EXPIRED", 429: "MODEL_RATE_LIMITED" } as Record<number, string>)[status] ?? "MODEL_UNAVAILABLE";
      await rejected(method === "submit" ? f.service.submit(scope(), input()) : f.service.read(scope(), "run-A"), status >= 500 ? 503 : status, code);
    }
  }
  for (const name of ["AbortError", "TimeoutError", "Error"]) {
    const f = fixture(); f.driver.read = async () => { throw Object.assign(new Error("sk-simulatedsecret"), { name }); };
    await rejected(f.service.read(scope(), "run-A"), 503, "MODEL_UNAVAILABLE");
  }
});

test("expired, purged, non-text and unknown-shape results fail closed", async () => {
  for (const change of [{ expiresAt: new Date(0) }, { contentPurgedAt: new Date() }]) {
    const f = fixture(); f.setRow({ ...f.row(), ...change });
    await rejected(f.service.read(scope(), "run-A"), 410, "MODEL_CONTENT_EXPIRED");
    assert.equal(f.calls.some(c => c.method === "read"), false);
  }
  for (const change of [{ status: "succeeded", output: { text: "wrong-format" } }, { status: "succeeded", output: " " },
    { status: "succeeded", output: "a".repeat(64001) }, { status: "invented-status" }]) {
    const f = fixture(); f.setRow({ ...f.row(), ...change }); await rejected(f.service.read(scope(), "run-A"), 503, "MODEL_UNAVAILABLE");
  }
});

test("real AIJ read reconciliation keeps unexpired pending/running jobs alive (simulated database, no provider call)", async () => {
  for (const [status, jobStatus] of [["queued", "pending"], ["running", "running"]]) {
    const f = fixture(); f.row().status = status;
    let mutations = 0, permissionChecks = 0;
    const tx = {
      aiAgentRun: { findUnique: async () => ({ jobId: "job-A" }), findUniqueOrThrow: async () => f.row(), update: async () => { mutations++; } },
      $queryRaw: async (strings: TemplateStringsArray) => strings.join("").includes("runtime_job") ? [{ status: jobStatus }] : [],
    };
    const owner = Object.assign(Object.create(AiCenterRunService.prototype) as AiCenterRunService, {
      prisma: { memberUser: { findFirst: async () => ({ id: "member-A" }) }, aiAgentRun: { findFirst: async () => f.row(), findUniqueOrThrow: async () => f.row() },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(tx) },
      workspaces: { resolve: async (_member: string, _workspace: string, permissions: string[]) => { permissionChecks++; assert.deepEqual(permissions, ["workspace.ai.read"]); } },
      plugins: { assertEnabled: async () => undefined, projectId: async () => "project-A" },
      budget: { settle: async () => { mutations++; } }
    });
    const realDriver: AiCenterRunDriver = owner; // Compile-time compatibility with the selected owner.
    const service = new ITradeMarketingModelService(f.store, realDriver, { projectId: async () => "project-A" });
    assert.equal((await service.read(scope(), "run-A")).status, status);
    assert.equal(permissionChecks, 1); assert.equal(mutations, 0);
  }
});

test("real AIJ terminal-job reconciliation preserves attempted outcome uncertainty and original budget settlement (simulated database)", async () => {
  for (const attempted of [false, true]) {
    const f = fixture(); f.row().attemptedAt = attempted ? new Date() : null;
    let settlements = 0;
    const tx = {
      aiAgentRun: { findUnique: async () => ({ jobId: "job-A" }), findUniqueOrThrow: async () => f.row(),
        update: async ({ data }: { data: Partial<AiAgentRun> }) => { Object.assign(f.row(), data); } },
      aiExecutionTrace: { findMany: async () => [] },
      $queryRaw: async (strings: TemplateStringsArray) => strings.join("").includes("runtime_job") ? [{ status: "dead" }] : [],
    };
    const owner = Object.assign(Object.create(AiCenterRunService.prototype) as AiCenterRunService, {
      prisma: { memberUser: { findFirst: async () => ({ id: "member-A" }) }, aiAgentRun: { findFirst: async () => f.row(), findUniqueOrThrow: async () => f.row() },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(tx) },
      workspaces: { resolve: async () => undefined }, plugins: { assertEnabled: async () => undefined, projectId: async () => "project-A" },
      budget: { settle: async (_tx: unknown, id: string, amount: bigint) => { assert.equal(id, "run-A"); assert.equal(amount, 0n); settlements++; } }
    });
    const service = new ITradeMarketingModelService(f.store, owner, { projectId: async () => "project-A" });
    const result = await service.read(scope(), "run-A");
    assert.equal(result.status, "failed"); assert.equal(result.errorCode, attempted ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED");
    assert.equal(f.row().status, attempted ? "unknown" : "failed"); assert.equal(settlements, attempted ? 0 : 1);
    assert.equal(f.row().estimatedCostNanos, attempted ? 900n : 0n);
  }
});

test("real AIJ admission owns duplicate idempotency and permission checks; replay queues/reserves once (simulated database)", async () => {
  const f = fixture(); let created: AiAgentRun | null = null, queues = 0, reservations = 0, permissionChecks = 0, denied = false;
  const catalog = { agents: [snapshot().agent], models: [snapshot().model], providers: [snapshot().provider], skills: [] };
  const tx = {
    $executeRaw: async () => 1, $queryRaw: async () => [{ id: "project-A" }],
    aiAgentRun: { findUnique: async () => created, create: async ({ data }: { data: Record<string, unknown> }) => {
      created = { ...row(), ...data } as AiAgentRun; f.setRow(created); return created;
    } }
  };
  const owner = Object.assign(Object.create(AiCenterRunService.prototype) as AiCenterRunService, {
    prisma: { $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(tx) },
    plugins: { projectId: async () => "project-A", assertEnabledInTransaction: async () => undefined },
    workspaces: { assertWritePermissionInTransaction: async (_tx: unknown, member: string, workspace: string, permission: string) => {
      permissionChecks++; assert.deepEqual([member, workspace, permission], ["member-A", "workspace-A", "workspace.ai.execute"]);
      if (denied) throw new HttpException("sk-simulatedsecret", 403);
    } },
    configuration: { current: async () => ({ projectId: "project-A", version: 1, catalog }), approvedBases: () => [] },
    config: { get: () => undefined },
    provider: { assertLive: () => undefined }, secrets: { configuredTrusted: async () => true },
    budget: { reserve: async () => { reservations++; return 900n; } }, jobs: { enqueueInTransaction: async () => { queues++; } }
  });
  const service = new ITradeMarketingModelService(f.store, owner, { projectId: async () => "project-A" });
  const first = await service.submit(scope(), input()), replay = await service.submit(scope(), input());
  assert.equal(first.runId, replay.runId); assert.equal(queues, 1); assert.equal(reservations, 1);
  await rejected(service.submit(scope(), { ...input(), input: { ...input().input, product: "changed" } }), 409, "MODEL_CONFLICT");
  denied = true; await rejected(service.submit(scope(), input()), 403, "MODEL_ACCESS_DENIED");
  assert.equal(queues, 1); assert.equal(reservations, 1); assert.equal(permissionChecks, 4);
});
