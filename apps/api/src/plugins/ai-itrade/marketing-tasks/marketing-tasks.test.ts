import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope, ITradeBusinessAccess } from "./business-access.port";
import { CreateMarketingTaskDto, MARKETING_TASK_OPTIONS, MarketingTaskListDto, UpdateMarketingTaskDto, marketingInput } from "./marketing-tasks.dto";
import { MarketingTasksController } from "./marketing-tasks.controller";
import type { ServerResponse } from "node:http";
import { MarketingTasksService } from "./marketing-tasks.service";

const request = { headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" }, correlationId: "test-cid" } as ClientRequest;
const draft = () => ({ enterpriseId: "enterprise-A", product: "合成工业设备", markets: ["东南亚"], countries: ["越南"], languages: ["英语", "越南语"], goal: "获取潜在客户询盘" });
const body = () => ({ enterpriseId: "enterprise-A", draft: draft(), step: 2 as const });
const briefDraft = () => ({ ...draft(), outputMode: "landing-page" as const, brief: { version: "marketing-brief/v1" as const,
  audience: "越南设备经销商", sellingPoints: "模块化配置，交付条件待确认", channels: ["wechat", "x"], conversation: [{ field: "audience", text: "越南设备经销商" }] } });
const row = (id = "record-A", revision = 1) => ({ id, enterpriseId: "enterprise-A", ownerMemberId: "trusted-member", revision,
  draft: draft(), step: 2, createdAt: new Date("2026-11-28T00:00:00Z"), updatedAt: new Date("2026-11-28T00:01:00Z"), synthetic: true });
type Call = { kind: "query" | "execute"; sql: string; values: unknown[] };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[], overrides: Partial<BusinessScope> = {}) {
  const calls: Call[] = [];
  const selections: { action: string; selection: Parameters<ITradeBusinessAccess["run"]>[2]; request: ClientRequest }[] = [];
  let committed = 0;
  const invoke = async (kind: Call["kind"], strings: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
    assert.ok("sql" in strings || Object.isFrozen(strings), "Prisma receives bound Sql or a real tagged template, never unsafe SQL");
    const call = "sql" in strings ? { kind, sql: strings.sql, values: [...strings.values] } : { kind, sql: strings.join("?"), values };
    calls.push(call);
    assert.ok(replies.length, `Unexpected ${kind}: ${call.sql}`);
    const result = replies.shift();
    if (result instanceof Error) throw result;
    return typeof result === "function" ? result(call) : result;
  };
  const tx = { $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => invoke("query", strings, ...values),
    $executeRaw: (strings: TemplateStringsArray, ...values: unknown[]) => invoke("execute", strings, ...values) } as unknown as Prisma.TransactionClient;
  const scope: BusinessScope = { tx, projectId: "trusted-project", enterpriseId: "enterprise-A", workspaceId: "trusted-workspace", memberId: "trusted-member",
    role: "user", recordVisibility: "own-or-assigned", synthetic: true, ...overrides };
  const access: ITradeBusinessAccess = { async run(req, action, selection, operation) {
    selections.push({ request: req, action, selection });
    const result = await operation(scope);
    committed++;
    return result;
  } };
  return { service: new MarketingTasksService(access), access, scope, calls, selections, committed: () => committed, unused: () => replies.length };
}

test("server options match B5; strict validation rejects body/draft authority fields, mismatch and invalid limits", () => {
  // Inspect the frozen frontend vocabulary without importing Web source into API's rootDir.
  const webSource = readFileSync(resolve(__dirname, "../../../../../web/app/ai-itrade/_components/marketing-workbench/model.ts"), "utf8");
  for (const key of Object.keys(MARKETING_TASK_OPTIONS) as (keyof typeof MARKETING_TASK_OPTIONS)[]) {
    const match = new RegExp(key + ": \\[(.*?)\\]").exec(webSource);
    assert.ok(match, key); assert.deepEqual(MARKETING_TASK_OPTIONS[key], JSON.parse("[" + match[1] + "]"));
  }
  const valid = body();
  assert.equal(marketingInput(CreateMarketingTaskDto, { ...valid, draft: { ...valid.draft, product: "  设备  " } }).draft.product, "设备");
  const bad = [null, [], {}, { ...valid, ownerMemberId: "attacker" }, { ...valid, projectId: "foreign" },
    { ...valid, actorMemberId: "attacker" }, { ...valid, assignment: ["attacker"] },
    { ...valid, draft: { ...valid.draft, ownerMemberId: "attacker" } }, { ...valid, draft: { ...valid.draft, enterpriseId: "enterprise-B" } },
    { ...valid, draft: undefined }, { ...valid, draft: null }, { ...valid, draft: [valid.draft] },
    { ...valid, draft: { ...valid.draft, product: " " } }, { ...valid, draft: { ...valid.draft, product: "x".repeat(71) } },
    ...["markets", "countries", "languages"].flatMap(field => [
      { ...valid, draft: { ...valid.draft, [field]: [] } }, { ...valid, draft: { ...valid.draft, [field]: ["unknown"] } },
      { ...valid, draft: { ...valid.draft, [field]: Array(10).fill("英语") } },
    ]), { ...valid, draft: { ...valid.draft, languages: ["英语", "英语"] } },
    { ...valid, draft: { ...valid.draft, goal: "arbitrary" } }, { ...valid, step: 0 }, { ...valid, step: 5 }, { ...valid, step: "2" }];
  for (const input of bad) assert.throws(() => marketingInput(CreateMarketingTaskDto, input), BadRequestException);
  for (const expectedRevision of [0, -1, 1.5, "1", true, 2147483647]) assert.throws(() => marketingInput(UpdateMarketingTaskDto, { ...valid, expectedRevision }), BadRequestException);
  assert.equal(marketingInput(UpdateMarketingTaskDto, { ...valid, expectedRevision: 1 }).expectedRevision, 1);
  assert.deepEqual({ ...marketingInput(MarketingTaskListDto, { enterpriseId: "enterprise-A" }) }, { enterpriseId: "enterprise-A", page: 1, pageSize: 20 });
  for (const input of [{ enterpriseId: "enterprise-A", page: 0 }, { enterpriseId: "enterprise-A", pageSize: 101 }, { enterpriseId: "enterprise-A", owner: "anyone" }]) {
    assert.throws(() => marketingInput(MarketingTaskListDto, input), BadRequestException);
  }
});

test("actual ValidationPipe forbids extra nested fields and transforms query pagination", async () => {
  const pipe = new ValidationPipe({ expectedType: CreateMarketingTaskDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  await assert.rejects(pipe.transform({ ...body(), draft: { ...draft(), actorMemberId: "attacker" } }, { type: "body" }), BadRequestException);
  const queryPipe = new ValidationPipe({ expectedType: MarketingTaskListDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  const value = await queryPipe.transform({ enterpriseId: "enterprise-A", page: "2", pageSize: "5" }, { type: "query" });
  assert.equal(value.page, 2); assert.equal(value.pageSize, 5);
});

test("brief and outputMode use original versioned JSON; old tasks remain valid and malformed optional fields reject", async () => {
  const input = { ...body(), draft: briefDraft() };
  assert.equal(marketingInput(CreateMarketingTaskDto, body()).draft.outputMode, undefined);
  assert.equal(marketingInput(CreateMarketingTaskDto, input).draft.brief?.audience, input.draft.brief.audience);
  for (const patch of [{ outputMode: null }, { outputMode: "html-script" }, { brief: null }, { brief: [] },
    { brief: { ...input.draft.brief, agentCode: "custom" } }, { brief: { ...input.draft.brief, version: "unknown" } },
    { brief: { ...input.draft.brief, channels: ["arbitrary"] } }, { brief: { ...input.draft.brief, channels: ["x", "x"] } },
    { brief: { ...input.draft.brief, audience: "x".repeat(241) } }, { brief: { ...input.draft.brief, sellingPoints: "x".repeat(601) } },
    { brief: { ...input.draft.brief, conversation: [{ role: "assistant", text: "fake" }] } },
    { brief: { ...input.draft.brief, conversation: [{ field: "audience", text: "first" }, { field: "audience", text: "duplicate" }] } }]) {
    assert.throws(() => marketingInput(CreateMarketingTaskDto, { ...input, draft: { ...input.draft, ...patch } }), BadRequestException);
  }
  const saved = { ...row("record-A", 4), draft: input.draft };
  const instance = fixture([[{ id: "record-A" }], [{ revision: 4 }], 1, 1, [saved]]);
  const result = await instance.service.update(request, "record-A", { ...input, expectedRevision: 3 });
  assert.deepEqual(result.draft, input.draft);
  assert.deepEqual(JSON.parse(instance.calls[1].values[0] as string), input.draft);
  assert.deepEqual(JSON.parse(instance.calls[2].values[2] as string), input.draft);
  assert.match(instance.calls[1].sql, /revision = \?/); assert.equal(instance.committed(), 1);
});

test("create uses three transaction writes and only server record identity/ownership; initial revision snapshot is identical", async () => {
  let generatedId = "";
  const f = fixture([1, 1, 1, (call: Call) => { generatedId = String(call.values[0]); return [row(generatedId)]; }]);
  const result = await f.service.create(request, body());
  assert.match(generatedId, /^[a-f0-9-]{36}$/);
  assert.equal(result.id, generatedId); assert.equal(result.ownerMemberId, "trusted-member");
  assert.equal(result.createdAt, "2026-11-28T00:00:00.000Z");
  assert.deepEqual(f.calls.map(call => call.kind), ["execute", "execute", "execute", "query"]);
  const [record, task, version] = f.calls;
  assert.ok(record.sql.includes("INSERT INTO ai_itrade_scoped_record"));
  assert.deepEqual(record.values, [generatedId, "trusted-project", "enterprise-A", "marketing-task:" + generatedId, draft().product,
    "urn:ai-itrade:marketing-task:" + generatedId, "trusted-member", true]);
  assert.deepEqual(task.values, [generatedId, JSON.stringify(draft()), 2, "trusted-member"]);
  assert.deepEqual(version.values, task.values);
  assert.ok(!task.sql.includes(draft().product));
  assert.equal(f.committed(), 1); assert.equal(f.unused(), 0);
  assert.deepEqual(f.selections[0], { request, action: "operate", selection: { enterpriseId: "enterprise-A", kind: "marketing-task", create: true, event: "marketing-task.create" } });
});

test("update locks ScopedRecord before conditional task update; inserts next version without changing ownership", async () => {
  const f = fixture([[{ id: "record-A" }], [{ revision: 4 }], 1, 1, [row("record-A", 4)]]);
  const result = await f.service.update(request, "record-A", { ...body(), expectedRevision: 3 });
  assert.equal(result.revision, 4);
  const [lock, update, version, title] = f.calls;
  assert.match(lock.sql, /FOR UPDATE OF r/);
  assert.match(update.sql, /WHERE record_id = \? AND revision = \? RETURNING revision/);
  assert.deepEqual(update.values, [JSON.stringify(draft()), 2, "trusted-member", "record-A", 3]);
  assert.deepEqual(version.values, ["record-A", 4, JSON.stringify(draft()), 2, "trusted-member"]);
  assert.match(version.sql, /INSERT INTO ai_itrade_marketing_task_version/);
  assert.match(title.sql, /SET title = \?, updated_at = CURRENT_TIMESTAMP/);
  assert.ok(!/SET[\s\S]*(owner_member_id|enterprise_id) =/.test(title.sql.split("WHERE")[0]));
  assert.deepEqual(f.selections[0].selection, { enterpriseId: "enterprise-A", kind: "marketing-task", recordId: "record-A", event: "marketing-task.update" });
  assert.equal(f.committed(), 1);
});

test("stale revision is 409 before version/title writes and leaves caller input unchanged", async () => {
  const f = fixture([[{ id: "record-A" }], []]);
  const input = { ...body(), expectedRevision: 3 };
  const before = structuredClone(input);
  await assert.rejects(f.service.update(request, "record-A", input), error => error instanceof ConflictException && error.getStatus() === 409);
  assert.equal(f.calls.length, 2); assert.equal(f.committed(), 0);
  assert.deepEqual(input, before);
});

test("failed version insert or unexpected rowCount rejects the transaction callback; no success result/audit", async () => {
  for (const replies of [[1, 1, new Error("version insert failed")], [1, 0]]) {
    const f = fixture(replies);
    await assert.rejects(f.service.create(request, body()));
    assert.equal(f.committed(), 0);
    assert.equal(f.calls.filter(call => call.kind === "query").length, 0);
  }
  const f = fixture([[{ id: "record-A" }], [{ revision: 2 }], 0]);
  await assert.rejects(f.service.update(request, "record-A", { ...body(), expectedRevision: 1 }), ServiceUnavailableException);
  assert.equal(f.committed(), 0);
});

test("list computes count/page in one SQL; user is always owner-or-assigned with trusted project/enterprise/member params", async () => {
  const f = fixture([{ total: 0, items: [] }].map(value => [value]), { role: "user", recordVisibility: "enterprise" });
  const result = await f.service.list(request, { enterpriseId: "enterprise-A", page: "7", pageSize: "5" });
  assert.deepEqual(result, { items: [], total: 0, page: 7, pageSize: 5 });
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.match(call.sql, /WITH visible AS/); assert.match(call.sql, /count\(\*\)::int FROM visible/);
  assert.match(call.sql, /r.owner_member_id = \? OR EXISTS/);
  assert.match(call.sql, /a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.member_id = \?/);
  assert.deepEqual(call.values, ["trusted-project", "enterprise-A", false, "trusted-member", "trusted-member", 5, 30]);
  for (const role of ["admin", "operator"] as const) {
    const wide = fixture([[{ total: 1, items: [row()] }]], { role, recordVisibility: "enterprise" });
    assert.equal((await wide.service.list(request, { enterpriseId: "enterprise-A" })).items[0].ownerMemberId, "trusted-member");
    assert.equal(wide.calls[0].values[2], true);
  }
});

test("detail and versions include recordId in gate; scoped SQL precedes snapshot access", async () => {
  const detail = fixture([[row()]]);
  await detail.service.detail(request, "record-A", { enterpriseId: "enterprise-A" });
  assert.equal(detail.selections[0].selection.recordId, "record-A");
  assert.equal(detail.selections[0].action, "view");
  assert.deepEqual(detail.calls[0].values, ["record-A", "trusted-project", "enterprise-A", false, "trusted-member", "trusted-member"]);
  const versions = fixture([[row()], [{ revision: 1, draft: draft(), step: 2, actorMemberId: "trusted-member", createdAt: new Date("2026-11-28T00:00:00Z") }]]);
  const result = await versions.service.versions(request, "record-A", { enterpriseId: "enterprise-A" });
  assert.equal(result[0].createdAt, "2026-11-28T00:00:00.000Z");
  assert.equal(versions.selections[0].selection.recordId, "record-A");
  assert.match(versions.calls[0].sql, /JOIN ai_itrade_marketing_task/);
  assert.match(versions.calls[1].sql, /WHERE v.record_id = \? ORDER BY v.revision DESC/);
});

test("invalid direct service requests never enter the gate or execute SQL", async () => {
  const f = fixture([]);
  assert.throws(() => f.service.create(request, { ...body(), projectId: "foreign" }), BadRequestException);
  assert.throws(() => f.service.detail(request, "bad/id", { enterpriseId: "enterprise-A" }), BadRequestException);
  assert.throws(() => f.service.update(request, "record-A", { ...body(), draft: { ...draft(), enterpriseId: "B" }, expectedRevision: 1 }), BadRequestException);
  assert.equal(f.calls.length, 0); assert.equal(f.selections.length, 0);
});

test("export uses independent export gate and does not resolve until gate audit/commit resolves; audit failure rejects", async () => {
  const f = fixture([[row()]]);
  let release!: () => void;
  const commit = new Promise<void>(resolve => { release = resolve; });
  let callbackFinished = false;
  const gate: ITradeBusinessAccess = { async run(req, action, selection, operation) {
    assert.equal(req, request); assert.equal(action, "export");
    assert.equal(selection.recordId, "record-A"); assert.equal(selection.event, "marketing-task.export");
    const result = await operation(f.scope); callbackFinished = true;
    await commit;
    return result;
  } };
  let resolved = false;
  const pending = new MarketingTasksService(gate).exportSnapshot(request, "record-A", { enterpriseId: "enterprise-A" }).then(value => { resolved = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(callbackFinished, true); assert.equal(resolved, false);
  release();
  const result = await pending;
  assert.equal(result.format, "ai-itrade-marketing-task/v1"); assert.equal(result.task.revision, 1);
  const failedGate: ITradeBusinessAccess = { async run(_req, _action, _selection, operation) { await operation(fixture([[row()]]).scope); throw new ServiceUnavailableException(); } };
  await assert.rejects(new MarketingTasksService(failedGate).exportSnapshot(request, "record-A", { enterpriseId: "enterprise-A" }), ServiceUnavailableException);
});

test("controller reuses exact browser Origin and cross-site rejection before either mutation", async () => {
  const called: string[] = [];
  const tasks = { create() { called.push("create"); }, update() { called.push("update"); } } as unknown as MarketingTasksService;
  const controller = new MarketingTasksController(tasks, new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  for (const headers of [{}, { origin: "http://localhost:3655" }, { origin: "http://127.0.0.1:3655", "sec-fetch-site": "cross-site" }]) {
    const req = { headers } as ClientRequest;
    assert.throws(() => controller.create(req, body()), ForbiddenException);
    assert.throws(() => controller.update(req, "record-A", { ...body(), expectedRevision: 1 }), ForbiddenException);
  }
  assert.deepEqual(called, []);
  controller.create(request, body()); controller.update(request, "record-A", { ...body(), expectedRevision: 1 });
  assert.deepEqual(called, ["create", "update"]);
});

test("export attachment headers are issued only after successful authorized export", async () => {
  const headers: unknown[][] = [];
  const response = { setHeader: (...args: unknown[]) => headers.push(args) } as unknown as ServerResponse;
  const make = (operation: () => Promise<unknown>) => new MarketingTasksController({ exportSnapshot: operation } as unknown as MarketingTasksService, new ConfigService());
  const snapshot = { format: "ai-itrade-marketing-task/v1" };
  await assert.rejects(make(async () => { throw new ForbiddenException(); }).exportSnapshot(request, "record-A", {}, response), ForbiddenException);
  assert.equal(headers.length, 0);
  assert.equal(await make(async () => snapshot).exportSnapshot(request, "record-A", {}, response), snapshot);
  assert.deepEqual(headers, [["Content-Disposition", "attachment; filename=\"marketing-task.json\""]]);
});
