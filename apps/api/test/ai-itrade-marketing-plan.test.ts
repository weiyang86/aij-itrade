import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../src/client-auth/client-auth.security";
import type { BusinessScope, ITradeBusinessAccess } from "../src/plugins/ai-itrade/marketing-tasks/business-access.port";
import { marketingInput, type MarketingTaskDraftDto } from "../src/plugins/ai-itrade/marketing-tasks/marketing-tasks.dto";
import { SubmitMarketingPlanDto } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.dto";
import { MarketingPlanService } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.service";
import { MarketingPlanController } from "../src/plugins/ai-itrade/marketing-plan/marketing-plan.controller";
import { MarketingPlanRepository, type MarketingPlanStore, type PlanTaskVersion } from "../src/plugins/ai-itrade/marketing-plan/repository";
import { parseMarketingPlanOutput, PlanContentError, sha256, validatePlanContent } from "../src/plugins/ai-itrade/marketing-plan/plan-content";
import type { MarketingPlanModelInput, MarketingPlanModelPort, MarketingPlanModelResult, MarketingPlanSourcePort } from "../src/plugins/ai-itrade/marketing-plan/ports";
import { MARKETING_PLAN_PROMPT_VERSION, type PlanContent, type ResolvedPlanSource, type StoredPlan, type StoredPlanVersion } from "../src/plugins/ai-itrade/marketing-plan/types";
import { sourceBinding } from "../src/plugins/ai-itrade/marketing-plan/source-binding";
import { MARKETING_PLAN_DETAIL_SAMPLE, MARKETING_PLAN_PAGE_SAMPLE, MARKETING_PLAN_SOURCES_SAMPLE } from "../src/plugins/ai-itrade/marketing-plan/contract-sample";
import { serializeMarketingPlan } from "../src/plugins/ai-itrade/marketing-plan/serializer";
import { marketingTaskContentUnchanged } from "../src/plugins/ai-itrade/marketing-plan/task-compatibility";
import { ITradeGenerationPlanBindings } from "../src/plugins/ai-itrade/marketing-generation-plan.bridge";
import { MarketingGenerationService } from "../src/plugins/ai-itrade/marketing-generation/marketing-generation.service";
import { MARKETING_PROMPT_VERSION, type MarketingModelPort, type MarketingModelResult } from "../src/plugins/ai-itrade/marketing-generation/model.port";
import type { MarketingGenerationSummary, MarketingResultVersion } from "../src/plugins/ai-itrade/marketing-generation/marketing-generation.dto";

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
  const taskDrafts = new Map<number, MarketingTaskDraftDto>();
  const state = { plans: [] as StoredPlan[], versions: [] as (StoredPlanVersion & { planId: string })[] };
  const calls = { events: [] as string[], model: [] as { method: "submit" | "read"; key: string; runId?: string }[], sources: [] as string[], audit: [] as string[] };
  const flags = { active: false, gates: 0, failAuditAt: 0, denyGateAt: 0, sourceDenied: false, conflictUpdate: false, canOperate: true, canExport: true, canExecute: true };
  const sources = [source()];
  const modelInputs: MarketingPlanModelInput[] = [];
  let result: MarketingPlanModelResult = { runId: ids.run, traceId: ids.trace, promptVersion: MARKETING_PLAN_PROMPT_VERSION, status: "succeeded", text: JSON.stringify(modelContent()) };
  let network: (() => void | Promise<void>) | undefined;
  const check = () => assert.equal(flags.active, true, "Persistence/source work stays inside the original transaction");
  const store: MarketingPlanStore = {
    async task(_scope, recordId, revision) {
      check(); assert.equal(recordId, ids.record);
      const selected = revision ?? task.currentRevision;
      const draft = taskDrafts.get(selected) ?? ((!revision || selected === task.revision) ? task.draft : undefined);
      if (!draft) throw new NotFoundException();
      return structuredClone({ revision: selected, currentRevision: task.currentRevision, draft });
    },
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
    async read(_ctx, runId, input) { assert.equal(flags.active, false); modelInputs.push(structuredClone(input)); calls.model.push({ method: "read", key: input.idempotencyKey, runId }); await network?.(); return result; },
  };
  return { service: new MarketingPlanService(access, owner, model, store), req, state, flags, task, taskDrafts, calls, sources, scope, modelInputs, access,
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
    (f: ReturnType<typeof fixture>) => { f.task.currentRevision = 4; f.taskDrafts.set(4, { ...f.task.draft, product: "实际业务变化" }); },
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
  f.taskDrafts.set(4, { ...f.task.draft, product: "实际业务变化" });
  const detail = await f.service.detail(f.req, ids.record, generated.plan.planId, q());
  assert.equal(detail.plan.sourceIsCurrent, false); assert.equal(detail.plan.capabilities.canEdit, false);
  await assert.rejects(f.service.saveVersion(f.req, ids.record, generated.plan.planId, { ...q(), expectedRevision: 1, content: content() }), ConflictException);
  await assert.rejects(f.service.refresh(f.req, ids.record, generated.plan.planId, q()), ConflictException);
  assert.equal(f.calls.model.length, 1); assert.equal(f.state.versions.length, 1);
});

function richDraft(): MarketingTaskDraftDto {
  return { enterpriseId: ids.enterprise, product: "合成设备", markets: ["东南亚", "中东"], countries: ["越南", "泰国"],
    languages: ["英语", "中文"], goal: "获取潜在客户询盘", outputMode: "content",
    brief: { version: "marketing-brief/v1", audience: "经销商", sellingPoints: "模块化配置", channels: ["x", "wechat"],
      conversation: [{ field: "audience", text: "经销商" }, { field: "sellingPoints", text: "模块化配置" },
        { field: "channels", text: "X 和微信" }, { field: "outputMode", text: "内容" }] } };
}
async function reusablePlan(pending = false) {
  const f = fixture(); f.task.revision = 12; f.task.currentRevision = 12; f.task.draft = richDraft();
  if (pending) f.result({ status: "running", text: undefined });
  const saved = await f.service.submit(f.req, ids.record, { ...submitInput(), expectedSourceRevision: 12 });
  f.task.currentRevision = 14; f.taskDrafts.set(14, structuredClone(f.task.draft));
  return { ...f, saved };
}

test("simulation B43: step-only physical revisions project compatibility consistently and preserve original plan/Run/source identities", async () => {
  const f = await reusablePlan(), oldRow = structuredClone(f.state.plans[0]), oldVersion = structuredClone(f.state.versions[0]);
  // PostgreSQL JSONB key order and task metadata do not change business content.
  f.taskDrafts.set(14, Object.fromEntries(Object.entries(f.task.draft).reverse()) as MarketingTaskDraftDto);
  const detail = await f.service.detail(f.req, ids.record, f.saved.plan.planId, q());
  const list = await f.service.list(f.req, ids.record, q());
  const exported = await f.service.exportVersion(f.req, ids.record, f.saved.plan.planId, "1", q());
  const refreshed = await f.service.refresh(f.req, ids.record, f.saved.plan.planId, q());
  for (const plan of [detail.plan, list.items[0], exported.plan, refreshed.plan]) {
    assert.equal(plan.sourceRevision, 12); assert.equal(plan.sourceIsCurrent, false);
    assert.deepEqual(plan.taskCompatibility, { currentRevision: 14, contentUnchanged: true });
    assert.equal(plan.capabilities.canEdit, true); assert.equal(plan.taskDigest, oldRow.taskDigest);
  }
  assert.deepEqual(f.state.plans[0], oldRow); assert.deepEqual(f.state.versions[0], oldVersion); assert.equal(f.calls.model.length, 1);
  const edited = await f.service.saveVersion(f.req, ids.record, f.saved.plan.planId, { ...q(), expectedRevision: 1, content: { ...content(), nextSteps: ["继续审阅"] } });
  assert.deepEqual(edited.plan.taskCompatibility, detail.plan.taskCompatibility); assert.equal(edited.plan.resultRevision, 2);
  assert.deepEqual(f.state.versions[0], oldVersion);
  assert.deepEqual(f.state.plans[0], { ...oldRow, resultRevision: 2 });
  await assert.rejects(f.service.saveVersion(f.req, ids.record, f.saved.plan.planId, { ...q(), expectedRevision: 1, content: content() }), ConflictException);
  await assert.rejects(f.service.submit(f.req, ids.record, { ...submitInput(), expectedSourceRevision: 12 }), ConflictException);
  assert.equal(f.calls.model.length, 1);
});

test("simulation B43: all validated business fields and every brief/conversation/array change invalidate reuse", async () => {
  const changes: ((d: MarketingTaskDraftDto) => void)[] = [
    d => { d.enterpriseId = "another-enterprise"; }, d => { d.product += "新版"; }, d => { d.goal = "推广产品与品牌"; },
    d => { d.markets[0] = "欧洲"; }, d => { d.markets.reverse(); }, d => { d.markets.pop(); },
    d => { d.countries[0] = "德国"; }, d => { d.countries.reverse(); }, d => { d.countries.pop(); },
    d => { d.languages[0] = "泰语"; }, d => { d.languages.reverse(); }, d => { d.languages.pop(); },
    d => { d.outputMode = "landing-page"; }, d => { delete d.outputMode; }, d => { delete d.brief; },
    d => { d.brief!.audience += "新版"; }, d => { d.brief!.sellingPoints += "新版"; },
    d => { d.brief!.channels[0] = "youtube"; }, d => { d.brief!.channels.reverse(); }, d => { d.brief!.channels.pop(); },
    d => { d.brief!.conversation[0].text += "新版"; }, d => { d.brief!.conversation.reverse(); },
    d => { d.brief!.conversation.pop(); }, d => { d.brief!.conversation = [{ field: "outputMode", text: "内容" }]; },
  ];
  const f = await reusablePlan();
  for (const change of changes) {
    const draft = structuredClone(f.task.draft); change(draft);
    assert.equal(marketingTaskContentUnchanged(f.task.draft, draft), false);
    f.taskDrafts.set(14, draft);
    if (draft.enterpriseId !== ids.enterprise) {
      await assert.rejects(f.service.detail(f.req, ids.record, f.saved.plan.planId, q()), ConflictException);
    } else {
      const detail = await f.service.detail(f.req, ids.record, f.saved.plan.planId, q());
      assert.deepEqual(detail.plan.taskCompatibility, { currentRevision: 14, contentUnchanged: false });
      assert.equal(detail.plan.capabilities.canEdit, false);
    }
    await assert.rejects(f.service.saveVersion(f.req, ids.record, f.saved.plan.planId, { ...q(), expectedRevision: 1, content: content() }), ConflictException);
    await assert.rejects(f.service.refresh(f.req, ids.record, f.saved.plan.planId, q()), ConflictException);
  }
  const invalid = richDraft(); invalid.brief!.version = "forged-version" as "marketing-brief/v1";
  assert.throws(() => marketingTaskContentUnchanged(f.task.draft, invalid), BadRequestException);
  assert.equal(f.calls.model.length, 1); assert.equal(f.state.versions.length, 1);
});

test("simulation B43: compatible pending plan resumes the exact original Run/input and rechecks after model IO", async () => {
  const f = await reusablePlan(true), originalInput = structuredClone(f.modelInputs[0]), originalRow = structuredClone(f.state.plans[0]);
  assert.equal((await f.service.detail(f.req, ids.record, f.saved.plan.planId, q())).plan.capabilities.canRefresh, true);
  f.result({ status: "succeeded", text: JSON.stringify(modelContent()) });
  const recovered = await f.service.refresh(f.req, ids.record, f.saved.plan.planId, q());
  assert.equal(recovered.plan.status, "succeeded"); assert.equal(recovered.plan.sourceRevision, 12);
  assert.deepEqual(f.modelInputs[1], originalInput);
  assert.deepEqual(f.calls.model.map(c => c.method), ["submit", "read"]); assert.equal(f.calls.model[1].runId, originalRow.runId);
  assert.equal(f.state.plans[0].bindingDigest, originalRow.bindingDigest);
  const changed = await reusablePlan(true); changed.result({ status: "succeeded", text: JSON.stringify(modelContent()) });
  changed.network(() => { changed.task.currentRevision = 15; changed.taskDrafts.set(15, { ...changed.task.draft, product: "模型 I/O 时改变的内容" }); });
  await assert.rejects(changed.service.refresh(changed.req, ids.record, changed.saved.plan.planId, q()), ConflictException);
  assert.equal(changed.state.versions.length, 0); assert.equal(changed.state.plans[0].status, "running");
  const stepOnly = fixture(); stepOnly.task.revision = 12; stepOnly.task.currentRevision = 12;
  stepOnly.network(() => { stepOnly.task.currentRevision = 14; stepOnly.taskDrafts.set(14, structuredClone(stepOnly.task.draft)); });
  const settled = await stepOnly.service.submit(stepOnly.req, ids.record, { ...submitInput(), expectedSourceRevision: 12 });
  assert.equal(settled.plan.status, "succeeded"); assert.equal(settled.plan.sourceRevision, 12);
  assert.deepEqual(settled.plan.taskCompatibility, { currentRevision: 14, contentUnchanged: true });
  assert.equal(stepOnly.calls.model.length, 1);
});

test("simulation B43: compatibility never bypasses original source/digest/actor/scope/grant fences or legacy serializer behavior", async () => {
  const f = await reusablePlan(), row = structuredClone(f.state.plans[0]);
  for (const patch of [{ taskDigest: "f".repeat(64) }, { bindingDigest: "f".repeat(64) }, { projectId: "other-project" },
    { enterpriseId: "other-enterprise" }, { workspaceId: "other-workspace" }, { sourceRevision: 14 }]) {
    Object.assign(f.state.plans[0], row, patch);
    await assert.rejects(f.service.detail(f.req, ids.record, row.id, q()), ConflictException);
  }
  Object.assign(f.state.plans[0], row); f.flags.sourceDenied = true;
  for (const op of [() => f.service.detail(f.req, ids.record, row.id, q()), () => f.service.refresh(f.req, ids.record, row.id, q()),
    () => f.service.saveVersion(f.req, ids.record, row.id, { ...q(), expectedRevision: 1, content: content() }),
    () => f.service.exportVersion(f.req, ids.record, row.id, "1", q())]) await assert.rejects(op(), ForbiddenException);
  f.flags.sourceDenied = false; f.sources[0] = { ...f.sources[0], sourceRevision: 3 };
  await assert.rejects(f.service.detail(f.req, ids.record, row.id, q()), NotFoundException);
  f.sources[0] = { ...source(), title: "私有版本漂移" };
  await assert.rejects(f.service.detail(f.req, ids.record, row.id, q()), ConflictException);
  f.sources[0] = source(); f.state.plans[0].requesterMemberId = "other-member";
  assert.equal((await f.service.detail(f.req, ids.record, row.id, q())).plan.capabilities.canEdit, false);
  await assert.rejects(f.service.saveVersion(f.req, ids.record, row.id, { ...q(), expectedRevision: 1, content: content() }), ConflictException);
  await assert.rejects(f.service.refresh(f.req, ids.record, row.id, q()), ConflictException);
  Object.assign(f.state.plans[0], row); f.flags.canOperate = false;
  assert.equal((await f.service.detail(f.req, ids.record, row.id, q())).plan.capabilities.canEdit, false);
  const legacy = serializeMarketingPlan(row, ids.member, 14, { canOperate: true, canExecute: true, canExport: true });
  assert.equal(legacy.capabilities.canEdit, false); assert.equal(legacy.sourceIsCurrent, false); assert.equal(legacy.taskCompatibility, undefined);
  assert.equal(f.calls.model.length, 1);
});

test("simulation B43: generation bridge targets current14 while historical12 hashes and exact saved plan/source identities remain unchanged", async () => {
  const f = await reusablePlan(), bridge = new ITradeGenerationPlanBindings(f.service);
  const input = { enterpriseId: ids.enterprise, planId: f.saved.plan.planId, planRevision: 1, expectedSourceRevision: 14, language: "英语", requestKey: "synthetic-copy-request" };
  const versionDigest = "b".repeat(64), bindings = new Map<string, { planId: string; planRevision: number; requestDigest: string; planVersionDigest: string; inputMode: string; boundAt: Date }>();
  f.scope.tx = { async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
    const sql = strings.join("?"); assert.equal(f.flags.active, true);
    if (sql.includes("encode(sha256")) return [{ digest: versionDigest }];
    assert.ok(sql.includes("marketing_generation_plan_binding"));
    const b = bindings.get(String(values[0])); return b ? [structuredClone(b)] : [];
  }, async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
    assert.equal(f.flags.active, true); assert.ok(strings.join("?").includes("INSERT INTO public.ai_itrade_marketing_generation_plan_binding"));
    bindings.set(String(values[0]), { planId: String(values[1]), planRevision: Number(values[2]), requestDigest: String(values[4]),
      planVersionDigest: String(values[5]), inputMode: String(values[6]), boundAt: new Date("2026-12-06T00:00:00Z") }); return 1;
  } } as unknown as Prisma.TransactionClient;
  const gate = <T>(op: (scope: BusinessScope) => Promise<T>) => f.access.run(f.req, "operate", { enterpriseId: ids.enterprise, recordId: ids.record, kind: "marketing-task", event: "marketing-task.synthetic-binding" }, op);
  const prepared = await gate(scope => bridge.prepare(scope, f.req, ids.record, input));
  const oldPrepared = await gate(scope => bridge.prepare(scope, f.req, ids.record, { ...input, expectedSourceRevision: 12 }, false));
  const oldFormula = (revision: number) => sha256(JSON.stringify(["saved-plan-goal-json/v1", ids.record, revision, "英语", f.saved.plan.planId, 1, f.saved.plan.taskDigest, versionDigest]));
  assert.equal(prepared.requestDigest, oldFormula(14)); assert.equal(oldPrepared.requestDigest, oldFormula(12));
  assert.equal(prepared.sourceRevision, 14); assert.equal(oldPrepared.sourceRevision, 12);
  assert.equal(prepared.taskDigest, f.saved.plan.taskDigest); assert.deepEqual(prepared.sources, f.saved.plan.sources);
  assert.equal(prepared.goal, oldPrepared.goal); assert.equal(JSON.parse(prepared.goal).selectedSavedPlan.planId, f.saved.plan.planId);
  const row = (revision: number) => ({ id: "generation-" + revision, recordId: ids.record, enterpriseId: ids.enterprise, sourceRevision: revision, language: "英语", idempotencyKey: "generation-key-" + revision });
  for (const [revision, plan] of [[14, prepared], [12, oldPrepared]] as const) {
    const bound = await gate(scope => bridge.bind(scope, f.req, row(revision), plan, 1));
    const original = structuredClone(bound);
    assert.equal(bound.binding.sourceRevision, revision); assert.equal(bound.binding.requestDigest, oldFormula(revision));
    assert.deepEqual(await gate(scope => bridge.read(scope, f.req, row(revision))), original);
    assert.deepEqual(await gate(scope => bridge.bind(scope, f.req, row(revision), plan, 0)), original);
  }
  await assert.rejects(gate(scope => bridge.prepare(scope, f.req, ids.record, { ...input, expectedSourceRevision: 12 })), ConflictException);
  await assert.rejects(gate(scope => bridge.prepare(scope, f.req, ids.record, { ...input, expectedSourceRevision: 13 }, false)), NotFoundException);
  const original = structuredClone(bindings.get("generation-12"));
  bindings.get("generation-12")!.requestDigest = oldFormula(14);
  await assert.rejects(gate(scope => bridge.read(scope, f.req, row(12))), ConflictException);
  bindings.set("generation-12", original!);
  f.task.currentRevision = 15; f.taskDrafts.set(15, { ...f.task.draft, product: "已改变" });
  // Both immutable historical input versions stay readable; neither can start a new current request.
  assert.equal((await gate(scope => bridge.read(scope, f.req, row(12))))!.binding.requestDigest, oldFormula(12));
  assert.equal((await gate(scope => bridge.read(scope, f.req, row(14))))!.binding.requestDigest, oldFormula(14));
  await assert.rejects(gate(scope => bridge.prepare(scope, f.req, ids.record, { ...input, expectedSourceRevision: 15 })), ConflictException);
  f.taskDrafts.set(14, { ...f.task.draft, product: "错误的历史目标内容" });
  await assert.rejects(gate(scope => bridge.read(scope, f.req, row(14))), ConflictException);
  assert.equal(f.calls.model.length, 1);
});

/** In-memory transaction/model substitutes around the REAL generation owner and plan bridge.
 * No database connection, provider execution, replacement business owner or runtime fixture. */
function generationHarness(f: Awaited<ReturnType<typeof reusablePlan>>) {
  type Generation = Omit<MarketingGenerationSummary, "createdAt" | "updatedAt" | "requestedByCurrentMember"> & {
    requesterMemberId: string; workspaceId: string; idempotencyKey: string; createdAt: Date; updatedAt: Date;
  };
  type Binding = { planId: string; planRevision: number; requestDigest: string; planVersionDigest: string; inputMode: string; boundAt: Date };
  type Version = Omit<MarketingResultVersion, "createdAt"> & { generationId: string; createdAt: Date };
  const state = { generations: [] as Generation[], bindings: new Map<string, Binding>(), versions: [] as Version[] };
  const calls: string[] = [], modelCalls: { method: string; args: unknown[] }[] = [];
  let result: MarketingModelResult = { runId: "synthetic-copy-run", status: "succeeded", text: "合成文案结果", promptVersion: MARKETING_PROMPT_VERSION };
  let network: (() => void) | undefined;
  const row = (value: unknown) => { const found = state.generations.find(r => r.id === value); assert.ok(found); return found; };
  f.scope.tx = {
    async $queryRaw(strings: TemplateStringsArray, ...v: unknown[]) {
      assert.equal(f.flags.active, true); const sql = strings.join("?"); calls.push(sql);
      if (sql.includes("encode(sha256")) return [{ digest: "e".repeat(64) }];
      if (sql.includes("SELECT b.plan_id")) return state.bindings.has(String(v[0])) ? [structuredClone(state.bindings.get(String(v[0])))] : [];
      if (sql.includes("SELECT t.revision, v.draft")) return [{ revision: f.task.currentRevision, draft: structuredClone(f.taskDrafts.get(f.task.currentRevision) ?? f.task.draft) }];
      if (sql.includes("SELECT revision, draft FROM ai_itrade_marketing_task_version")) {
        const revision = Number(v[1]), draft = f.taskDrafts.get(revision) ?? (revision === f.task.revision ? f.task.draft : undefined);
        return draft ? [{ revision, draft: structuredClone(draft) }] : [];
      }
      if (sql.includes("SELECT id FROM ai_itrade_marketing_generation")) return state.generations.filter(r => r.idempotencyKey === v[0]).map(r => ({ id: r.id }));
      if (sql.includes("WITH visible AS")) return [{ total: state.generations.length, items: structuredClone(state.generations.map(r => ({ ...r, sourceIsCurrent: r.sourceRevision === f.task.currentRevision }))) }];
      if (sql.includes("SELECT g.id, g.record_id")) { const value = structuredClone(row(v[0])); value.sourceIsCurrent = value.sourceRevision === f.task.currentRevision; return [value]; }
      if (sql.includes("SELECT v.revision, v.text")) return structuredClone(state.versions.filter(r => r.generationId === v[0] && (!v.at(-1) || r.revision === v.at(-1))).sort((a, b) => b.revision - a.revision));
      throw new Error("Unexpected synthetic query: " + sql);
    },
    async $executeRaw(strings: TemplateStringsArray, ...v: unknown[]) {
      assert.equal(f.flags.active, true); const sql = strings.join("?"); calls.push(sql);
      if (sql.includes("INSERT INTO ai_itrade_marketing_generation")) {
        if (state.generations.some(r => r.idempotencyKey === v[8])) return 0;
        state.generations.push({ id: String(v[0]), recordId: String(v[4]), enterpriseId: String(v[2]), sourceRevision: Number(v[5]),
          sourceIsCurrent: Number(v[5]) === f.task.currentRevision, requesterMemberId: String(v[6]), workspaceId: String(v[3]),
          language: String(v[7]), idempotencyKey: String(v[8]), promptVersion: MARKETING_PROMPT_VERSION, status: "queued", resultRevision: 0,
          runId: null, errorCode: null, outcomeUncertain: false, createdAt: new Date(), updatedAt: new Date() }); return 1;
      }
      if (sql.includes("INSERT INTO public.ai_itrade_marketing_generation_plan_binding")) {
        assert.ok(!state.bindings.has(String(v[0]))); assert.equal(row(v[0]).idempotencyKey, v[3]);
        state.bindings.set(String(v[0]), { planId: String(v[1]), planRevision: Number(v[2]), requestDigest: String(v[4]),
          planVersionDigest: String(v[5]), inputMode: String(v[6]), boundAt: new Date() }); return 1;
      }
      if (sql.includes("UPDATE ai_itrade_marketing_generation SET ai_run_id")) {
        const r = row(v[4]); Object.assign(r, { runId: v[0], status: v[1], resultRevision: v[2], errorCode: v[3] }); return 1;
      }
      if (sql.includes("INSERT INTO ai_itrade_marketing_result_version")) {
        assert.ok(!state.versions.some(r => r.generationId === v[0] && r.revision === v[1]));
        state.versions.push({ generationId: String(v[0]), revision: Number(v[1]), text: String(v[2]), origin: v[3] as "generated" | "edited",
          actorMemberId: String(v[4]), runId: String(v[5]), promptVersion: MARKETING_PROMPT_VERSION, createdAt: new Date() }); return 1;
      }
      if (sql.includes("UPDATE ai_itrade_marketing_generation SET result_revision")) { row(v[0]).resultRevision++; return 1; }
      throw new Error("Unexpected synthetic write: " + sql);
    },
  } as unknown as Prisma.TransactionClient;
  const access: ITradeBusinessAccess = { run(request, action, selection, op) {
    return f.access.run(request, action, selection, async scope => {
      const snapshot = structuredClone(state);
      try { return await op(scope); }
      catch (error) { Object.assign(state, snapshot); throw error; }
    });
  } };
  const model: MarketingModelPort = {
    async submit(...args) { assert.equal(f.flags.active, false); modelCalls.push({ method: "submit", args }); network?.(); return result; },
    async read(...args) { assert.equal(f.flags.active, false); modelCalls.push({ method: "read", args }); network?.(); return result; },
  };
  return { service: new MarketingGenerationService(access, model, new ITradeGenerationPlanBindings(f.service)), state, calls, modelCalls,
    network(value: () => void) { network = value; }, result(value: Partial<MarketingModelResult>) { result = { ...result, ...value }; } };
}

test("simulation B43: current14 copy using plan12 goes through original submit/list/read/refresh/save/export and restores the same key without model IO", async () => {
  const f = await reusablePlan(), g = generationHarness(f), oldPlan = structuredClone(f.state),
    input = { ...q(), planId: f.saved.plan.planId, planRevision: 1, expectedSourceRevision: 14, language: "英语", requestKey: "synthetic-copy-request" };
  const made = await g.service.submitFromPlan(f.req, ids.record, input), copyId = made.generation.id;
  assert.equal(made.generation.sourceRevision, 14); assert.equal(made.planBinding.sourceRevision, 14);
  assert.equal(made.planBinding.taskDigest, f.saved.plan.taskDigest); assert.equal(made.planBinding.planId, f.saved.plan.planId);
  assert.equal(g.modelCalls.length, 1); assert.equal(g.modelCalls[0].method, "submit");
  const modelInput = g.modelCalls[0].args[1] as { input: { product: string; goal: string } };
  assert.equal(modelInput.input.product, f.taskDrafts.get(14)!.product);
  assert.equal(JSON.parse(modelInput.input.goal).selectedSavedPlan.planId, f.saved.plan.planId);
  const listed = await g.service.listFromPlan(f.req, ids.record, { ...q(), page: 1, pageSize: 20 });
  assert.deepEqual(listed.items[0].planBinding, made.planBinding);
  const read = await g.service.detailFromPlan(f.req, ids.record, copyId, q());
  const refresh = await g.service.refreshFromPlan(f.req, ids.record, copyId, q());
  const duplicate = await g.service.submitFromPlan(f.req, ids.record, input);
  for (const value of [read, refresh, duplicate]) assert.deepEqual(value, made);
  const originalVersion = structuredClone(g.state.versions[0]);
  const edited = await g.service.saveFromPlan(f.req, ids.record, copyId, { ...q(), expectedResultRevision: 1, text: "人工审阅后文案" });
  assert.equal(edited.generation.resultRevision, 2); assert.deepEqual(g.state.versions[0], originalVersion);
  const exported = await g.service.exportFromPlan(f.req, ids.record, copyId, "1", q());
  assert.equal(exported.source.revision, 14); assert.equal(exported.version.text, made.versions[0].text);
  assert.deepEqual(exported.planBinding, made.planBinding); assert.deepEqual(f.state, oldPlan);
  await assert.rejects(g.service.saveFromPlan(f.req, ids.record, copyId, { ...q(), expectedResultRevision: 1, text: "过期编辑" }), ConflictException);
  await assert.rejects(g.service.submitFromPlan(f.req, ids.record, { ...input, expectedSourceRevision: 12 }), ConflictException);
  await assert.rejects(g.service.submitFromPlan(f.req, ids.record, { ...input, planRevision: 2 }), NotFoundException);
  await assert.rejects(g.service.submitFromPlan(f.req, ids.record, { ...input, language: "中文" }), ConflictException);
  assert.equal(g.state.generations.length, 1); assert.equal(g.modelCalls.length, 1); assert.equal(f.calls.model.length, 1);
});

test("simulation B43: original generation12 history retains the original request hash and export input after task14", async () => {
  const f = await reusablePlan(); f.task.currentRevision = 12;
  const g = generationHarness(f), made = await g.service.submitFromPlan(f.req, ids.record,
    { ...q(), planId: f.saved.plan.planId, planRevision: 1, expectedSourceRevision: 12, language: "英语", requestKey: "synthetic-original-copy" });
  const original = structuredClone(g.state), originalHash = made.planBinding.requestDigest;
  assert.equal(originalHash, sha256(JSON.stringify(["saved-plan-goal-json/v1", ids.record, 12, "英语", f.saved.plan.planId, 1, f.saved.plan.taskDigest, "e".repeat(64)])));
  f.task.currentRevision = 14;
  const read = await g.service.detailFromPlan(f.req, ids.record, made.generation.id, q());
  assert.equal(read.generation.sourceRevision, 12); assert.equal(read.generation.sourceIsCurrent, false);
  assert.deepEqual(read.planBinding, made.planBinding);
  const exported = await g.service.exportFromPlan(f.req, ids.record, made.generation.id, "1", q());
  assert.equal(exported.source.revision, 12); assert.equal(exported.planBinding.requestDigest, originalHash);
  assert.deepEqual(g.state, original); assert.equal(g.modelCalls.length, 1);
});

test("simulation B43: copy reauthorization rejects content/source/actor/scope changes during IO and before save", async () => {
  const mutations: ((f: Awaited<ReturnType<typeof reusablePlan>>) => void)[] = [
    f => { f.task.currentRevision = 15; f.taskDrafts.set(15, { ...f.task.draft, product: "迟到业务变化" }); },
    f => { f.taskDrafts.set(14, { ...f.task.draft, brief: { ...f.task.draft.brief!, conversation: [] } }); },
    f => { f.flags.sourceDenied = true; }, f => { f.sources[0] = { ...f.sources[0], title: "原私有来源漂移" }; },
    f => { f.scope.workspaceId = "other-workspace"; }, f => { f.scope.memberId = "other-member"; },
  ];
  for (const mutation of mutations) {
    const f = await reusablePlan(), g = generationHarness(f),
      input = { ...q(), planId: f.saved.plan.planId, planRevision: 1, expectedSourceRevision: 14, language: "英语", requestKey: "synthetic-copy-request" };
    g.network(() => mutation(f));
    await assert.rejects(g.service.submitFromPlan(f.req, ids.record, input), error => error instanceof ConflictException || error instanceof ForbiddenException || error instanceof UnauthorizedException);
    assert.equal(g.state.versions.length, 0); assert.equal(g.state.generations[0].runId, null); assert.equal(g.modelCalls.length, 1);
  }
  const f = await reusablePlan(), g = generationHarness(f), made = await g.service.submitFromPlan(f.req, ids.record,
    { ...q(), planId: f.saved.plan.planId, planRevision: 1, expectedSourceRevision: 14, language: "英语", requestKey: "synthetic-copy-request" });
  const history = structuredClone(g.state);
  f.task.currentRevision = 15; f.taskDrafts.set(15, { ...f.task.draft, goal: "推广产品与品牌" });
  await assert.rejects(g.service.saveFromPlan(f.req, ids.record, made.generation.id, { ...q(), expectedResultRevision: 1, text: "业务变化后禁止保存" }), ConflictException);
  assert.deepEqual(g.state, history); assert.equal(g.modelCalls.length, 1);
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
