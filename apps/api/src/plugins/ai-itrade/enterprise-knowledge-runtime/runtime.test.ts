import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { AsyncLocalStorage } from "node:async_hooks";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime.service";
import { parseKnowledgeAnswer, projectKnowledgeInput } from "./projection";
import { ENTERPRISE_KNOWLEDGE_PROMPT_VERSION as VERSION } from "./prompt";
import type { BindKnowledgeRun, KnowledgeModelInput, KnowledgeModelResult, KnowledgeOwnerContext, KnowledgeQuestion,
  KnowledgeRuntimeAccess, KnowledgeRuntimeModel, KnowledgeRuntimeOwner, KnowledgeRuntimeScope, PreparedKnowledgeQuestion, SettleKnowledgeQuestion } from "./types";

const qid = "c1234567890123456789012345";
const scope = { projectId: "project", workspaceId: "workspace", enterpriseId: "enterprise", memberId: "member" };
const claims = { sub: "member", sessionId: "session", tokenVersion: 1 };
const date = "2026-11-29T00:00:00.000Z";
test("selected-source internal runtime delegates exact source then uses the original phased execution", async () => {
  const h = fixture();
  let selected = 0;
  h.owner.submitSelectedQuestion = async (context, input) => {
    selected++; assert.equal(input.documentId, qid); assert.equal(input.revision, 1);
    return h.owner.submitQuestion(context, { query: input.query, idempotencyKey: input.idempotencyKey });
  };
  const q = await h.service.submitSelected(h.request, { enterpriseId: scope.enterpriseId, query: "交付与支持条款是什么？",
    idempotencyKey: "selected-runtime", documentId: qid, revision: 1 });
  assert.equal(selected, 1); assert.equal(q.id, qid); assert.ok(h.events.includes("model-submit"));
  await assert.rejects(h.service.submitSelected(h.request, { enterpriseId: scope.enterpriseId, query: "x",
    idempotencyKey: "x", documentId: qid, revision: 0 }), status(400));
  delete h.owner.submitSelectedQuestion;
  await assert.rejects(h.service.submitSelected(h.request, { enterpriseId: scope.enterpriseId, query: "x",
    idempotencyKey: "x", documentId: qid, revision: 1 }), status(503));
});
function prepared(): PreparedKnowledgeQuestion {
  return { questionId: qid, query: "交付与支持条款是什么？", aiRunId: null, runtimeJobId: null, promptVersion: null,
    evidence: { result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1, citations: [{ documentId: "private-document", documentCode: "private-code",
      title: "private-title", excerpt: "交付期为三周。支持联系 synth@example.com。", evidenceCoverage: 1, updatedAt: date,
      locations: [{ start: 0, end: 32, text: "交付期为三周。支持联系 synth@example.com。" }] }] },
    sources: [{ documentId: "private-document", revision: 1, updatedAt: date }] };
}
const status = (value: number) => (e: unknown) => e instanceof HttpException && e.getStatus() === value;
function response(input: KnowledgeModelInput, answer = "资料注明交付期为三周。") {
  const payload = JSON.parse(input.input.evidenceJson) as { sources: { source: string; excerpt: string }[] };
  return JSON.stringify({ answer, citations: payload.sources.map(s => ({ source: s.source, quote: s.excerpt })) });
}

/** Explicit Gate/owner/AiCenter substitutes, not PostgreSQL or a real supplier. */
function fixture() {
  const businessTransaction = new AsyncLocalStorage<boolean>();
  let gateTail = Promise.resolve();
  let depth = 0, allowed = true, sourceValid = true, sourceVersionValid = true, originalSessionValid = true;
  let submits = 0, reads = 0, settlements = 0, paidRuns = 0, modelStatus: KnowledgeModelResult["status"] = "queued";
  let runId = "original-run", jobId = "original-job", traceId: string | undefined = "original-trace", unknown = false;
  let beforeModel: (() => void) | undefined, afterModel: (() => void) | undefined, text: ((input: KnowledgeModelInput) => string) = response;
  let p = prepared();
  let currentScope = { ...scope };
  let question: KnowledgeQuestion = { id: qid, status: "queued", answer: null, citations: p.evidence.citations,
    refusalCode: null, failureCode: null, idempotentReplay: false, createdAt: date, updatedAt: date };
  const request = { client: { id: claims.sub, nickname: "test", email: null }, clientClaims: { ...claims }, correlationId: "cid-test" } as unknown as ClientRequest;
  const tx = {} as Prisma.TransactionClient;
  const events: string[] = [], chargedKeys = new Set<string>();
  const check = (c: KnowledgeOwnerContext) => {
    assert.ok(depth > 0); assert.equal(businessTransaction.getStore(), true); assert.equal(c.tx, tx); assert.equal(c.visibility, "own"); assert.deepEqual(c.claims, claims);
    assert.equal(c.memberId, claims.sub); assert.equal(c.enterpriseId, scope.enterpriseId);
    if (!allowed) throw new HttpException("permission revoked", 403);
    if (!sourceValid) throw new HttpException("source unavailable", 404);
    if (!sourceVersionValid) throw new HttpException("source changed", 409);
  };
  const access: KnowledgeRuntimeAccess = { run: async <T>(_r: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "enterprise-knowledge"; event: string;
  }, fn: (s: KnowledgeRuntimeScope) => Promise<T>) => {
    assert.equal(selection.kind, "enterprise-knowledge"); assert.equal(selection.enterpriseId, scope.enterpriseId);
    assert.equal(action, selection.event === "enterprise-knowledge.question-read" ? "view" : "operate");
    // Substitute the original per-Workspace advisory transaction serialization. Provider work
    // must run after this lock is released, allowing other requests to enter the same Gate.
    const previous = gateTail;
    let release = () => {};
    gateTail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    if (!allowed) { release(); throw new HttpException("permission revoked", 403); }
    const oldP = structuredClone(p), oldQuestion = structuredClone(question);
    events.push("gate:" + selection.event); depth++;
    try { return await businessTransaction.run(true, () => fn({ ...currentScope, tx })); }
    catch (error) { p = oldP; question = oldQuestion; throw error; }
    finally { depth--; events.push("commit"); release(); }
  } };
  const owner: KnowledgeRuntimeOwner = {
    submitQuestion: async (c, input) => {
      check(c); events.push("intent"); assert.equal(input.query, "交付与支持条款是什么？");
      return structuredClone(question);
    },
    readQuestion: async c => { check(c); events.push("owner-read"); return structuredClone(question); },
    prepareQuestion: async c => {
      check(c); if (!originalSessionValid) throw new HttpException("original session revoked", 401);
      events.push("prepare"); return structuredClone(p);
    },
    bindRun: async (c, _id, input: BindKnowledgeRun) => {
      check(c); if (!originalSessionValid) throw new HttpException("original session revoked", 401); events.push("bind");
      if (p.aiRunId && (p.aiRunId !== input.runId || p.runtimeJobId !== input.jobId || p.promptVersion !== input.promptVersion)) throw new HttpException("run conflict", 409);
      p = { ...p, aiRunId: input.runId, runtimeJobId: input.jobId, promptVersion: input.promptVersion };
      if (question.status === "queued") question = { ...question, status: "running" };
      return structuredClone(question);
    },
    settleQuestion: async (c, _id, input: SettleKnowledgeQuestion) => {
      check(c); if (!originalSessionValid) throw new HttpException("original session revoked", 401); events.push("settle");
      assert.equal(input.runId, p.aiRunId); assert.equal(input.traceId, traceId);
      if (question.status === "answered") throw new Error("must not overwrite accepted result");
      settlements++; question = { ...question, status: input.status, answer: input.answer ?? null, failureCode: input.failureCode ?? null };
      return structuredClone(question);
    }
  };
  const modelResult = (input: KnowledgeModelInput): KnowledgeModelResult => ({ runId, jobId, status: modelStatus, promptVersion: VERSION,
    ...(traceId === undefined ? {} : { traceId }), ...(modelStatus === "succeeded" ? { text: text(input) } : {}),
    ...(modelStatus === "failed" ? { errorCode: unknown ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED" } : {}) });
  const model: KnowledgeRuntimeModel = {
    submit: async (context, input) => {
      assert.notEqual(businessTransaction.getStore(), true, "model submit must be outside its Gate transaction"); assert.equal(context.memberId, claims.sub);
      beforeModel?.(); submits++; events.push("model-submit");
      if (!chargedKeys.has(input.idempotencyKey)) { chargedKeys.add(input.idempotencyKey); paidRuns++; }
      afterModel?.(); return modelResult(input);
    },
    read: async (_context, id, input) => {
      assert.notEqual(businessTransaction.getStore(), true, "model read/reconciliation must be outside its Gate transaction"); assert.equal(id, p.aiRunId);
      beforeModel?.(); reads++; events.push("model-read"); afterModel?.(); return modelResult(input);
    }
  };
  const service = new EnterpriseKnowledgeRuntimeService(access, owner, model);
  return { service, request, events, owner, model,
    submit: () => service.submit(request, { enterpriseId: scope.enterpriseId, query: "交付与支持条款是什么？", idempotencyKey: "intent-key" }),
    read: () => service.read(request, qid, { enterpriseId: scope.enterpriseId }),
    refresh: () => service.refresh(request, qid, { enterpriseId: scope.enterpriseId }),
    bind: () => { p = { ...p, aiRunId: runId, runtimeJobId: jobId, promptVersion: VERSION }; question = { ...question, status: "running" }; },
    refuse: () => { p = { ...p, sources: [], evidence: { result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] } };
      question = { ...question, status: "refused", citations: [], refusalCode: "INSUFFICIENT_EVIDENCE" }; },
    revoke: () => { allowed = false; }, invalidateSource: () => { sourceValid = false; }, changeSource: () => { sourceVersionValid = false; },
    revokeOriginalSession: () => { originalSessionValid = false; },
    setModel: (v: KnowledgeModelResult["status"], uncertain = false) => { modelStatus = v; unknown = uncertain; },
    setTrace: (v: string | undefined) => { traceId = v; }, setRun: (v: string, j = jobId) => { runId = v; jobId = j; },
    setText: (v: (input: KnowledgeModelInput) => string) => { text = v; },
    accept: () => { question = { ...question, status: "answered", answer: "already accepted" }; },
    replacePrepared: (value: PreparedKnowledgeQuestion) => { p = value; },
    setScope: (value: typeof scope) => { currentScope = value; },
    afterModel: (v: () => void) => { afterModel = v; }, beforeModel: (v: () => void) => { beforeModel = v; },
    counts: () => ({ submits, reads, settlements, paidRuns }), question: () => question, prepared: () => p,
  };
}

test("three-stage intent -> committed Gate -> original model -> fresh Gate bind/settle; complete original citations retained", async () => {
  const f = fixture(); f.setModel("succeeded"); const q = await f.submit();
  assert.equal(q.status, "answered"); assert.equal(q.answer, "资料注明交付期为三周。");
  assert.deepEqual(q.citations, prepared().evidence.citations); assert.ok(q.citations[0].excerpt.includes("synth@example.com"));
  assert.deepEqual(f.counts(), { submits: 1, reads: 0, settlements: 1, paidRuns: 1 });
  const io = f.events.indexOf("model-submit"); assert.equal(f.events[io - 1], "commit");
  assert.ok(f.events.indexOf("bind") > io); assert.ok(f.events.indexOf("settle") > f.events.indexOf("bind"));
  assert.ok(f.events.includes("gate:enterprise-knowledge.question-settle"));
});
test("empty original evidence refuses with no prepare, model, Run or settlement", async () => {
  const f = fixture(); f.refuse(); assert.equal((await f.submit()).status, "refused");
  assert.deepEqual(f.counts(), { submits: 0, reads: 0, settlements: 0, paidRuns: 0 }); assert.ok(!f.events.includes("prepare"));
});
test("ordinary GET of pending intent never creates a missing Run; explicit POST refresh may submit", async () => {
  const f = fixture(); assert.equal((await f.read()).status, "queued"); assert.equal(f.counts().submits, 0);
  assert.equal((await f.refresh()).status, "running"); assert.equal(f.counts().submits, 1);
  await f.read(); assert.equal(f.counts().submits, 1); assert.equal(f.counts().reads, 1);
});
test("accepted answers and terminal failures are owner-only historical reads with zero extra model traffic", async () => {
  for (const s of ["succeeded", "failed"] as const) {
    const f = fixture(); f.setModel(s); await f.submit(); const before = f.counts();
    await f.read(); await f.refresh(); await f.submit(); assert.deepEqual(f.counts(), before);
    f.invalidateSource(); await assert.rejects(f.read(), status(404)); assert.deepEqual(f.counts(), before);
  }
});
test("identity, enterprise authorization, source visibility/version and original session fail before any model submission", async () => {
  for (const invalid of [(f: ReturnType<typeof fixture>) => f.revoke(), (f: ReturnType<typeof fixture>) => f.invalidateSource(),
    (f: ReturnType<typeof fixture>) => f.changeSource(), (f: ReturnType<typeof fixture>) => f.revokeOriginalSession(),
    (f: ReturnType<typeof fixture>) => { f.request.clientClaims = { ...claims, sub: "other" }; }]) {
    const f = fixture(); invalid(f); await assert.rejects(f.submit()); assert.equal(f.counts().submits, 0); assert.equal(f.counts().settlements, 0);
  }
});
test("already consumed original Run remains charged when post-submit revocation prevents bind", async () => {
  const f = fixture(); f.afterModel(f.revoke); await assert.rejects(f.submit(), status(403));
  assert.equal(f.counts().paidRuns, 1); assert.equal(f.prepared().aiRunId, null); assert.equal(f.counts().settlements, 0);
});
test("source, original session and identity invalidated after consumed submission prevent binding and settlement", async () => {
  for (const code of [404, 409, 401]) {
    const f = fixture(); f.setModel("succeeded");
    f.afterModel(code === 404 ? f.invalidateSource : code === 409 ? f.changeSource : f.revokeOriginalSession);
    await assert.rejects(f.submit(), status(code)); assert.equal(f.counts().paidRuns, 1); assert.equal(f.counts().settlements, 0);
  }
  const f = fixture(); f.afterModel(() => { f.request.clientClaims = { ...claims, sessionId: "new-session" }; });
  await assert.rejects(f.submit(), status(401)); assert.equal(f.counts().paidRuns, 1); assert.equal(f.prepared().aiRunId, null);
});
test("post-read source/permission loss cannot settle an already bound successful Run", async () => {
  for (const code of [403, 404, 409]) {
    const f = fixture(); f.bind(); f.setModel("succeeded"); f.afterModel(code === 403 ? f.revoke : code === 404 ? f.invalidateSource : f.changeSource);
    await assert.rejects(f.read(), status(code)); assert.equal(f.question().status, "running"); assert.equal(f.counts().settlements, 0);
    assert.equal(f.prepared().aiRunId, "original-run"); assert.equal(f.counts().submits, 0);
  }
});
test("queued/running Runs remain pending; unknown keeps original Run/Trace and never triggers retry", async () => {
  const f = fixture(); await f.submit(); f.setModel("running"); assert.equal((await f.read()).status, "running");
  f.setModel("failed", true); const q = await f.refresh(); assert.equal(q.status, "failed"); assert.equal(q.failureCode, "MODEL_OUTCOME_UNKNOWN");
  assert.equal(f.prepared().aiRunId, "original-run"); const before = f.counts(); await f.read(); await f.refresh(); assert.deepEqual(f.counts(), before);
});
test("missing terminal Trace is explained without fabricated settlement, refund or automatic resubmission", async () => {
  const f = fixture(); f.setModel("succeeded"); f.setTrace(undefined);
  const q = await f.submit(); assert.equal(q.status, "running"); assert.equal(q.runtime?.errorCode, "KNOWLEDGE_MODEL_TRACE_UNAVAILABLE");
  await f.read(); assert.equal(f.counts().submits, 1); assert.equal(f.counts().settlements, 0); assert.equal(f.counts().paidRuns, 1);
});
test("strict format failure records failed question while original successful Run and consumption remain", async () => {
  const f = fixture(); f.setModel("succeeded"); f.setText(() => '{"answer":"fabricated","citations":[{"source":"x","quote":"invented"}]}');
  const q = await f.submit(); assert.equal(q.status, "failed"); assert.equal(q.failureCode, "KNOWLEDGE_MODEL_FORMAT_INVALID");
  assert.equal(f.counts().paidRuns, 1); await f.refresh(); assert.equal(f.counts().submits, 1);
});
test("changed Run/Job/prompt binding rejects before settlement; no old Run can replace the bound result", async () => {
  for (const j of [false, true]) {
    const f = fixture(); f.bind(); f.setModel("succeeded"); f.setRun(j ? "original-run" : "old-run", j ? "different-job" : "original-job");
    await assert.rejects(f.read(), status(409)); assert.equal(f.counts().settlements, 0);
  }
  const f = fixture(); f.bind();
  f.replacePrepared({ ...f.prepared(), promptVersion: "old-prompt" });
  await assert.rejects(f.read(), status(409)); assert.equal(f.counts().reads, 0);
});
test("concurrent accepted answer wins over a late failed Run projection", async () => {
  const f = fixture(); f.bind(); f.setModel("failed"); f.afterModel(f.accept);
  const result = await f.read(); assert.equal(result.answer, "already accepted"); assert.equal(result.status, "answered");
  assert.equal(f.counts().settlements, 0); assert.equal(f.counts().submits, 0);
});
test("fresh scope and evidence must still match the authorized frozen intent after provider work", async () => {
  const f = fixture(); f.afterModel(() => f.setScope({ ...scope, workspaceId: "different-workspace" }));
  await assert.rejects(f.submit(), status(403)); assert.equal(f.counts().settlements, 0); assert.equal(f.counts().paidRuns, 1);
  const g = fixture(); g.afterModel(() => g.replacePrepared({ ...g.prepared(), query: "different saved query" }));
  await assert.rejects(g.submit(), status(409)); assert.equal(g.counts().settlements, 0);
});
test("same intent concurrent submits share stable original idempotency key and one charged Run", async () => {
  const f = fixture(); f.setModel("succeeded"); const results = await Promise.all([f.submit(), f.submit()]);
  assert.ok(results.every(r => r.status === "answered")); assert.equal(f.counts().paidRuns, 1); assert.equal(f.counts().settlements, 1);
  assert.equal(f.prepared().aiRunId, "original-run");
});
test("raw client evidence, Run, Job, claims, prompt and allowSubmit fields are never accepted", async () => {
  for (const key of ["evidence", "sources", "runId", "jobId", "claims", "memberId", "promptVersion", "allowSubmit", "query"]) {
    const f = fixture(); await assert.rejects(f.service.refresh(f.request, qid, { enterpriseId: "enterprise", [key]: "forged" }), status(400));
    assert.equal(f.events.length, 0); assert.equal(f.counts().submits, 0);
  }
});
test("caller mutation after first await cannot swap the original saved question or enterprise", async () => {
  const f = fixture(); const body = { enterpriseId: "enterprise", query: "交付与支持条款是什么？", idempotencyKey: "intent-key" };
  const pending = f.service.submit(f.request, body); body.enterpriseId = "other"; body.query = "forged"; body.idempotencyKey = "new-key";
  await pending; assert.equal(f.counts().paidRuns, 1);
});
test("model input comes from authorized saved owner evidence, never an old client draft", async () => {
  const f = fixture(); f.owner.submitQuestion = async () => f.question();
  f.model.submit = async (_context, input) => {
    assert.equal(input.input.questionText, f.prepared().query); assert.ok(!input.input.questionText.includes("old client draft"));
    assert.ok(input.input.evidenceJson.includes("[EMAIL]"));
    return { runId: "original-run", jobId: "original-job", status: "queued", promptVersion: VERSION };
  };
  const result = await f.service.submit(f.request, { enterpriseId: "enterprise", query: "old client draft", idempotencyKey: "intent-key" });
  assert.equal(result.status, "running");
});

test("bounded projection keeps every source and strips metadata, uses original masking, marks excerpt limit", () => {
  const p = prepared(); const projected = projectKnowledgeInput(scope, p); const payload = JSON.parse(projected.input.evidenceJson);
  assert.deepEqual(Object.keys(projected.input), ["questionText", "evidenceJson"]); assert.equal(payload.sources[0].source, "a");
  assert.ok(payload.sources[0].excerpt.includes("[EMAIL]"));
  for (const secret of [scope.enterpriseId, scope.memberId, "private-document", "private-code", "private-title", "synth@example.com"]) assert.ok(!projected.input.evidenceJson.includes(secret));
  const all = Array.from({ length: 5 }, (_, i) => ({ ...p.evidence.citations[0], documentId: "doc-" + i, excerpt: '"\\😀'.repeat(400) }));
  const large = projectKnowledgeInput(scope, { ...p, evidence: { ...p.evidence, citations: all }, sources: all.map(c => ({ documentId: c.documentId, revision: 1, updatedAt: c.updatedAt })) });
  const bounded = JSON.parse(large.input.evidenceJson); assert.ok(large.input.evidenceJson.length <= 2000); assert.equal(bounded.sources.length, 5);
  assert.ok(bounded.excerptLimit < 300); assert.equal(new Set(bounded.sources.map((s: { source: string }) => s.source)).size, 5);
  assert.notEqual(projectKnowledgeInput({ ...scope, enterpriseId: "other" }, p).idempotencyKey, projected.idempotencyKey);
});
test("projection refuses inconsistent saved source collections rather than silently dropping sources", () => {
  const p = prepared();
  assert.throws(() => projectKnowledgeInput(scope, { ...p, sources: [] }), status(409));
  assert.throws(() => projectKnowledgeInput(scope, { ...p, sources: [{ ...p.sources[0], updatedAt: "changed" }] }), status(409));
});
test("strict answer accepts exact masked excerpts and rejects invented/unmasked/substrings/duplicate labels/keys/extras", () => {
  const input = projectKnowledgeInput(scope, prepared()); assert.equal(parseKnowledgeAnswer(response(input), input), "资料注明交付期为三周。");
  const supplied = JSON.parse(input.input.evidenceJson).sources[0].excerpt;
  const citation = { source: "a", quote: supplied };
  for (const bad of [
    "```json\n" + response(input) + "\n```", response(input) + " trailing", "\u00a0" + response(input), JSON.stringify({ answer: "x", citations: [] }),
    JSON.stringify({ answer: "x", citations: [{ source: "a", quote: prepared().evidence.citations[0].excerpt }] }),
    JSON.stringify({ answer: "x", citations: [{ source: "a", quote: supplied.slice(0, 3) }] }),
    JSON.stringify({ answer: "x", citations: [{ source: "z", quote: supplied }] }), JSON.stringify({ answer: "x", citations: [citation, citation] }),
    JSON.stringify({ answer: "x", citations: [{ ...citation, documentId: "private-document" }] }),
    JSON.stringify({ answer: "x", citations: [citation], extra: "hidden" }), JSON.stringify({ answer: "x".repeat(1501), citations: [citation] }),
    '{"answer":"first","answer":"second","citations":' + JSON.stringify([citation]) + '}',
    '{"answer":"x","citations":[{"source":"a","source":"a","quote":' + JSON.stringify(supplied) + '}]}'
  ]) assert.throws(() => parseKnowledgeAnswer(bad, input), status(409));
});
