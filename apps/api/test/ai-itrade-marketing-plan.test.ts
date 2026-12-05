import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../src/client-auth/client-auth.security";
import type { BusinessScope, ITradeBusinessAccess } from "../src/plugins/ai-itrade/marketing-tasks/business-access.port";
import { marketingInput } from "../src/plugins/ai-itrade/marketing-tasks/marketing-tasks.dto";
import { SubmitMarketingPlanDto } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.dto";
import { MarketingPlanService } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.service";
import { MarketingPlanController } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.controller";
import { MarketingPlanRepository, type MarketingPlanStore, type PlanTaskVersion } from "../src/plugins/ai-itrade/marketing-plan/repository";
import { parseMarketingPlanOutput, PlanContentError, sha256, validatePlanContent } from "../src/plugins/ai-itrade/marketing-plan/plan-content";
import type { MarketingPlanModelInput, MarketingPlanModelPort, MarketingPlanModelResult, MarketingPlanSourcePort } from "../src/plugins/ai-itrade/marketing-plan/ports";
import { MARKETING_PLAN_PROMPT_VERSION, type PlanContent, type ResolvedPlanSource, type StoredPlan, type StoredPlanVersion } from "../src/plugins/ai-itrade/marketing-plan/types";
import { sourceBinding } from "../src/plugins/ai-itrade/marketing-plan/source-binding";
import { MARKETING_PLAN_DETAIL_SAMPLE, MARKETING_PLAN_PAGE_SAMPLE, MARKETING_PLAN_SOURCES_SAMPLE } from "../src/plugins/ai-itrade/marketing-plan/contract-sample";

// All runtime/store fixtures below are deterministic SIMULATION ONLY. No provider, DB or HTTP acceptance claim.
const ids = { project: "10000000-0000-4000-8000-000000000001", enterprise: "10000000-0000-4000-8000-000000000002",
  workspace: "10000000-0000-4000-8000-000000000003", record: "10000000-0000-4000-8000-000000000004", member: "10000000-0000-4000-8000-000000000005",
  run: "10000000-0000-4000-8000-000000000006", trace: "10000000-0000-4000-8000-000000000007" };
const source = (documentId = "csource000000000000000001", content = "模块化设备适用于展会。😀资料") : ResolvedPlanSource => ({ kind: "private", documentId, sourceRevision: 2,
  title: "合成资料", content, contentSha256: sha256(content), authorMemberId: ids.member, pages: [] });
const content = (s = source()): PlanContent => ({ observations: [{ text: "资料提到模块化设备。", sourceId: s.documentId, sourceRevision: s.sourceRevision,
  quote: s.content.slice(0, 5), start: 0, end: 5 }], toVerify: ["核实需求。"], audienceHypotheses: ["待验证：经销商。"], contentThemes: ["设备介绍"], nextSteps: ["人工核实。"] });
const modelContent = (s = source()) => ({ ...content(s), observations: content(s).observations.map(({ start: _start, end: _end, ...o }) => ({ ...o, occurrence: 1 })) });
const submitInput = () => ({ enterpriseId: ids.enterprise, expectedSourceRevision: 3,
  sources: [{ kind: "private" as const, documentId: source().documentId, sourceRevision: 2 }], requestKey: "simulated-request-key-001" });
const q = () => ({ enterpriseId: ids.enterprise });
function fixture() {
  const req = { client: { id: ids.member }, clientClaims: { sub: ids.member, sessionId: "original-live-session", tokenVersion: 4 },
    correlationId: "simulation-cid", headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" } } as ClientRequest;
  const task: PlanTaskVersion = { revision: 3, currentRevision: 3, draft: { enterpriseId: ids.enterprise, product: "合成设备",
    markets: ["东南亚"], countries: ["越南"], languages: ["英语"], goal: "获取潜在客户询盘" } };
  const state = { plans: [] as StoredPlan[], versions: [] as (StoredPlanVersion & { planId: string })[] };
  const calls = { events: [] as string[], model: [] as { method: "submit" | "read"; key: string; runId?: string }[], sources: [] as string[], audit: [] as string[] };
  const flags = { active: false, gates: 0, failAuditAt: 0, denyGateAt: 0, sourceDenied: false, conflictUpdate: false, canOperate: true, canExport: true, canExecute: true };
  const sources = [source()];
  const modelInputs: MarketingPlanModelInput[] = [];
  let result: MarketingPlanModelResult = { runId: ids.run, traceId: ids.trace, promptVersion: MARKETING_PLAN_PROMPT_VERSION, status: "succeeded", text: JSON.stringify(modelContent()) };
  let network: (() => void | Promise<void>) | undefined;
  const check = () => assert.equal(flags.active, true, "Persistence/source work stays inside the original transaction");
  const store: MarketingPlanStore = {
    async task(_scope, recordId, revision) { check(); assert.equal(recordId, ids.record); if (revision && revision !== task.revision) throw new NotFoundException(); return structuredClone(task); },
    async insert(_scope, row) { check(); if (!state.plans.some(p => p.requestIdentity === row.requestIdentity)) state.plans.push(structuredClone(row)); },
    async byIdentity(_scope, _recordId, identity) { check(); const row = state.plans.find(p => p.requestIdentity === identity); assert.ok(row); return structuredClone(row); },
    async read(_scope, recordId, planId) { check(); const row = state.plans.find(p => p.id === planId && p.recordId === recordId); if (!row) throw new NotFoundException(); return structuredClone(row); },
    async list(_scope, _recordId, page, pageSize) { check(); return { items: structuredClone(state.plans.slice((page-1)*pageSize, page*pageSize)), total: state.plans.length }; },
    async versions(_scope, row, revision) { check(); return structuredClone(state.versions.filter(v => v.planId === row.id && (!revision || v.revision === revision)).sort((a,b) => b.revision-a.revision)); },
    async update(_scope, old, updated) { check(); const index = state.plans.findIndex(p => p.id === old.id && p.resultRevision === old.resultRevision && p.status === old.status);
      if (flags.conflictUpdate || index < 0) throw new ConflictException(); state.plans[index] = structuredClone(updated); },
    async append(_scope, row, v) { check(); assert.ok(!state.versions.some(old => old.planId === row.id && old.revision === v.revision)); state.versions.push({ ...structuredClone(v), planId: row.id }); },
  };
  const scope: BusinessScope = { tx: {} as Prisma.TransactionClient, projectId: ids.project, enterpriseId: ids.enterprise, workspaceId: ids.workspace,
    memberId: ids.member, role: "user", recordVisibility: "own-or-assigned", synthetic: true };
  const access: ITradeBusinessAccess = { async run(request, _action, selection, op) {
    assert.equal(request, req); assert.equal(selection.recordId, ids.record); assert.equal(selection.enterpriseId, ids.enterprise);
    flags.gates++; calls.events.push(selection.event); if (flags.denyGateAt === flags.gates) throw new ForbiddenException();
    const old = structuredClone(state); flags.active = true;
    try { const value = await op(scope); if (flags.failAuditAt === flags.gates) throw new ServiceUnavailableException("Audit unavailable"); calls.audit.push(selection.event); return value; }
    catch (error) { state.plans = old.plans; state.versions = old.versions; throw error; }
    finally { flags.active = false; }
  } };
  const owner: MarketingPlanSourcePort = {
    async read(context, selector) { check(); assert.deepEqual(context.claims, req.clientClaims); assert.equal(context.claims.sub, ids.member);
      assert.equal(context.correlationId, "simulation-cid"); calls.sources.push(selector.documentId);
      if (flags.sourceDenied) throw new ForbiddenException();
      const saved = sources.find(s => s.documentId === selector.documentId && s.sourceRevision === selector.sourceRevision && s.kind === selector.kind && s.publicationId === selector.publicationId);
      if (!saved) throw new NotFoundException(); return structuredClone(saved); },
    async list(context, page, pageSize) { check(); assert.deepEqual(context.claims, req.clientClaims);
      return { items: sources.map(sourceBinding), total: sources.length, page, pageSize }; },
    async capabilities() { check(); return { canOperate: flags.canOperate, canExport: flags.canExport, canExecute: flags.canExecute }; },
  };
  const model: MarketingPlanModelPort = {
    async submit(_ctx, input) { assert.equal(flags.active, false, "Network outside transaction"); assert.ok(calls.audit.length);
      modelInputs.push(structuredClone(input));
      calls.model.push({ method: "submit", key: input.idempotencyKey }); await network?.(); return result; },
    async read(_ctx, runId, input) { assert.equal(flags.active, false); calls.model.push({ method: "read", key: input.idempotencyKey, runId }); await network?.(); return result; },
  };
  return { service: new MarketingPlanService(access, owner, model, store), req, state, flags, task, calls, sources, scope, modelInputs,
    result(value: Partial<MarketingPlanModelResult>) { result = { ...result, ...value }; }, network(value: () => void | Promise<void>) { network = value; } };
}

test("simulation: saved brief binds original task digest and fixed model input while v1 snapshot stays unchanged", async () => {
  const original = fixture();
  await original.service.submit(original.req, ids.record, submitInput());
  const savedDraft = original.task.draft;
  assert.equal(original.state.plans[0].taskDigest, sha256(JSON.stringify([3, savedDraft.enterpriseId, savedDraft.product,
    savedDraft.markets, savedDraft.countries, savedDraft.languages, savedDraft.goal])));
  assert.deepEqual(JSON.parse(original.modelInputs[0].input.taskJson), { product: savedDraft.product, markets: savedDraft.markets,
    countries: savedDraft.countries, languages: savedDraft.languages, goal: savedDraft.goal });
  const instance = fixture();
  instance.task.draft.outputMode = "landing-page";
  instance.task.draft.brief = { version: "marketing-brief/v1", audience: "越南经销商", sellingPoints: "模块化配置", channels: ["x"],
    conversation: [{ field: "audience", text: "越南经销商" }] };
  const result = await instance.service.submit(instance.req, ids.record, submitInput());
  const input = JSON.parse(instance.modelInputs[0].input.taskJson) as Record<string, unknown>;
  assert.equal(input.outputMode, "landing-page"); assert.deepEqual(input.brief, { audience: "越南经销商", sellingPoints: "模块化配置", channels: ["x"] });
  assert.ok(!instance.modelInputs[0].input.taskJson.includes("conversation"));
  const duplicate = await instance.service.submit(instance.req, ids.record, submitInput());
  assert.equal(duplicate.plan.planId, result.plan.planId); assert.equal(instance.calls.model.length, 1);
  instance.task.draft.brief.audience = "changed";
  await assert.rejects(instance.service.detail(instance.req, ids.record, result.plan.planId, q()), ConflictException);
  assert.equal(instance.calls.model.length, 1);
});

test("simulation: incomplete or oversize briefs stop before plan storage, source or model I/O", async () => {
  for (const sellingPoints of ["", "\u0001".repeat(600)]) {
    const instance = fixture();
    instance.task.draft.outputMode = "content";
    instance.task.draft.brief = { version: "marketing-brief/v1", audience: "\u0001".repeat(240), sellingPoints, channels: ["x"], conversation: [] };
    await assert.rejects(instance.service.submit(instance.req, ids.record, submitInput()), BadRequestException);
    assert.equal(instance.state.plans.length, 0); assert.equal(instance.calls.model.length, 0); assert.equal(instance.calls.sources.length, 0);
  }
});

test("simulation: request+audit commit, network, full second authorization, immutable generated result and private serializer", async () => {
  const f = fixture(), value = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(value.plan.status, "succeeded"); assert.equal(value.plan.resultRevision, 1); assert.equal(value.versions.length, 1);
  assert.deepEqual(value.versions[0].content, content()); assert.equal(value.plan.traceId, ids.trace); assert.equal(value.plan.capabilities.canEdit, true);
  assert.equal(f.calls.sources.length, 2); assert.deepEqual(f.calls.events, ["marketing-task.plan-submit", "marketing-task.plan-settle"]);
  assert.deepEqual(f.calls.audit, f.calls.events); assert.equal(f.calls.model.length, 1);
  assert.ok(!JSON.stringify(value).includes(f.state.plans[0].idempotencyKey)); assert.ok(!JSON.stringify(value).includes("requestIdentity"));
  assert.ok(!JSON.stringify(value).includes(f.sources[0].content));
});

test("simulation: identical submission is durable; same request key with different task/source binding is 409", async () => {
  const f = fixture(), first = await f.service.submit(f.req, ids.record, submitInput());
  const duplicate = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(duplicate.plan.planId, first.plan.planId); assert.equal(f.state.plans.length, 1); assert.equal(f.calls.model.length, 1);
  f.sources.push(source("csource000000000000000002"));
  await assert.rejects(f.service.submit(f.req, ids.record, { ...submitInput(), sources: [{ kind: "private", documentId: f.sources[1].documentId, sourceRevision: 2 }] }), ConflictException);
  f.task.revision = 4; f.task.currentRevision = 4;
  await assert.rejects(f.service.submit(f.req, ids.record, { ...submitInput(), expectedSourceRevision: 4 }), ConflictException);
  assert.equal(f.calls.model.length, 1);
});

test("simulation: digest and evidence comparison survive PostgreSQL JSONB key reordering", async () => {
  const f = fixture();
  f.network(() => { f.state.plans[0].sources = f.state.plans[0].sources.map(s => Object.fromEntries(Object.entries(s).reverse()) as typeof s); });
  const value = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(value.plan.status, "succeeded");
  const again = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(again.plan.planId, value.plan.planId); assert.equal(f.calls.model.length, 1);
});

test("simulation: three independent saved sources share the 10000 UTF-16 input budget and all are reauthorized", async () => {
  const f = fixture();
  f.sources.splice(0, 1, source(undefined, "模块化设备" + "a".repeat(3330)), source("csource000000000000000002", "b".repeat(3335)), source("csource000000000000000003", "c".repeat(3330)));
  const input = { ...submitInput(), sources: f.sources.map(s => ({ kind: s.kind, documentId: s.documentId, sourceRevision: s.sourceRevision })) };
  const value = await f.service.submit(f.req, ids.record, input);
  assert.equal(value.plan.status, "succeeded"); assert.equal(value.plan.sources.length, 3); assert.equal(f.calls.sources.length, 6);
  const tooLarge = fixture(); tooLarge.sources.splice(0, 1, ...f.sources.map(s => ({ ...s })));
  tooLarge.sources[2] = source("csource000000000000000003", "c".repeat(3331));
  await assert.rejects(tooLarge.service.submit(tooLarge.req, ids.record, input), BadRequestException); assert.equal(tooLarge.calls.model.length, 0);
});

test("simulation: model unknown binds original Run; refresh reads same Run and never submits another", async () => {
  const f = fixture(); f.result({ status: "failed", text: undefined, errorCode: "MODEL_OUTCOME_UNKNOWN" });
  const unknown = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(unknown.plan.outcomeUncertain, true); assert.equal(unknown.plan.status, "running"); assert.equal(unknown.versions.length, 0);
  f.result({ status: "succeeded", text: JSON.stringify(modelContent()), errorCode: undefined });
  const done = await f.service.refresh(f.req, ids.record, unknown.plan.planId, q());
  assert.equal(done.plan.status, "succeeded"); assert.deepEqual(f.calls.model.map(v => v.method), ["submit", "read"]);
  assert.equal(f.calls.model[0].key, f.calls.model[1].key); assert.equal(f.calls.model[1].runId, ids.run);
});

test("simulation: ambiguous transport preserves durable request; retry passes identical original runtime idempotency key", async () => {
  const f = fixture(); let throwOnce = true;
  f.network(() => { if (throwOnce) { throwOnce = false; throw new Error("private upstream error"); } });
  await assert.rejects(f.service.submit(f.req, ids.record, submitInput()), ServiceUnavailableException);
  assert.equal(f.state.plans.length, 1); assert.equal(f.state.plans[0].runId, null); assert.equal(f.state.versions.length, 0);
  const done = await f.service.refresh(f.req, ids.record, f.state.plans[0].id, q());
  assert.equal(done.plan.status, "succeeded"); assert.equal(f.calls.model[0].key, f.calls.model[1].key);
  // Original submit owns read/idempotency recovery when no Run acknowledgement was bound. This is not a paid-call claim.
});

test("simulation: actionable admission refusals stay safe and restore the same durable plan/key after configuration recovery", async () => {
  for (const [status, code] of [[429, "MODEL_REQUEST_LIMIT_REACHED"], [429, "MODEL_BUDGET_EXHAUSTED"], [503, "MODEL_CONTEXT_LIMIT"]] as const) {
    const f = fixture();
    f.network(() => { throw new HttpException({ code, message: "PRIVATE provider data", secret: "PRIVATE" }, status); });
    await assert.rejects(f.service.submit(f.req, ids.record, submitInput()), error => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status);
      assert.deepEqual(error.getResponse(), { code }); return true;
    });
    assert.equal(f.state.plans.length, 1); assert.equal(f.state.plans[0].runId, null);
    const planId = f.state.plans[0].id, key = f.calls.model[0].key;
    const before = await f.service.detail(f.req, ids.record, planId, q());
    assert.equal(before.plan.runId, null); assert.equal(f.calls.model.length, 1, "Reading an unbound request cannot submit AI");
    f.network(() => {});
    const recovered = await f.service.refresh(f.req, ids.record, planId, q());
    assert.equal(recovered.plan.planId, planId); assert.equal(recovered.plan.status, "succeeded");
    assert.equal(f.calls.model[1].key, key); assert.equal(f.state.plans.length, 1); assert.equal(recovered.versions.length, 1);
    await f.service.refresh(f.req, ids.record, planId, q());
    assert.equal(f.calls.model.length, 2, "Completed original request cannot create another model execution");
  }
});

test("simulation: untrusted error codes with incorrect statuses never bypass the safe plan boundary", async () => {
  for (const [status, code] of [[503, "MODEL_REQUEST_LIMIT_REACHED"], [429, "MODEL_CONTEXT_LIMIT"], [503, "PRIVATE_UNKNOWN"]] as const) {
    const f = fixture(); f.network(() => { throw new HttpException({ code, message: "PRIVATE source" }, status); });
    await assert.rejects(f.service.submit(f.req, ids.record, submitInput()), error => {
      assert.ok(error instanceof HttpException); assert.equal(JSON.stringify(error.getResponse()).includes("PRIVATE"), false);
      assert.notEqual((error.getResponse() as { code: string }).code, code); return true;
    });
  }
});

test("simulation: structural/quote/revision invalid outputs produce failed request and no success version", async () => {
  for (const text of ["not-json", JSON.stringify({ ...modelContent(), extra: true }), JSON.stringify({ ...modelContent(), observations: [{ ...modelContent().observations[0], quote: "invented" }] }),
    JSON.stringify({ ...modelContent(), observations: [{ ...modelContent().observations[0], sourceRevision: 1 }] }), '{"observations":[],"observations":[],"toVerify":[],"audienceHypotheses":[],"contentThemes":[],"nextSteps":[]}']) {
    const f = fixture(); f.result({ text }); const result = await f.service.submit(f.req, ids.record, submitInput());
    assert.equal(result.plan.failure, "MODEL_OUTPUT_INVALID"); assert.equal(result.plan.status, "failed"); assert.equal(result.versions.length, 0);
    await f.service.refresh(f.req, ids.record, result.plan.planId, q()); assert.equal(f.calls.model.length, 1);
  }
});

test("simulation: explicit model refusal never stores a successful plan", async () => {
  const f = fixture(); f.result({ status: "failed", errorCode: "MODEL_REFUSED", text: "private refusal detail" });
  const value = await f.service.submit(f.req, ids.record, submitInput());
  assert.equal(value.plan.failure, "MODEL_REFUSED"); assert.equal(value.versions.length, 0); assert.ok(!JSON.stringify(value).includes("private refusal"));
});

test("simulation: task/source change and access/session revocation after network prevent Run binding and output", async () => {
  const cases = [
    (f: ReturnType<typeof fixture>) => { f.sources[0] = source(undefined, "变更后的资料"); },
    (f: ReturnType<typeof fixture>) => { f.task.currentRevision = 4; },
    (f: ReturnType<typeof fixture>) => { f.flags.sourceDenied = true; },
    (f: ReturnType<typeof fixture>) => { f.flags.denyGateAt = 2; },
    (f: ReturnType<typeof fixture>) => { f.req.clientClaims = { ...f.req.clientClaims!, tokenVersion: f.req.clientClaims!.tokenVersion + 1 }; },
  ];
  for (const change of cases) {
    const f = fixture(); f.network(() => change(f));
    await assert.rejects(f.service.submit(f.req, ids.record, submitInput()), error => error instanceof ConflictException || error instanceof ForbiddenException || error instanceof UnauthorizedException);
    assert.equal(f.state.plans[0].runId, null); assert.equal(f.state.plans[0].resultRevision, 0); assert.equal(f.state.versions.length, 0);
  }
});

test("simulation: audit rollback before network and after result preserves atomic request and immutable version boundary", async () => {
  for (const gate of [1, 2]) {
    const f = fixture(); f.flags.failAuditAt = gate;
    await assert.rejects(f.service.submit(f.req, ids.record, submitInput()), ServiceUnavailableException);
    assert.equal(f.state.versions.length, 0); assert.equal(f.state.plans.length, gate === 1 ? 0 : 1);
    assert.equal(f.calls.model.length, gate === 1 ? 0 : 1);
    if (gate === 2) { assert.equal(f.state.plans[0].runId, null); assert.equal(f.state.plans[0].resultRevision, 0); }
  }
});

test("simulation: manual edits append, stale CAS and audit failure preserve every prior version", async () => {
  const f = fixture(), generated = await f.service.submit(f.req, ids.record, submitInput()), old = structuredClone(f.state.versions[0]);
  const edited = { ...content(), nextSteps: ["人工编辑下一步。"] };
  const value = await f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 1, content: edited });
  assert.equal(value.plan.resultRevision, 2); assert.deepEqual(f.state.versions[0], old); assert.equal(f.state.versions.length, 2);
  await assert.rejects(f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 1, content: edited }), ConflictException);
  f.flags.failAuditAt = f.flags.gates + 1;
  await assert.rejects(f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 2, content: edited }), ServiceUnavailableException);
  assert.equal(f.state.plans[0].resultRevision, 2); assert.equal(f.state.versions.length, 2); assert.deepEqual(f.state.versions[0], old);
  f.flags.conflictUpdate = true;
  await assert.rejects(f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 2, content: edited }), ConflictException);
  assert.equal(f.state.versions.length, 2);
});

test("simulation: reads/history/export recheck all sources; assignment never grants private knowledge", async () => {
  const f = fixture(), generated = await f.service.submit(f.req, ids.record, submitInput());
  f.flags.sourceDenied = true;
  for (const operation of [() => f.service.detail(f.req, ids.record, generated.plan.planId, q()), () => f.service.list(f.req, ids.record, q()),
    () => f.service.exportVersion(f.req, ids.record, generated.plan.planId, "1", q())]) await assert.rejects(operation(), ForbiddenException);
  assert.equal(f.calls.model.length, 1);
  const denied = fixture(); denied.flags.sourceDenied = true;
  await assert.rejects(denied.service.submit(denied.req, ids.record, submitInput()), ForbiddenException);
  assert.equal(denied.state.plans.length, 0); assert.equal(denied.calls.model.length, 0);
});

test("simulation: export is historical, original audit commits before response headers or bytes", async () => {
  const f = fixture(), generated = await f.service.submit(f.req, ids.record, submitInput());
  await f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 1, content: { ...content(), nextSteps: ["edited"] } });
  const exported = await f.service.exportVersion(f.req, ids.record, generated.plan.planId, "1", q());
  assert.deepEqual(exported.version.content, content()); assert.equal(exported.plan.resultRevision, 2);
  let headers = 0;
  const response = { setHeader() { headers++; } } as unknown as ServerResponse;
  const controller = new MarketingPlanController(f.service, new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  f.flags.failAuditAt = f.flags.gates + 1;
  await assert.rejects(controller.export(f.req, ids.record, generated.plan.planId, "1", q(), response), ServiceUnavailableException);
  assert.equal(headers, 0);
});

test("simulation: current original grants drive capabilities and model rejection statuses are redacted", async () => {
  const f = fixture(), generated = await f.service.submit(f.req, ids.record, submitInput());
  f.flags.canOperate = false; f.flags.canExport = false;
  const read = await f.service.detail(f.req, ids.record, generated.plan.planId, q());
  assert.deepEqual(read.plan.capabilities, { canRefresh: false, canEdit: false, canExport: false });
  const queued = fixture(); queued.result({ status: "running", text: undefined });
  const waiting = await queued.service.submit(queued.req, ids.record, submitInput()); queued.flags.canExecute = false;
  assert.equal((await queued.service.detail(queued.req, ids.record, waiting.plan.planId, q())).plan.capabilities.canRefresh, false);
  for (const status of [401,403,409,410,429]) {
    const rejected = fixture(); rejected.network(() => { throw new HttpException("private upstream content", status); });
    await assert.rejects(rejected.service.submit(rejected.req, ids.record, submitInput()), error => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status); assert.ok(!JSON.stringify(error.getResponse()).includes("private upstream")); return true;
    });
    assert.equal(rejected.state.versions.length, 0);
  }
});

test("simulation: historical task version remains readable but a changed task blocks editing and refresh", async () => {
  const f = fixture(), generated = await f.service.submit(f.req, ids.record, submitInput());
  f.task.currentRevision = 4;
  const detail = await f.service.detail(f.req, ids.record, generated.plan.planId, q());
  assert.equal(detail.plan.sourceIsCurrent, false); assert.equal(detail.plan.capabilities.canEdit, false);
  await assert.rejects(f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 1, content: content() }), ConflictException);
  await assert.rejects(f.service.refresh(f.req, ids.record, generated.plan.planId, q()), ConflictException);
  assert.equal(f.calls.model.length, 1); assert.equal(f.state.versions.length, 1);
});

test("strict DTO and source bounds reject forged authority, extra keys, duplicates and oversized input before model", async () => {
  const pipe = new ValidationPipe({ expectedType: SubmitMarketingPlanDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  for (const patch of [{ runId: ids.run }, { workspaceId: ids.workspace }, { expectedSourceRevision: "3" }, { sources: [] }, { sources: [submitInput().sources[0], { ...submitInput().sources[0], ownerMemberId: ids.member }] }]) {
    assert.throws(() => marketingInput(SubmitMarketingPlanDto, { ...submitInput(), ...patch }), BadRequestException);
    await assert.rejects(pipe.transform({ ...submitInput(), ...patch }, { type: "body" }), BadRequestException);
  }
  for (const sources of [[submitInput().sources[0], submitInput().sources[0]], [{ ...submitInput().sources[0], publicationId: ids.run }],
    [{ ...submitInput().sources[0], kind: "shared" }], [{ ...submitInput().sources[0], publicationId: null }]]) {
    const f = fixture(); await assert.rejects(f.service.submit(f.req, ids.record, { ...submitInput(), sources }), BadRequestException); assert.equal(f.calls.model.length, 0);
  }
  const oversized = fixture(); oversized.sources[0] = source(undefined, "a".repeat(10001));
  await assert.rejects(oversized.service.submit(oversized.req, ids.record, submitInput()), BadRequestException); assert.equal(oversized.state.plans.length, 0);
});

test("bounded parser enforces exact UTF-16 offsets, 300-unit strings, 3-item arrays, exact keys and escaped duplicate keys", () => {
  const s = source(undefined, "😀设备，设备");
  const good = { ...content(s), observations: [{ text: "资料含设备。", sourceId: s.documentId, sourceRevision: 2, quote: "设备", start: 5, end: 7 }] };
  assert.deepEqual(validatePlanContent(good, [s]), good);
  for (const value of [{ ...good, observations: [{ ...good.observations[0], start: 4 }] }, { ...good, nextSteps: Array(4).fill("x") },
    { ...good, toVerify: ["😀".repeat(151)] }, { ...good, nextSteps: ["\ud800"] }, { ...good, hidden: "extra" }, { ...good, observations: [{ ...good.observations[0], end: 5.5 }] }]) {
    assert.throws(() => validatePlanContent(value, [s]), PlanContentError);
  }
  assert.throws(() => parseMarketingPlanOutput(" ".repeat(16001), [s]), PlanContentError);
  assert.throws(() => parseMarketingPlanOutput('{"observations":[],"toVerify":[],"audienceHypotheses":[],"contentThemes":[],"nextSteps":[],"next\\u0053teps":[]}', [s]), PlanContentError);
  const full = { ...good, toVerify: ["😀".repeat(150)] }; assert.deepEqual(validatePlanContent(full, [s]), full);
});

test("model wire locates exact quote occurrence including overlapping matches and emoji prefixes; rejects bad evidence", () => {
  const s = source(undefined, "😀设备，设备；aaaa");
  const wire = { ...modelContent(s), observations: [{ text: "资料提到设备。", sourceId: s.documentId, sourceRevision: 2, quote: "设备", occurrence: 2 }] };
  const parsed = parseMarketingPlanOutput(JSON.stringify(wire), [s]);
  assert.equal(parsed.observations[0].start, 5); assert.equal(parsed.observations[0].end, 7);
  const overlap = { ...wire, observations: [{ ...wire.observations[0], quote: "aa", occurrence: 3 }] };
  assert.equal(parseMarketingPlanOutput(JSON.stringify(overlap), [s]).observations[0].start, 10);
  for (const patch of [{ occurrence: 0 }, { occurrence: 21 }, { occurrence: 3 }, { occurrence: 1.1 }, { occurrence: "1" },
    { quote: "missing" }, { sourceId: "another-source" }, { sourceRevision: 3 }, { quote: "" }, { start: 5, end: 7 }]) {
    assert.throws(() => parseMarketingPlanOutput(JSON.stringify({ ...wire, observations: [{ ...wire.observations[0], ...patch }] }), [s]), PlanContentError);
  }
  const missing = { ...wire, observations: [{ text: "x", sourceId: s.documentId, sourceRevision: 2, quote: "设备" }] };
  assert.throws(() => parseMarketingPlanOutput(JSON.stringify(missing), [s]), PlanContentError);
});

test("production serializer samples have explicit nulls, ISO dates and stable list/detail contracts", () => {
  const sample = MARKETING_PLAN_DETAIL_SAMPLE;
  assert.equal(sample.plan.planId, MARKETING_PLAN_PAGE_SAMPLE.items[0].planId); assert.equal(sample.versions[0].revision, 1);
  assert.equal(sample.plan.sources[0].publicationId, null); assert.equal(sample.plan.sources[0].fileId, null); assert.equal(sample.plan.failure, null);
  assert.equal(new Date(sample.plan.createdAt).toISOString(), sample.plan.createdAt); assert.deepEqual(MARKETING_PLAN_SOURCES_SAMPLE.items, sample.plan.sources);
  assert.ok(!JSON.stringify(sample).includes("internal-not-serialized"));
});

test("production repository uses parameterized scoped CAS and propagates conflicts without a version write", async () => {
  const f = fixture(), calls: { sql: string; values: unknown[] }[] = [];
  const repo = new MarketingPlanRepository();
  f.scope.tx = { async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) { calls.push({ sql: strings.join("?"), values }); return 0; } } as unknown as Prisma.TransactionClient;
  await f.service.submit(f.req, ids.record, submitInput());
  const row = f.state.plans[0];
  await assert.rejects(repo.update(f.scope, row, { ...row, resultRevision: 2 }), ConflictException);
  assert.match(calls[0].sql, /workspace_id=\?/); assert.match(calls[0].sql, /binding_digest=\?/); assert.match(calls[0].sql, /result_revision=\?/);
  assert.ok(calls[0].values.includes(ids.member)); assert.ok(!calls[0].sql.includes(ids.member));
});
