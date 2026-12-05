import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { MarketingModelResult } from "../model-execution/types";
import { parseSystemInput } from "./dto";
import { excerpt, matches, matchesTime, metadataQuestion, searchIntent } from "./intent";
import { queryBusinessRecords } from "./record-query";
import { SYSTEM_DOMAINS } from "./types";
import { SYSTEM_KNOWLEDGE_AGENT_CODE, SYSTEM_KNOWLEDGE_PROMPT_VERSION, SYSTEM_KNOWLEDGE_SPECIFICATION } from "./prompt";
import type { SystemKnowledgeModel, SystemKnowledgeOwners } from "./ports";
import { SystemKnowledgeSourcesService } from "./sources.service";
import { SystemKnowledgeService, systemKnowledgeKeyPrefix, systemKnowledgeRequestKey } from "./service";

const at = "2026-12-05T01:02:03.000Z", older = "2026-12-03T01:02:03.000Z";
const request = { client: { id: "member-a" }, clientClaims: { sub: "member-a", sessionId: "session-a", tokenVersion: 0 }, headers: {} } as ClientRequest;
const input = (query: string) => ({ enterpriseId: "enterprise-a", query, requestKey: "original-key-0001" });
function fixture(rows: unknown[] = []) {
  let transactionDepth = 0, submits = 0;
  const sql: Prisma.Sql[] = [], lookups: unknown[] = [];
  let readBinding = true;
  const scope = { projectId: "project-a", enterpriseId: "enterprise-a", workspaceId: "workspace-a", memberId: "member-a", role: "user", synthetic: true,
    recordVisibility: "own-or-assigned", tx: {
      $queryRaw: async (q: Prisma.Sql) => { sql.push(q); return rows; },
      aiAgentRun: { findFirst: async (q: { where: { id?: string } }) => { lookups.push(q); return readBinding && q.where.id === "run-a" ? {
        id: "run-a", projectId: "project-a", workspaceId: "workspace-a", memberId: "member-a", agentCode: SYSTEM_KNOWLEDGE_AGENT_CODE,
        idempotencyKey: systemKnowledgeRequestKey(scope, "original-key-0001"), input: { question: "FOB 是什么" },
      } : null; } },
    } } as unknown as BusinessScope;
  const access: BusinessAccessPort = { async run(_r, action, selection, operation) {
    assert.equal(transactionDepth, 0, "owner service must not open a nested Gate transaction");
    assert.equal(selection.enterpriseId, scope.enterpriseId);
    assert.ok(["view", "operate"].includes(action));
    transactionDepth++;
    try { return await operation(scope); } finally { transactionDepth--; }
  } };
  const calls: string[] = [];
  const outside = (name: string) => { assert.equal(transactionDepth, 0); calls.push(name); };
  const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 20 });
  const owners = {
    fileProjectId: () => "file-project-code",
    files: { list: async () => { outside("files"); return page([]); } },
    campaigns: { list: async () => { outside("campaigns"); return page([]); }, detail: async () => { throw new Error("not expected"); }, versions: async () => page([]) },
    leads: { list: async () => { outside("leads"); return page([]); }, detail: async () => { throw new Error("not expected"); } },
    questions: { list: async () => { outside("questions"); return page([]); }, detail: async () => { throw new Error("not expected"); } },
    knowledge: { queryUnified: async () => { outside("queryUnified"); return { result: "REFUSED", citations: [] }; } },
    knowledgeOwner: {
      listQueryableVersionSources: async () => { assert.equal(transactionDepth, 1); calls.push("knowledgeQuerySources"); return page([]); },
      assertQueryAccess: async () => { assert.equal(transactionDepth, 1); }, readAuthorizedVersion: async () => { throw new Error("not expected"); },
    },
  } as unknown as SystemKnowledgeOwners;
  const sources = new SystemKnowledgeSourcesService(access, owners);
  const runs = new Map<string, { question: string; result: MarketingModelResult }>();
  const model: SystemKnowledgeModel = {
    async submit(c, value) {
      assert.equal(transactionDepth, 0, "paid submit must be outside business SQL"); submits++;
      assert.deepEqual(c, { projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId });
      assert.deepEqual(Object.keys(value.input), ["question"]);
      const existing = runs.get(value.idempotencyKey);
      if (existing && existing.question !== value.input.question) throw new ConflictException();
      if (existing) return existing.result;
      const result: MarketingModelResult = { runId: "run-a", status: "queued", promptVersion: SYSTEM_KNOWLEDGE_PROMPT_VERSION };
      runs.set(value.idempotencyKey, { question: value.input.question, result }); return result;
    },
    async read() { assert.equal(transactionDepth, 0); return { runId: "run-a", status: "succeeded", text: "FOB 是一种贸易术语。", promptVersion: SYSTEM_KNOWLEDGE_PROMPT_VERSION }; },
  };
  return { scope, access, owners, sources, model, sql, lookups, calls, runs, submits: () => submits,
    denyRun: () => { readBinding = false; }, service: new SystemKnowledgeService(sources, access, model) };
}
const tradeRow = () => ({ id: "document-a", title: "实际保存标题", draft: { text: "货物：纸餐盒。付款：装船前结清。" }, savedAt: at, operatedAt: at,
  uploadedAt: older, revision: 2, synthetic: true, originalName: "真实贸易合同.pdf", mimeType: "application/pdf", size: 456, fileStatus: "active" });

test("strict selectors reject model/tool/SQL/identity fields and oversized queries", () => {
  assert.equal(parseSystemInput(input("  你好  "), true).query, "你好");
  for (const patch of [{ model: "x" }, { sql: "SELECT 1" }, { memberId: "foreign" }, { query: "" }, { query: "x".repeat(501) }, { requestKey: "short" }, { enterpriseId: ["a"] }])
    assert.throws(() => parseSystemInput({ ...input("问题"), ...patch }, true), BadRequestException);
  assert.throws(() => parseSystemInput({ enterpriseId: "enterprise-a", requestKey: "12345678" }), BadRequestException);
  assert.equal(SYSTEM_KNOWLEDGE_SPECIFICATION.agentCode, SYSTEM_KNOWLEDGE_AGENT_CODE);
  assert.deepEqual(SYSTEM_KNOWLEDGE_SPECIFICATION.inputFields, ["question"]);
});

test("natural listing requests remove the list operation while retaining filenames and topic terms", () => {
  for (const query of ["请列出知识资料文件名", "列出我的知识资料文件名", "请列出最近保存的贸易文档文件名"]) {
    assert.equal(metadataQuestion(query), true); assert.deepEqual(searchIntent(query).terms, []);
  }
  assert.deepEqual(searchIntent("请列出 ABC-001.pdf 的文件名").terms, ["abc-001.pdf"]);
  assert.deepEqual(searchIntent("请列出 FOB 知识资料文件名").terms, ["fob"]);
});

test("a natural knowledge filename listing reaches original query/read owners without searching for the operation or submitting AI", async () => {
  const f = fixture(), unified: unknown[] = []; let reads = 0;
  f.owners.knowledge.queryUnified = async (_r, raw) => {
    unified.push(raw); return { result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] };
  };
  f.owners.knowledgeOwner.listQueryableVersionSources = async (_c, page) => ({ ...page, total: 1, items: [{ documentId: "knowledge-list-a",
    documentCode: "listing", title: "已保存知识资料.pdf", sourceRevision: 1, sourceDigest: "a".repeat(64), authorMemberId: f.scope.memberId, savedAt: at }] });
  f.owners.knowledgeOwner.readAuthorizedVersion = async (c, ref, permission, assertAuthority) => {
    reads++; assert.equal(permission, "workspace.knowledge.query"); assert.equal(ref.currentOnly, true); await assertAuthority();
    return { documentId: ref.documentId, documentCode: "listing", sourceRevision: 1, sourceDigest: "a".repeat(64), authorMemberId: c.memberId,
      title: "已保存知识资料.pdf", content: "合成知识原文，不含请求操作词。", savedAt: at };
  };
  const answer = await f.service.query(request, input("请列出知识资料文件名"));
  assert.deepEqual(unified, [{ enterpriseId: "enterprise-a", query: "资料" }]); assert.equal(reads, 1);
  assert.deepEqual(answer.citations.map(c => c.id), ["knowledge-list-a"]); assert.match(answer.answer, /已保存知识资料\.pdf/);
  assert.equal(answer.chat, undefined); assert.equal(answer.general, undefined); assert.equal(f.submits(), 0);
});

test("recent/personal document intent never searches the whole sentence as a title or invokes the model", async () => {
  const f = fixture([tradeRow()]), q = "刚才我存储的贸易文档是什么文档";
  const intent = searchIntent(q);
  assert.equal(intent.personal, true); assert.equal(intent.recent, true); assert.deepEqual(intent.terms, []);
  const answer = await f.service.query(request, input(q));
  assert.equal(answer.systemStatus, "records"); assert.equal(f.submits(), 0);
  assert.match(answer.answer, /真实贸易合同.pdf/);
  assert.equal(answer.citations[0].uploadedAt, older); assert.equal(answer.citations[0].savedAt, at);
  assert.equal(answer.citations[0].file?.size, 456); assert.match(answer.citations[0].excerpt, /装船前结清/);
  assert.ok(!f.sql[0].values.includes(q));
  assert.match(f.sql[0].text, /actor_member_id/); assert.match(f.sql[0].text, /ORDER BY\s+COALESCE\(v.created_at,r.created_at\) DESC/);
  assert.match(f.sql[0].text, /f.owner_id=r.owner_member_id/); assert.match(f.sql[0].text, /f.uploader_id=r.owner_member_id/);
});

test("recent questions retain explicit identifiers and filenames while ordinary Chinese wording separates from FOB", async () => {
  const specific = searchIntent("最近我保存的FOB合同是什么");
  assert.ok(specific.terms.includes("fob")); assert.ok(specific.terms.includes("合同"));
  assert.equal(matches("CIF 合同", specific), false); assert.equal(matches("FOB 合同", specific), true);
  assert.deepEqual(searchIntent("请介绍FOB是什么").terms, ["fob"]);
  const named = searchIntent("最近保存的 ABC-001.pdf 是什么文件");
  assert.deepEqual(named.terms, ["abc-001.pdf"]); assert.equal(matches("另一个.pdf", named), false);
  assert.deepEqual(searchIntent("最近我保存的贸易文档.pdf是什么文件").terms, ["贸易文档.pdf"]);
  assert.deepEqual(searchIntent("ABC.pdf上传时间是什么").terms, ["abc.pdf"]);
  const yesterday = searchIntent("昨天我上传的FOB合同", new Date("2026-12-05T01:00:00.000Z"));
  assert.equal(yesterday.from, "2026-12-03T16:00:00.000Z"); assert.equal(yesterday.to, "2026-12-04T16:00:00.000Z");
  assert.equal(matchesTime(at, yesterday), false); assert.equal(matchesTime("2026-12-04T01:00:00.000Z", yesterday), true);
  const f = fixture([tradeRow()]); await queryBusinessRecords(f.scope, named, true, "file-project-code");
  assert.ok(f.sql[0].values.includes("abc-001.pdf"));
  assert.ok(!f.sql[0].values.includes("最近保存的 ABC-001.pdf 是什么文件"));
});

test("title, fields, original filename and version text use bound SQL with original ACL and scope predicates", async () => {
  const f = fixture([tradeRow()]);
  await queryBusinessRecords(f.scope, searchIntent("查找贸易合同 装船前结清 %_'"), true, "file-project-code");
  const q = f.sql[0];
  for (const fragment of ["r.project_id", "r.enterprise_id", "r.status = 'active'", "r.synthetic", "ai_itrade_record_assignment", "jsonb_path_query_array(v.draft", "jsonb_path_query_array(t.draft", "f.original_name"])
    assert.ok(q.text.includes(fragment), fragment);
  for (const value of [f.scope.projectId, f.scope.enterpriseId, f.scope.memberId]) assert.ok(q.values.includes(value));
  assert.ok(q.values.includes("file-project-code"), "FileAsset namespace must use the original server project CODE, independently of the business profile ID");
  assert.ok(!q.text.includes("装船前结清"));
  for (const term of searchIntent("查找贸易合同 装船前结清 %_'").terms) assert.ok(q.values.includes(term));
  assert.ok(!q.text.includes("LIKE"));
  await queryBusinessRecords(f.scope, searchIntent("我刚上传的贸易文档"), true, "file-project-code");
  assert.match(f.sql[1].text, /f.id IS NOT NULL/); assert.match(f.sql[1].text, /ORDER BY\s+f.created_at DESC/);
  assert.match(excerpt("a".repeat(900) + "付款条件：分三期。", ["付款条件"]), /分三期/);
});

test("all enumerated business domains combine original owners sequentially and query-only knowledge sources", async () => {
  const f = fixture();
  const own = f.owners as unknown as { knowledgeOwner: { listQueryableVersionSources: SystemKnowledgeOwners["knowledgeOwner"]["listQueryableVersionSources"]; readAuthorizedVersion: SystemKnowledgeOwners["knowledgeOwner"]["readAuthorizedVersion"] } };
  own.knowledgeOwner.listQueryableVersionSources = async () => ({ items: [{ documentId: "knowledge-a", documentCode: "code", title: "FOB 规则", sourceRevision: 1,
    sourceDigest: "a".repeat(64), authorMemberId: f.scope.memberId, savedAt: at }], total: 1, page: 1, pageSize: 20 });
  own.knowledgeOwner.readAuthorizedVersion = async (c, ref, permission, assertAuthority) => {
    assert.equal(permission, "workspace.knowledge.query"); assert.equal(c.memberId, f.scope.memberId); assert.equal(ref.currentOnly, true);
    await assertAuthority();
    return { documentId: ref.documentId, documentCode: "code", sourceRevision: 1, title: "FOB 规则", content: "FOB 依据是真实保存原文。", savedAt: at,
      authorMemberId: c.memberId, sourceDigest: "a".repeat(64) };
  };
  const answer = await f.service.query(request, input("FOB 是什么"));
  assert.deepEqual(answer.coverage.map(c => c.domain), SYSTEM_DOMAINS);
  assert.deepEqual(f.calls, ["files", "campaigns", "leads", "queryUnified", "questions"]);
  assert.equal(answer.citations[0].source, "本人知识资料 · 当前已保存原文版本");
  assert.equal(answer.citations[0].savedAt, at); assert.equal(f.submits(), 0);
});

test("no personal record is a factual empty result; denied/error/incomplete retrieval cannot turn into empty or general knowledge", async () => {
  const f = fixture();
  for (const q of ["刚才我保存的贸易文档是什么", "昨天上传了什么文件", "我的文件有哪些"] ) {
    assert.equal((await f.service.query(request, input(q))).systemStatus, "no_records");
  }
  assert.equal(f.submits(), 0);
  f.owners.files.list = async () => { throw new ForbiddenException(); };
  await assert.rejects(f.service.query(request, input("我的文件有哪些")), ForbiddenException);
  f.owners.files.list = async () => { throw new ServiceUnavailableException(); };
  await assert.rejects(f.service.query(request, input("我的文件有哪些")), ServiceUnavailableException);
  f.owners.files.list = async () => ({ items: [], total: 101, page: 1, pageSize: 20 });
  const partial = await f.service.query(request, input("my file unknown"));
  assert.equal(partial.systemStatus, "incomplete"); assert.equal(partial.general, undefined); assert.equal(f.submits(), 0);
});

test("personal activity and lead records use actual creator/version actors rather than another visible member's last update", async () => {
  const f = fixture();
  f.owners.campaigns.list = async () => ({ items: [
    { id: "campaign-mine", enterpriseId: "enterprise-a", taskId: "task-a", generationId: "g-a", resultRevision: 1, sourceTaskRevision: 1,
      revision: 2, status: "draft", heading: "本人活动", createdByMemberId: "member-b", createdAt: older, updatedAt: at, synthetic: true },
    { id: "campaign-other", enterpriseId: "enterprise-a", taskId: "task-a", generationId: "g-a", resultRevision: 1, sourceTaskRevision: 1,
      revision: 1, status: "draft", heading: "他人活动", createdByMemberId: "member-b", createdAt: at, updatedAt: at, synthetic: true },
  ], total: 2, page: 1, pageSize: 20 });
  f.owners.campaigns.detail = async (_r, id) => ({ campaign: (await f.owners.campaigns.list(request, {})).items.find(c => c.id === id)!,
    template: { heading: id === "campaign-mine" ? "本人保存的活动" : "他人活动", body: "真实活动正文", ctaText: "查看" }, sourceText: "原业务文案" });
  f.owners.campaigns.versions = async (_r, id) => ({ campaignId: id, items: [{ revision: 1, template: { heading: "历史活动", body: "历史原文", ctaText: "查看" },
    actorMemberId: id === "campaign-mine" ? "member-a" : "member-b", createdAt: older }], total: 1, page: 1, pageSize: 20 });
  const activity = await f.service.query(request, input("最近我保存的活动有哪些"));
  assert.deepEqual(activity.citations.map(c => c.id), ["campaign-mine"]); assert.equal(activity.citations[0].operatedAt, older);
  f.owners.leads.list = async () => ({ items: [{ id: "lead-a", enterpriseId: "enterprise-a", publicationId: null, campaignId: "campaign-mine", sourceRecordId: "task-a",
    source: "manual", recordedByMemberId: "member-b", recordedByName: "其他录入人", contactName: "合成联系人", email: "synthetic@example.test", company: "合成企业",
    phone: "", message: "原始留言", consent: null, consentAt: null, status: "new", note: "跟进内容", revision: 2, synthetic: true, createdAt: older, updatedAt: at }], total: 1, page: 1, pageSize: 20 });
  f.owners.leads.detail = async () => ({ lead: (await f.owners.leads.list(request, {})).items[0], changes: [
    { revision: 2, status: "new", note: "本人跟进", actorMemberId: "member-a", createdAt: at },
  ] });
  const lead = await f.service.query(request, input("我最近操作的线索是什么"));
  assert.equal(lead.citations[0].id, "lead-a"); assert.equal(lead.citations[0].operatedAt, at);
  assert.match(lead.citations[0].href, /campaignId=campaign-mine&leadId=lead-a/); assert.equal(f.submits(), 0);
});

test("an ordinary 21-file library is searched in one original bounded page and missing chat is explicit", async () => {
  const f = fixture(); let requestedSize = 0;
  f.owners.files.list = async q => {
    requestedSize = q.pageSize;
    return { page: q.page, pageSize: q.pageSize, total: 21, items: Array.from({ length: 21 }, (_, i) => ({
      id: `synthetic-file-${i}`, originalName: `合成资料${i}.pdf`, mimeType: "application/pdf", size: 100, status: "active", createdAt: new Date(older),
    })) };
  };
  const answer = await f.service.query(request, input("解释zqkunknown998877"));
  assert.equal(requestedSize, 100); assert.equal(answer.systemStatus, "incomplete");
  assert.equal(answer.coverage.find(c => c.domain === "files")?.status, "searched");
  assert.equal(answer.chat?.code, "MODEL_NOT_CONFIGURED"); assert.equal(f.submits(), 0);
});

test("legacy general reads keep original Run, exact prompt, server label and enterprise-scoped key", async () => {
  const f = fixture();
  const read = await f.service.read(request, "run-a", { enterpriseId: f.scope.enterpriseId });
  assert.equal(read.systemStatus, "not_rechecked"); assert.equal(read.general?.runId, "run-a"); assert.deepEqual(read.citations, []);
  const lookup = f.lookups[0] as { where: { idempotencyKey: { startsWith: string }; memberId: string; agentCode: { in: string[] } } };
  assert.equal(lookup.where.idempotencyKey.startsWith, systemKnowledgeKeyPrefix(f.scope)); assert.equal(lookup.where.memberId, f.scope.memberId);
  assert.ok(lookup.where.agentCode.in.includes(SYSTEM_KNOWLEDGE_AGENT_CODE));
  assert.notEqual(systemKnowledgeRequestKey(f.scope, "key-12345"), systemKnowledgeRequestKey({ ...f.scope, enterpriseId: "enterprise-b" }, "key-12345"));
  f.denyRun(); await assert.rejects(f.service.read(request, "run-a", { enterpriseId: f.scope.enterpriseId }), NotFoundException);
});

test("missing chat never silently uses the old blind general model; legacy output is still whitelisted", async () => {
  const f = fixture();
  const missing = new SystemKnowledgeService(f.sources, f.access);
  assert.equal((await missing.query(request, input("FOB 是什么"))).chat?.code, "MODEL_NOT_CONFIGURED");
  f.model.submit = async () => { throw new HttpException({ code: "MODEL_REQUEST_LIMIT_REACHED" }, 429); };
  const limited = await f.service.query(request, input("FOB 是什么"));
  assert.equal(limited.systemStatus, "incomplete"); assert.equal(limited.chat?.code, "MODEL_NOT_CONFIGURED");
  f.model.read = async () => ({ runId: "run-a", status: "succeeded", text: "一般说明", promptVersion: SYSTEM_KNOWLEDGE_PROMPT_VERSION,
    citations: [{ filename: "fake.pdf", uploadedAt: "yesterday" }] } as MarketingModelResult);
  const whitelisted = await f.service.read(request, "run-a", { enterpriseId: f.scope.enterpriseId });
  assert.deepEqual(whitelisted.citations, []); assert.ok(!JSON.stringify(whitelisted).includes("fake.pdf"));
  f.model.read = async () => ({ runId: "foreign-run", status: "succeeded", text: "wrong", promptVersion: SYSTEM_KNOWLEDGE_PROMPT_VERSION });
  await assert.rejects(f.service.read(request, "run-a", { enterpriseId: f.scope.enterpriseId }), ServiceUnavailableException);
});
