import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { parseKnowledgeCsv } from "../../aij-ai/knowledge-csv-parser";
import { retrieveKnowledgeEvidence } from "../../aij-ai/ai-knowledge-retrieval";
import { EnterpriseKnowledgeController } from "./enterprise-knowledge.controller";
import { KnowledgeCreateDto, KnowledgeDocumentsDto, KnowledgeSubmitDto, KnowledgeUpdateDto, knowledgeInput } from "./enterprise-knowledge.dto";
import { EnterpriseKnowledgeService } from "./enterprise-knowledge.service";
import type { EnterpriseKnowledgeAccess, EnterpriseKnowledgeOwner, KnowledgeOwnerContext, KnowledgeScope } from "./owner.port";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const id = "cknowledgedocument000001";
const request = { client: { id: "member-trusted" }, clientClaims: { sub: "member-trusted", sessionId: "session-trusted", tokenVersion: 3 },
  headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, correlationId: "cid-test",
  workspaceContext: { workspaceId: "forged-workspace" } } as unknown as ClientRequest;
const enterprise = { enterpriseId: "enterprise-A" };
function fixture() {
  const calls: { name: string; context: KnowledgeOwnerContext; args: unknown[] }[] = [];
  const gates: { action: string; selection: unknown }[] = [];
  const tx = {} as Prisma.TransactionClient;
  let denied = false, conflict = false, patch: Partial<KnowledgeScope> = {};
  const owner = new Proxy({} as EnterpriseKnowledgeOwner, { get(_target, name: string) {
    return async (context: KnowledgeOwnerContext, ...args: unknown[]) => {
      assert.equal(context.tx, tx); calls.push({ name, context, args });
      if (conflict) throw new ConflictException();
      return {};
    };
  } });
  const access: EnterpriseKnowledgeAccess = { async run(_request, action, selection, operation) {
    gates.push({ action, selection }); if (denied) throw new ForbiddenException();
    return operation({ tx, projectId: "project-trusted", workspaceId: "workspace-trusted", memberId: "member-trusted", enterpriseId: "enterprise-A", ...patch });
  } };
  const service = new EnterpriseKnowledgeService(access, owner);
  return { calls, gates, service, controller: new EnterpriseKnowledgeController(service, new ConfigService({ webUrl: "http://localhost:3655" })),
    deny: () => { denied = true; }, conflict: () => { conflict = true; }, scope: (p: Partial<KnowledgeScope>) => { patch = p; } };
}

test("strict raw DTO rejects workspace/actor/owner/prototype injection, null optionals and oversized UTF8", () => {
  const valid = { ...enterprise, documentCode: "test-source", title: "合成资料", content: "synthetic support response" };
  assert.equal(knowledgeInput(KnowledgeCreateDto, valid).content, valid.content);
  for (const key of ["workspaceId", "memberId", "ownerMemberId", "permissions", "createdByMemberId", "visibility", "__proto__", "constructor", "prototype"]) {
    assert.throws(() => knowledgeInput(KnowledgeCreateDto, { ...valid, [key]: "forged" }), BadRequestException);
  }
  assert.throws(() => knowledgeInput(KnowledgeCreateDto, { ...valid, content: "文".repeat(23000) }), BadRequestException);
  assert.throws(() => knowledgeInput(KnowledgeCreateDto, { ...valid, documentCode: "test-source\n" }), BadRequestException);
  assert.throws(() => knowledgeInput(KnowledgeUpdateDto, { ...enterprise, expectedUpdatedAt: "2026-11-29T00:00:00.000Z" }), BadRequestException);
  assert.throws(() => knowledgeInput(KnowledgeUpdateDto, { ...enterprise, expectedUpdatedAt: "2026-11-29T00:00:00.000Z", title: null }), BadRequestException);
  assert.throws(() => knowledgeInput(KnowledgeSubmitDto, { ...enterprise, query: "  ", idempotencyKey: "key" }), BadRequestException);
  assert.deepEqual({ ...knowledgeInput(KnowledgeDocumentsDto, { ...enterprise, page: "2" }) }, { ...enterprise, page: 2, pageSize: 20, status: "all" });
});

test("all fixed events delegate to original owner in same trusted tx with own visibility", async () => {
  const f = fixture(), s = f.service;
  const version = "2026-11-29T00:00:00.000Z";
  await s.list(request, enterprise); await s.create(request, { ...enterprise, documentCode: "safe-source", title: "合成", content: "正文" });
  await s.importFile(request, { ...enterprise, documentCode: "safe-import", title: "合成导入" }, { originalname: "synthetic.csv", mimetype: "text/csv", size: 3, buffer: Buffer.from("csv") });
  await s.read(request, id, enterprise); await s.update(request, id, { ...enterprise, expectedUpdatedAt: version, status: "inactive" });
  await s.query(request, { ...enterprise, query: "response support" }); await s.source(request, id, { ...enterprise, query: "response support", expectedUpdatedAt: version });
  await s.submitQuestion(request, { ...enterprise, query: "response support", idempotencyKey: "same-key" });
  await s.listQuestions(request, enterprise); await s.readQuestion(request, id, enterprise); await s.citation(request, id, id, enterprise);
  assert.deepEqual(f.calls.map(c => c.name), ["list", "create", "importFile", "read", "update", "query", "source", "submitQuestion", "listQuestions", "readQuestion", "citation"]);
  for (const c of f.calls) {
    assert.equal(c.context.visibility, "own"); assert.equal(c.context.workspaceId, "workspace-trusted");
    assert.equal(c.context.memberId, "member-trusted"); assert.deepEqual(c.context.claims, request.clientClaims);
  }
  assert.deepEqual(f.gates.map(g => g.action), ["view", "operate", "operate", "view", "operate", "view", "view", "operate", "view", "view", "view"]);
  assert.deepEqual(f.gates[0].selection, { ...enterprise, kind: "enterprise-knowledge", event: "enterprise-knowledge.list" });
  assert.deepEqual(f.calls[4].args, [id, { expectedUpdatedAt: version, status: "inactive" }]);
});

test("missing identity, foreign Gate scope, Gate rejection and owner conflict fail closed", async () => {
  const f = fixture();
  assert.throws(() => f.service.list({} as ClientRequest, enterprise), UnauthorizedException);
  f.scope({ workspaceId: "", memberId: "another" }); await assert.rejects(f.service.list(request, enterprise), ServiceUnavailableException);
  assert.equal(f.calls.length, 0); f.scope({}); f.deny();
  await assert.rejects(f.service.list(request, enterprise), ForbiddenException); assert.equal(f.calls.length, 0);
  const conflict = fixture(); conflict.conflict(); await assert.rejects(conflict.service.update(request, id, { ...enterprise, title: "未提交", expectedUpdatedAt: "2026-11-29T00:00:00.000Z" }), ConflictException);
});

test("actual controller enforces original browser origin and declares fixed audit metadata", async () => {
  const f = fixture();
  assert.throws(() => f.controller.create({ ...request, headers: { origin: "https://foreign.example" } } as ClientRequest,
    { ...enterprise, documentCode: "safe", title: "合成", content: "正文" }), ForbiddenException);
  assert.equal(f.calls.length, 0);
  const descriptor = Reflect.getMetadata(ITRADE_ENTRY_AUDIT, EnterpriseKnowledgeController.prototype.submitQuestion);
  assert.deepEqual(descriptor, { kind: "enterprise-knowledge", action: "operate", event: "enterprise-knowledge.question-submit" });
  assert.throws(() => f.service.importFile(request, { ...enterprise, documentCode: "safe", title: "合成" }, { buffer: Buffer.alloc(1), size: 2, originalname: "a.txt", mimetype: "text/plain" }), BadRequestException);
});

test("three synthetic topics use real original CSV parser and lexical evidence; unrelated query refuses", () => {
  const csv = readFileSync(join(__dirname, "fixtures/three-topics.csv"), "utf8");
  const content = parseKnowledgeCsv(csv), documents = [{ id, documentCode: "synthetic-topics", title: "合成三主题资料", content }];
  assert.match(content, /Row 1/); assert.match(content, /Row 3/);
  for (const query of ["售后响应时限", "样品交付周期", "付款结算条款"]) {
    const evidence = retrieveKnowledgeEvidence(query, documents);
    assert.equal(evidence.result, "EVIDENCE_FOUND"); assert.equal(evidence.citations[0].documentId, id);
    assert.ok(evidence.citations[0].excerpt.length); assert.ok(evidence.evidenceCoverage >= 0.5);
  }
  assert.equal(retrieveKnowledgeEvidence("unrelated aerospace", documents).result, "REFUSED");
});
