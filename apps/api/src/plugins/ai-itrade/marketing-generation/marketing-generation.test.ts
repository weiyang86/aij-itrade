import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { ServerResponse } from "node:http";
import type { BusinessScope, ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { MarketingEnterpriseQueryDto, marketingInput } from "../marketing-tasks/marketing-tasks.dto";
import { SaveMarketingResultDto, SubmitMarketingGenerationDto } from "./marketing-generation.dto";
import { MarketingGenerationController } from "./marketing-generation.controller";
import { MarketingGenerationService } from "./marketing-generation.service";
import { MARKETING_PROMPT_VERSION, type MarketingModelPort, type MarketingModelResult } from "./model.port";

const request = { headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" }, correlationId: "test-cid" } as ClientRequest;
const draft = { enterpriseId: "enterprise-A", product: "合成设备", markets: ["东南亚"], countries: ["越南"], languages: ["英语"], goal: "获取潜在客户询盘" };
const source = (revision = 3) => ({ revision, draft });
const input = () => ({ enterpriseId: "enterprise-A", expectedSourceRevision: 3, requestKey: "unique-user-request-0001", language: "英语" });
const key = createHash("sha256").update(JSON.stringify(["project-A", "enterprise-A", "record-A", "member-A", 3, input().requestKey])).digest("hex");
const stored = (patch: Record<string, unknown> = {}) => ({ id: "generation-A", recordId: "record-A", enterpriseId: "enterprise-A", sourceRevision: 3,
  sourceIsCurrent: true, language: "英语", status: "queued", resultRevision: 0, requesterMemberId: "member-A", workspaceId: "workspace-A", idempotencyKey: key,
  runId: null, promptVersion: MARKETING_PROMPT_VERSION, errorCode: null, createdAt: new Date("2026-11-28T00:00:00Z"), updatedAt: new Date("2026-11-28T00:00:00Z"), ...patch });
const generated = () => stored({ runId: "run-A", status: "succeeded", resultRevision: 1 });
const version = (revision = 1, text = "Generated safe copy", origin = "generated") => ({ revision, text, origin, actorMemberId: "member-A",
  runId: "run-A", promptVersion: MARKETING_PROMPT_VERSION, createdAt: new Date("2026-11-28T00:00:00Z") });
type Call = { kind: string; sql: string; values: unknown[]; gate: number };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[], options: { before?: (gate: number) => void; after?: (gate: number) => void | Promise<void>; scope?: Partial<BusinessScope>; result?: MarketingModelResult; model?: Partial<MarketingModelPort> } = {}) {
  const calls: Call[] = [], selections: { action: string; selection: Parameters<ITradeBusinessAccess["run"]>[2] }[] = [];
  let gate = 0, active = false, committed = 0;
  const invoke = async (kind: string, strings: TemplateStringsArray, ...values: unknown[]) => {
    assert.equal(active, true); assert.ok(Object.isFrozen(strings));
    const call = { kind, sql: strings.join("?"), values, gate }; calls.push(call);
    assert.ok(replies.length, "Unexpected SQL: " + call.sql);
    const reply = replies.shift(); if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(call) : reply;
  };
  const scope: BusinessScope = { tx: { $queryRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("query", s, ...v),
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("execute", s, ...v) } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true, ...options.scope };
  const access: ITradeBusinessAccess = { async run(req, action, selection, operation) {
    assert.equal(req, request); gate++; selections.push({ action, selection });
    options.before?.(gate); active = true;
    try { const value = await operation(scope); await options.after?.(gate); committed++; return value; }
    finally { active = false; }
  } };
  const modelCalls: { method: string; args: unknown[] }[] = [];
  const result: MarketingModelResult = options.result ?? { runId: "run-A", status: "succeeded", text: "Generated safe copy", promptVersion: MARKETING_PROMPT_VERSION,
    usage: { promptTokens: 10, completionTokens: 15, costAmountNanos: "123", costCurrency: "USD" } };
  const model: MarketingModelPort = {
    async submit(...args) { assert.equal(active, false, "No model IO while gate transaction holds locks"); assert.ok(committed >= 1); modelCalls.push({ method: "submit", args }); return options.model?.submit ? options.model.submit(...args) : result; },
    async read(...args) { assert.equal(active, false); modelCalls.push({ method: "read", args }); return options.model?.read ? options.model.read(...args) : result; },
  };
  return { service: new MarketingGenerationService(access, model), calls, selections, modelCalls, scope, unused: () => replies.length, committed: () => committed };
}
const submitPrepare = () => [[source()], 1, [{ id: "generation-A" }], [stored()]];
const settleSuccess = () => [[stored()], [source()], 1, 1, [generated()], [version()]];

test("new saved brief reaches original fixed copy input; incomplete and oversize input reject before write/model", async () => {
  const brief = { version: "marketing-brief/v1" as const, audience: "设备经销商", sellingPoints: "模块化配置", channels: ["wechat"], conversation: [] };
  const saved = { revision: 3, draft: { ...draft, outputMode: "content" as const, brief } };
  const instance = fixture([[saved], ...submitPrepare().slice(1), [stored()], [saved], ...settleSuccess().slice(2)]);
  await instance.service.submit(request, "record-A", input());
  const modelInput = instance.modelCalls[0].args[1] as { input: { goal: string } };
  assert.deepEqual(JSON.parse(modelInput.input.goal), { goal: draft.goal, audience: brief.audience, sellingPoints: brief.sellingPoints, channels: brief.channels, outputMode: "content" });
  for (const invalidBrief of [{ ...brief, audience: "" }, { ...brief, channels: [] }, { ...brief, sellingPoints: "\u0001".repeat(600), audience: "\u0001".repeat(240) }]) {
    const rejected = fixture([[{ ...saved, draft: { ...saved.draft, brief: invalidBrief } }]]);
    await assert.rejects(rejected.service.submit(request, "record-A", input()), BadRequestException);
    assert.equal(rejected.calls.length, 1); assert.equal(rejected.modelCalls.length, 0); assert.equal(rejected.committed(), 0);
  }
});

test("unknown upstream outcome remains an explicit projection of the original AI owner", async () => {
  const f = fixture([...submitPrepare(), [stored()], [source()], 1,
    [stored({ runId: "run-A", status: "failed", errorCode: "MODEL_FAILED", outcomeUncertain: true })], []],
    { result: { runId: "run-A", status: "failed", errorCode: "MODEL_OUTCOME_UNKNOWN", promptVersion: MARKETING_PROMPT_VERSION } });
  const result = await f.service.submit(request, "record-A", input());
  assert.equal(result.generation.outcomeUncertain, true); assert.equal(result.versions.length, 0);
  assert.ok(f.calls.some(call => /LEFT JOIN ai_agent_run ar/.test(call.sql)));
  assert.equal(f.modelCalls.length, 1, "No new provider execution is triggered by an uncertain outcome");
});

test("original model permission/conflict/budget rejection keeps its status and redacts the message", async () => {
  for (const status of [401, 403, 409, 410, 429]) {
    const f = fixture(submitPrepare(), { model: { submit: async () => { throw new HttpException("sk-simulated-private-model-error", status); } } });
    await assert.rejects(f.service.submit(request, "record-A", input()), error => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status);
      assert.equal(JSON.stringify(error.getResponse()).includes("sk-simulated"), false); return true;
    });
    assert.equal(f.committed(), 1); assert.equal(f.modelCalls.length, 1);
    assert.equal(f.selections.length, 1, "No business result is published after model permission rejection");
  }
});

test("strict DTO rejects caller authority, model body/run and unsupported saved revisions", async () => {
  const pipe = new ValidationPipe({ expectedType: SubmitMarketingGenerationDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  for (const patch of [{ runId: "foreign" }, { text: "forged" }, { ownerMemberId: "foreign" }, { workspaceId: "foreign" }, { projectId: "foreign" },
    { expectedSourceRevision: "3" }, { expectedSourceRevision: 0 }, { language: "unlisted" }, { requestKey: "short" }]) {
    assert.throws(() => marketingInput(SubmitMarketingGenerationDto, { ...input(), ...patch }), BadRequestException);
    await assert.rejects(pipe.transform({ ...input(), ...patch }, { type: "body" }), BadRequestException);
  }
  for (const text of ["", "  ", "x".repeat(20001), 42]) assert.throws(() => marketingInput(SaveMarketingResultDto, { enterpriseId: "enterprise-A", expectedResultRevision: 1, text }), BadRequestException);
  assert.throws(() => marketingInput(MarketingEnterpriseQueryDto, { enterpriseId: "enterprise-A", runId: "foreign" }), BadRequestException);
});

test("saved source drives model input; request/audit commit precedes model; settled result uses second gate and immutable version", async () => {
  const f = fixture([...submitPrepare(), ...settleSuccess()]);
  const result = await f.service.submit(request, "record-A", input());
  assert.equal(f.unused(), 0); assert.equal(f.committed(), 2);
  assert.equal(result.versions[0].text, "Generated safe copy"); assert.equal(result.generation.resultRevision, 1);
  assert.ok(!JSON.stringify(result).includes(key)); assert.ok(!JSON.stringify(result).includes("promptTokens"));
  assert.deepEqual(f.modelCalls, [{ method: "submit", args: [{ projectId: "project-A", workspaceId: "workspace-A", memberId: "member-A", correlationId: "test-cid" },
    { idempotencyKey: key, input: { product: draft.product, markets: "东南亚", countries: "越南", language: "英语", goal: draft.goal } }] }]);
  assert.deepEqual(f.selections.map(v => [v.action, v.selection.event, v.selection.recordId]), [
    ["operate", "marketing-task.generation-request", "record-A"], ["operate", "marketing-task.generation-settle", "record-A"],
  ]);
  assert.match(f.calls[1].sql, /ON CONFLICT \(idempotency_key\) DO NOTHING/);
  assert.ok(f.calls[1].values.includes(key));
  assert.match(f.calls[6].sql, /ai_run_id IS NULL OR ai_run_id =/);
  assert.match(f.calls[7].sql, /INSERT INTO ai_itrade_marketing_result_version/);
  assert.deepEqual(f.calls[7].values, ["generation-A", 1, "Generated safe copy", "generated", "member-A", "run-A", MARKETING_PROMPT_VERSION]);
});

test("duplicate completed submit reuses stable key and durable result without model IO", async () => {
  const f = fixture([[source()], 0, [{ id: "generation-A" }], [generated()], [generated()], [version()]]);
  const result = await f.service.submit(request, "record-A", input());
  assert.equal(result.generation.id, "generation-A"); assert.equal(f.modelCalls.length, 0);
  assert.ok(f.calls[1].values.includes(key));
  assert.equal(f.selections[1].action, "view");
  const conflict = fixture([[source()], 0, [{ id: "generation-A" }], [stored({ language: "越南语" })]]);
  await assert.rejects(conflict.service.submit(request, "record-A", input()), ConflictException);
  assert.equal(conflict.modelCalls.length, 0);
});

test("source revision/language mismatch rejects before insert and model", async () => {
  for (const body of [{ ...input(), expectedSourceRevision: 2 }, { ...input(), language: "越南语" }]) {
    const f = fixture([[source()]]);
    await assert.rejects(f.service.submit(request, "record-A", body), body.language === "英语" ? ConflictException : BadRequestException);
    assert.equal(f.modelCalls.length, 0); assert.equal(f.calls.length, 1);
  }
});

test("request audit failure does not call model; settled audit failure emits no returned text", async () => {
  const prepare = fixture(submitPrepare(), { after() { throw new ServiceUnavailableException("audit failed"); } });
  await assert.rejects(prepare.service.submit(request, "record-A", input()), ServiceUnavailableException);
  assert.equal(prepare.modelCalls.length, 0);
  const settle = fixture([...submitPrepare(), ...settleSuccess()], { after(gate) { if (gate === 2) throw new ServiceUnavailableException("audit failed"); } });
  await assert.rejects(settle.service.submit(request, "record-A", input()), ServiceUnavailableException);
  assert.equal(settle.modelCalls.length, 1); assert.equal(settle.committed(), 1);
});

test("revoked or disabled actor after model completion cannot write business results", async () => {
  const f = fixture(submitPrepare(), { before(gate) { if (gate === 2) throw new ForbiddenException(); } });
  await assert.rejects(f.service.submit(request, "record-A", input()), ForbiddenException);
  assert.equal(f.modelCalls.length, 1); assert.equal(f.calls.length, 4); // original model fact remains outside business transaction
});

test("source edit, requester substitution and bound run race reject before result writes", async () => {
  for (const replies of [[[stored()], [source(4)]], [[stored({ requesterMemberId: "other" })]], [[stored({ runId: "run-other" })]]]) {
    const f = fixture([...submitPrepare(), ...replies]);
    await assert.rejects(f.service.submit(request, "record-A", input()), ConflictException);
    assert.equal(f.calls.filter(v => v.gate === 2 && v.kind === "execute").length, 0);
  }
  const scope = fixture(submitPrepare(), { before(gate) { if (gate === 2) scope.scope.workspaceId = "other-workspace"; } });
  await assert.rejects(scope.service.submit(request, "record-A", input()), ConflictException);
});

test("queued result creates no version; recovery reads only server-bound run, and no client run accepted", async () => {
  const queued = fixture([...submitPrepare(), [stored()], [source()], 1, [stored({ runId: "run-A" })], []],
    { result: { runId: "run-A", status: "queued", promptVersion: MARKETING_PROMPT_VERSION } });
  assert.equal((await queued.service.submit(request, "record-A", input())).versions.length, 0);
  assert.equal(queued.calls.filter(v => /INSERT INTO ai_itrade_marketing_result_version/.test(v.sql)).length, 0);
  const resume = fixture([[stored({ runId: "run-A" })], [source()], [stored({ runId: "run-A" })], [source()], 1, 1, [generated()], [version()]]);
  await resume.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A" });
  assert.deepEqual(resume.modelCalls.map(v => [v.method, v.args[1]]), [["read", "run-A"]]);
  await assert.rejects(resume.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A", runId: "run-forged" }), BadRequestException);
});

test("restored queued business projection reads its already completed run once and terminal rereads never submit or reserve again", async () => {
  const bound = () => stored({ runId: "run-A" });
  const recover = fixture([[bound()], [source()], [bound()], [source()], 1, 1, [generated()], [version()]]);
  const result = await recover.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A" });
  assert.equal(result.generation.id, "generation-A"); assert.equal(result.generation.status, "succeeded");
  assert.equal(result.versions.length, 1); assert.equal(result.versions[0].text, "Generated safe copy");
  assert.deepEqual(recover.modelCalls.map(call => [call.method, call.args[1]]), [["read", "run-A"]]);
  assert.equal(recover.calls.filter(call => /INSERT INTO ai_itrade_marketing_result_version/.test(call.sql)).length, 1);
  assert.equal(recover.calls.some(call => /INSERT INTO ai_itrade_marketing_generation/.test(call.sql)), false);
  assert.equal(recover.unused(), 0);
  for (const terminal of [generated(), stored({ runId: "run-A", status: "failed", errorCode: "MODEL_FAILED", outcomeUncertain: true })]) {
    const reread = fixture([[terminal], [source()], [terminal], terminal.status === "succeeded" ? [version()] : []]);
    const saved = await reread.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A" });
    assert.equal(saved.generation.status, terminal.status); assert.equal(reread.modelCalls.length, 0);
    assert.equal(reread.calls.some(call => call.kind === "execute"), false); assert.equal(reread.unused(), 0);
  }
});

test("uncertain submit keeps durable request; recovery uses original key; raw provider errors are sanitized", async () => {
  const f = fixture(submitPrepare(), { model: { async submit() { throw new Error("SECRET_PROVIDER_BODY"); } } });
  await assert.rejects(f.service.submit(request, "record-A", input()), error => error instanceof ServiceUnavailableException && !JSON.stringify(error.getResponse()).includes("SECRET_PROVIDER_BODY"));
  assert.equal(f.committed(), 1);
  const recover = fixture([[stored()], [source()], ...settleSuccess()]);
  await recover.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A" });
  assert.equal((recover.modelCalls[0].args[1] as { idempotencyKey: string }).idempotencyKey, key);
});

test("concurrent completed settlement does not append a second initial result; late queued poll cannot regress running", async () => {
  const completed = fixture([...submitPrepare(), [generated()], [source()], [generated()], [version()]]);
  await completed.service.submit(request, "record-A", input());
  assert.equal(completed.calls.filter(v => v.gate === 2 && v.kind === "execute").length, 0);
  const running = () => stored({ runId: "run-A", status: "running" });
  const poll = fixture([[running()], [source()], [running()], [source()], 1, [running()], []],
    { result: { runId: "run-A", status: "queued", promptVersion: MARKETING_PROMPT_VERSION } });
  const result = await poll.service.refresh(request, "record-A", "generation-A", { enterpriseId: "enterprise-A" });
  assert.equal(result.generation.status, "running"); assert.ok(poll.calls.find(v => v.kind === "execute")?.values.includes("running"));
});

test("failed model has fixed failure code with no output/version; invalid model output never writes", async () => {
  const f = fixture([...submitPrepare(), [stored()], [source()], 1, [stored({ runId: "run-A", status: "failed", errorCode: "MODEL_FAILED" })], []],
    { result: { runId: "run-A", status: "failed", text: "must not persist", errorCode: "SECRET_MODEL_ERROR", promptVersion: MARKETING_PROMPT_VERSION } });
  const result = await f.service.submit(request, "record-A", input());
  assert.equal(result.generation.errorCode, "MODEL_FAILED"); assert.deepEqual(result.versions, []);
  assert.ok(f.calls.every(v => !v.values.includes("must not persist") && !v.values.includes("SECRET_MODEL_ERROR")));
  for (const patch of [{ runId: "bad/id" }, { promptVersion: "wrong" }, { text: "" }, { text: "x".repeat(20001) }]) {
    const bad = fixture(submitPrepare(), { result: { runId: "run-A", status: "succeeded", text: "copy", promptVersion: MARKETING_PROMPT_VERSION, ...patch } });
    await assert.rejects(bad.service.submit(request, "record-A", input()), ServiceUnavailableException);
    assert.equal(bad.selections.length, 1);
  }
});

test("editing appends version bound to source and run; conflicting revision is rejected without changing immutable history", async () => {
  const f = fixture([[generated()], [source()], 1, 1, [stored({ ...generated(), resultRevision: 2 })], [version(2, "Edited copy", "edited"), version()]]);
  const result = await f.service.saveResult(request, "record-A", "generation-A", { enterpriseId: "enterprise-A", expectedResultRevision: 1, text: " Edited copy " });
  assert.equal(result.generation.resultRevision, 2);
  assert.deepEqual(f.calls[2].values, ["generation-A", 2, "Edited copy", "edited", "member-A", "run-A", MARKETING_PROMPT_VERSION]);
  assert.ok(f.calls.every(v => !/UPDATE ai_itrade_marketing_result_version/.test(v.sql)));
  for (const row of [stored({ ...generated(), resultRevision: 2 }), stored({ ...generated(), requesterMemberId: "other" })]) {
    const conflict = fixture([[row], [source()]]);
    await assert.rejects(conflict.service.saveResult(request, "record-A", "generation-A", { enterpriseId: "enterprise-A", expectedResultRevision: 1, text: "Edited" }), ConflictException);
    assert.equal(conflict.calls.filter(v => v.kind === "execute").length, 0);
  }
});

test("detail/list SQL applies trusted user scope and only exposes projected fields", async () => {
  const f = fixture([[source()], [{ total: 1, items: [stored()] }]]);
  const page = await f.service.list(request, "record-A", { enterpriseId: "enterprise-A" });
  assert.equal(page.items[0].requestedByCurrentMember, true); assert.ok(!("requesterMemberId" in page.items[0]));
  for (const call of f.calls) {
    assert.match(call.sql, /r.owner_member_id = \? OR EXISTS/); assert.match(call.sql, /a.enterprise_id = r.enterprise_id AND a.member_id = \?/);
    assert.ok(call.values.includes("project-A")); assert.ok(call.values.includes(false)); assert.ok(call.values.includes("member-A"));
  }
  const missing = fixture([[]]);
  await assert.rejects(missing.service.detail(request, "record-A", "forged", { enterpriseId: "enterprise-A" }));
  assert.equal(missing.calls.length, 1);
});

test("exact selected version export uses export gate and audit must finish before payload resolves", async () => {
  let release!: () => void, resolved = false;
  const audit = new Promise<void>(resolve => { release = resolve; });
  const f = fixture([[generated()], [version()], [source()]], { after: () => audit });
  const pending = f.service.exportVersion(request, "record-A", "generation-A", "1", { enterpriseId: "enterprise-A" }).then(value => { resolved = true; return value; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(resolved, false); release();
  const value = await pending;
  assert.equal(value.version.revision, 1); assert.equal(value.source.revision, 3);
  assert.deepEqual(f.selections[0], { action: "export", selection: { enterpriseId: "enterprise-A", recordId: "record-A", kind: "marketing-task", event: "marketing-task.result-export" } });
  assert.ok(f.calls[1].values.includes(1)); assert.equal(f.modelCalls.length, 0);
  const failed = fixture([[generated()], [version()], [source()]], { after() { throw new ServiceUnavailableException(); } });
  await assert.rejects(failed.service.exportVersion(request, "record-A", "generation-A", "1", { enterpriseId: "enterprise-A" }), ServiceUnavailableException);
  for (const rev of ["0", "-1", "1.5", "01", "2147483647", "bad"]) assert.throws(() => f.service.exportVersion(request, "record-A", "generation-A", rev, { enterpriseId: "enterprise-A" }), BadRequestException);
});

test("controller rejects wrong Origin/cross-site before every mutation", () => {
  const calls: string[] = [];
  const service = Object.fromEntries(["submit", "refresh", "saveResult"].map(method => [method, () => calls.push(method)])) as unknown as MarketingGenerationService;
  const controller = new MarketingGenerationController(service, new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  for (const headers of [{}, { origin: "http://localhost:3655" }, { origin: "http://127.0.0.1:3655", "sec-fetch-site": "cross-site" }]) {
    const req = { headers } as ClientRequest;
    assert.throws(() => controller.submit(req, "record-A", input()), ForbiddenException);
    assert.throws(() => controller.refresh(req, "record-A", "generation-A", {}), ForbiddenException);
    assert.throws(() => controller.saveResult(req, "record-A", "generation-A", {}), ForbiddenException);
  }
  assert.deepEqual(calls, []);
});

test("export download header appears only after original authorization and audit commit", async () => {
  const headers: unknown[] = [], response = { setHeader: (...args: unknown[]) => headers.push(args) } as unknown as ServerResponse;
  let release!: () => void;
  const commit = new Promise<void>(resolve => { release = resolve; });
  const value = { synthetic: true };
  const service = { exportVersion: async () => { await commit; return value; } } as unknown as MarketingGenerationService;
  const controller = new MarketingGenerationController(service, new ConfigService({}));
  const pending = controller.exportVersion(request, "record-A", "generation-A", "1", {}, response);
  await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(headers, []);
  release(); assert.equal(await pending, value); assert.equal(headers.length, 1);
  headers.length = 0;
  const denied = new MarketingGenerationController({ exportVersion: async () => { throw new ForbiddenException(); } } as unknown as MarketingGenerationService, new ConfigService({}));
  await assert.rejects(denied.exportVersion(request, "record-A", "generation-A", "1", {}, response), ForbiddenException);
  assert.deepEqual(headers, []);
});
