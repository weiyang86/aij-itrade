import assert from "node:assert/strict";
import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { BusinessQuestionsService } from "./business-questions.service";
import { QUESTION_PROMPT_VERSION, DECISION_PROMPT_VERSION, type DecisionModelPort, type BusinessScope, type QuestionBusinessAccessPort, type QuestionModelPort, type QuestionModelResult, type QuestionSnapshotPort } from "./ports";
import { QUESTIONS, type QuestionId, type QuestionSnapshot } from "./types";
import { DECISIONS, isDecisionId, type DecisionId, type DecisionSnapshot, type SavedSnapshot } from "./decision-types";
import { DEFINITIONS_V2 } from "../business-overview-extension/metrics";

export const req = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, correlationId: "cid-safe" } as unknown as ClientRequest;
export const query = { enterpriseId: "enterprise-A" };
export const create = (questionId: QuestionId = "q2", requestKey = "request-key-0001") => ({ ...query, questionId, requestKey });
export function snapshot(questionId: QuestionId = "q2", empty = false): QuestionSnapshot {
  const def = QUESTIONS[questionId], to = "2026-11-29T00:00:00.000Z";
  return { ...query, asOf: to, from: new Date(Date.parse(to) - def.days * 86400000).toISOString(), to, days: def.days,
    timeZone: "Asia/Shanghai", recordVisibility: "own-or-assigned", synthetic: true,
    metrics: def.metricIds.map((id, i) => ({ id, label: "业务记录", value: empty ? 0 : i + 1, status: "ready",
      definition: "保存记录按原父记录范围统计", timeField: "created_at", dedupKey: "id" })),
    sources: empty ? [] : [{ id: "source-child", recordId: "source-parent", kind: "marketing", title: "已保存任务",
      createdAt: "2026-11-28T00:00:00.000Z", href: "/ai-itrade/marketing", metricId: def.metricIds[0] }],
    sourceRecordIds: empty ? [] : ["source-parent"] };
}
export function output(s: SavedSnapshot = snapshot()) {
  return { summary: "仅为待核实建议，请结合已保存记录人工核对。", observations: s.metrics.map(m => ({ metricId: m.id, value: m.value!, text: "建议核对来源记录与保存口径。" })),
    nextChecks: [{ metricId: s.metrics[0].id, text: "请人工核实相关记录是否完整。" }] };
}
type Row = Record<string, unknown> & { id: string; projectId: string; enterpriseId: string; workspaceId: string; memberId: string; idempotencyKey: string; snapshot: SavedSnapshot };
type SqlCall = { sql: string; values: unknown[] };
export function fixture(decision = false) {
  const rows = new Map<string, Row>(), parents = new Map<string, { owner: string }>();
  const calls: SqlCall[] = [], gates: { action: string; event: string; create?: boolean }[] = [], modelCalls: { kind: string; input: unknown }[] = [];
  let active = false, denied = false, sourceDenied = false, commitDenied = false, next: Partial<QuestionModelResult> = {}, reads = 0, assertions = 0;
  let modelHook: (() => Promise<void>) | undefined, source: SavedSnapshot = decision ? decisionFacts() : snapshot(), runValid = true, traceValid = true;
  const visible = (row: Row) => row.projectId === scope.projectId && row.enterpriseId === scope.enterpriseId
    && row.workspaceId === scope.workspaceId && row.memberId === scope.memberId && parents.get(row.id)?.owner === scope.memberId;
  const raw = async (input: Prisma.Sql | TemplateStringsArray, ...args: unknown[]) => {
    assert.equal(active, true, "SQL belongs to original Gate tx");
    const call = Array.isArray(input) ? { sql: input.join("?"), values: args } : { sql: (input as Prisma.Sql).sql, values: (input as Prisma.Sql).values };
    call.sql = call.sql.replace(/\s+/g, " "); calls.push(call); const v = call.values;
    if (call.sql.includes("pg_advisory_xact_lock")) return [{ locked: true }];
    if (call.sql.startsWith("INSERT INTO ai_itrade_scoped_record")) { parents.set(v[0] as string, { owner: v[6] as string }); return 1; }
    if (call.sql.startsWith("INSERT INTO ai_itrade_business_question")) {
      const row = { id: v[0], projectId: v[1], enterpriseId: v[2], workspaceId: v[3], memberId: v[4], questionId: v[5], idempotencyKey: v[6],
        promptVersion: v[7], snapshot: JSON.parse(v[8] as string), status: v[9], answer: null, runId: null, traceId: null, errorCode: null,
        createdAt: new Date(1000), updatedAt: new Date(1000) } as Row;
      rows.set(row.id, row); return 1;
    }
    if (call.sql.startsWith("SELECT record_id AS id")) return [...rows.values()].filter(r => r.idempotencyKey === v[0] && visible(r)).map(r => ({ id: r.id }));
    if (call.sql.includes("WITH visible AS")) {
      const all = [...rows.values()].filter(r => visible(r) && v.includes(r.questionId)); return [{ total: all.length, ids: all.slice(v.at(-1) as number, (v.at(-1) as number) + (v.at(-2) as number)).map(r => r.id) }];
    }
    if (call.sql.startsWith("SELECT q.record_id")) { const row = rows.get(v[0] as string); return row && visible(row) ? [structuredClone(row)] : []; }
    if (call.sql.startsWith("SELECT ar.id")) return runValid ? [{ id: v[0], status: next.status ?? "succeeded" }] : [];
    if (call.sql.startsWith("SELECT t.id")) return traceValid ? [{ id: v[0], status: next.status ?? "succeeded" }] : [];
    if (call.sql.startsWith("UPDATE ai_itrade_business_question")) {
      const row = rows.get(v[5] as string); if (!row || !visible(row) || (row.runId !== null && row.runId !== v[0])) return 0;
      Object.assign(row, { runId: v[0], traceId: row.traceId ?? v[1], status: v[2], answer: v[3] === null ? null : JSON.parse(v[3] as string), errorCode: v[4], updatedAt: new Date(2000) }); return 1;
    }
    throw new Error("Unexpected SQL " + call.sql);
  };
  const scope: BusinessScope = { tx: { $queryRaw: raw, $executeRaw: raw } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true };
  const access: QuestionBusinessAccessPort = { async run(_r, action, selection, operation) {
    gates.push({ action, event: selection.event, create: selection.create });
    assert.equal(selection.kind, "business-question");
    if (denied || selection.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
    const before = structuredClone([...rows]), parentBefore = structuredClone([...parents]); active = true;
    try {
      const result = await operation(scope);
      if (commitDenied) throw new ServiceUnavailableException();
      if (selection.create) {
        const id = (result as { id: string }).id; assert.equal(parents.get(id)?.owner, scope.memberId, "create returns real self-owned parent id to Gate");
      }
      return result;
    } catch (e) { rows.clear(); parents.clear(); for (const [k, v] of before) rows.set(k, v); for (const [k, v] of parentBefore) parents.set(k, v); throw e; }
    finally { active = false; }
  } };
  const snapshots: QuestionSnapshotPort = {
    async read(_scope, id) { assert.ok(active); reads++; return structuredClone(source.days === QUESTIONS[id].days && source.metrics.every(m => (QUESTIONS[id].metricIds as readonly string[]).includes(m.id)) && source.metrics.length === QUESTIONS[id].metricIds.length ? source as QuestionSnapshot : snapshot(id)); },
    async readDecision(_scope, id) { assert.ok(active); reads++; return structuredClone(source.days === DECISIONS[id].days && source.metrics.length === 8 ? source as DecisionSnapshot : decisionFacts(id)); },
    async assertDecision(_scope, saved) { assert.ok(active); assertions++; if (sourceDenied || (scope.recordVisibility === "own-or-assigned" && saved.recordVisibility === "enterprise")) throw new ForbiddenException(); },
    async assert(_scope, saved) { assert.ok(active); assertions++; if (sourceDenied || (scope.recordVisibility === "own-or-assigned" && saved.recordVisibility === "enterprise")) throw new ForbiddenException(); },
  };
  const modelResult = async (selected?: Row) => {
    assert.equal(active, false, "No model network while Gate/SQL locks are held");
    if (modelHook) await modelHook();
    const savedRow = selected ?? rows.values().next().value;
    const saved = savedRow?.snapshot ?? source;
    return { runId: "run-original", traceId: "trace-original", status: "succeeded", text: JSON.stringify(output(saved)), promptVersion: isDecisionId(savedRow?.questionId) ? DECISION_PROMPT_VERSION : QUESTION_PROMPT_VERSION, ...next } as QuestionModelResult;
  };
  const model: QuestionModelPort & DecisionModelPort = {
    async submit(_ctx, input) { modelCalls.push({ kind: "submit", input }); return modelResult([...rows.values()].find(r => r.idempotencyKey === input.idempotencyKey)); },
    async read(_ctx, id) { modelCalls.push({ kind: "read", input: id }); return modelResult(); },
  };
  return { service: new BusinessQuestionsService(access, snapshots, model, model), scope, rows, parents, calls, gates, modelCalls,
    setSource: (s: SavedSnapshot) => { source = s; }, sourceDeny: () => { sourceDenied = true; }, deny: () => { denied = true; },
    commitDeny: (v: boolean) => { commitDenied = v; }, setNext: (v: Partial<QuestionModelResult>) => { next = v; },
    modelHook: (hook: () => Promise<void>) => { modelHook = hook; }, runInvalid: () => { runValid = false; }, traceInvalid: () => { traceValid = false; },
    snapshotReads: () => reads, assertions: () => assertions };
}

export function decisionFacts(id: DecisionId = "d30", empty = false): DecisionSnapshot {
  const def = DECISIONS[id], to = "2026-11-29T00:00:00.000Z";
  return { ...query, asOf: to, from: new Date(Date.parse(to) - def.days * 86400000).toISOString(), to, days: def.days,
    timeZone: "Asia/Shanghai", recordVisibility: "own-or-assigned", synthetic: true,
    metrics: def.metricIds.map((id, i) => { const {label, definition, timeField, dedupKey} = DEFINITIONS_V2[id];
      return {id, label, definition, timeField, dedupKey, value: empty ? 0 : i + 1, status: "ready"}; }),
    sources: empty ? [] : [{id: "manual-lead", recordId: "source-parent", kind: "lead", title: "已保存线索来源任务", createdAt: "2026-11-28T00:00:00.000Z",
      href: "/ai-itrade/campaigns?leadId=manual-lead&recordId=source-parent", metricId: "lead-records", campaignId: "campaign-A", publicationId: null, status: "new"}],
    sourceRecordIds: empty ? [] : ["source-parent"] };
}
