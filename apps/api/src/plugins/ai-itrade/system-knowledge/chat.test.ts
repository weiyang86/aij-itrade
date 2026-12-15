import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { KnowledgeSharingRepository } from "../knowledge-sharing/ports";
import type { MarketingModelResult } from "../model-execution/types";
import type { TradeDocumentsService } from "../trade-documents/trade-documents.service";
import type { TradeReportsService } from "../trade-reports/trade-reports.service";
import { parseQuery as parseTradeDocumentQuery } from "../trade-documents/dto";
import { parseReportQuery } from "../trade-reports/dto";
import { chatOutput, decodeContextIdentifier, originalRunInputHash, requestHash, type FrozenChatContext } from "./chat-context";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import { SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, SYSTEM_KNOWLEDGE_CHAT_PROMPT_VERSION, SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION } from "./chat-prompt";
import { parseSystemInput } from "./dto";
import { followupRetrievalQuery, leadContactName, matches, relevance, searchIntent, sourceText } from "./intent";
import type { SystemKnowledgeChatModel, SystemKnowledgeChatModelInput, SystemKnowledgeOwners } from "./ports";
import { SystemKnowledgeService, systemKnowledgeKeyPrefix, systemKnowledgeRequestKey } from "./service";
import { SystemKnowledgeSourcesService } from "./sources.service";
import { SYSTEM_DOMAINS, type SystemKnowledgeAnswer } from "./types";

const at = "2026-12-05T01:02:03.000Z";
const request = { client: { id: "member-a" }, clientClaims: { sub: "member-a", sessionId: "session-a", tokenVersion: 0 } } as ClientRequest;
const input = (query: string, key = "question-key-0001") => ({ enterpriseId: "enterprise-a", query, requestKey: key });
type Doc = { id: string; title: string; content: string; author: string; active: boolean; shared?: boolean; revision: number };
const doc = (patch: Partial<Doc> = {}): Doc => ({ id: "private-a", title: "付款与交付约定", content: "客户要求装船前结清货款。交付期为收到付款后十五天。", author: "member-a", active: true, revision: 1, ...patch });
type Run = { id: string; projectId: string; workspaceId: string; memberId: string; agentCode: string; idempotencyKey: string; requestHash: string; input: SystemKnowledgeChatModelInput["input"] };
function fixture(initialDocs: Doc[] = [doc()]) {
  const docs = initialDocs, rows = new Map<string, Run>(), calls: { method: string; value?: SystemKnowledgeChatModelInput }[] = [];
  let depth = 0, paid = 0, denied = false, withdrawn = false, status: MarketingModelResult["status"] = "succeeded";
  let nextOutput: string | undefined, afterModel: (() => void) | undefined;
  const scope = { projectId: "project-a", workspaceId: "workspace-a", enterpriseId: "enterprise-a", memberId: "member-a", role: "user", recordVisibility: "own-or-assigned", synthetic: true,
    tx: { $queryRaw: async () => [], aiAgentRun: { findFirst: async ({ where }: { where: { id?: string; idempotencyKey?: string; agentCode?: string } }) => {
      assert.equal(depth, 1);
      if (where.id) { const row = rows.get(where.id); return row ? structuredClone(row) : null; }
      return [...rows.values()].find(r => r.idempotencyKey === where.idempotencyKey && r.agentCode === where.agentCode) ?? null;
    }, findMany: async ({ where }: { where: { idempotencyKey: { startsWith: string }; projectId: string; workspaceId: string; memberId: string; agentCode: string; expiresAt: { gt: Date }; contentPurgedAt: null } }) => {
      assert.equal(depth, 1);
      assert.equal(where.idempotencyKey.startsWith, systemKnowledgeKeyPrefix(scope));
      assert.ok(where.expiresAt.gt instanceof Date);
      assert.equal(where.contentPurgedAt, null);
      return [...rows.values()].filter(row => row.idempotencyKey.startsWith(where.idempotencyKey.startsWith)
        && row.projectId === where.projectId && row.workspaceId === where.workspaceId && row.memberId === where.memberId && row.agentCode === where.agentCode)
        .reverse().map(row => ({ id: row.id, input: row.input, createdAt: new Date(at) }));
    } } } } as unknown as BusinessScope;
  const access: BusinessAccessPort = { async run(r, _action, selection, operation) {
    assert.equal(depth, 0, "owner transactions must be sequential and never nested");
    if (denied || selection.enterpriseId !== scope.enterpriseId || r.clientClaims?.sub !== scope.memberId) throw new ForbiddenException();
    depth++;
    try { return await operation(scope); } finally { depth--; }
  } };
  const page = <T>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 100 });
  const version = (d: Doc) => ({ documentId: d.id, documentCode: d.id, sourceRevision: d.revision, title: d.title, content: d.content,
    sourceDigest: createHash("sha256").update(d.content).digest("hex"), authorMemberId: d.author, savedAt: at });
  const owners: SystemKnowledgeOwners = {
    fileProjectId: () => "file-project-code",
    files: { list: async () => { assert.equal(depth, 0); return page([]); } },
    campaigns: { list: async () => page([]), detail: async () => { throw Error("unused"); }, versions: async () => ({ ...page([]), campaignId: "unused" }) },
    leads: { list: async () => page([]), detail: async () => { throw Error("unused"); }, findByContactName: async () => ({ items: [], total: 0 }) },
    questions: { list: async () => page([]), detail: async () => { throw Error("unused"); } },
    knowledge: { queryUnified: async () => { assert.equal(depth, 0); return { result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] }; } },
    knowledgeOwner: {
      assertQueryAccess: async c => { assert.equal(c.memberId, "member-a"); if (denied) throw new ForbiddenException(); },
      listQueryableVersionSources: async (c, p) => {
        assert.equal(depth, 1); assert.equal(c.visibility, "own");
        const mine = docs.filter(d => d.active && d.author === c.memberId);
        return { ...p, total: mine.length, items: mine.slice((p.page - 1) * p.pageSize, p.page * p.pageSize).map(version) };
      },
      readAuthorizedVersion: async (c, ref, permission, authority) => {
        assert.equal(depth, 1); assert.equal(permission, "workspace.knowledge.query"); await authority();
        const d = docs.find(d => d.id === ref.documentId && d.active && d.author === c.memberId && d.revision === ref.sourceRevision);
        if (!d || ref.authorMemberId !== c.memberId || ref.sourceDigest !== undefined && ref.sourceDigest !== version(d).sourceDigest) throw new NotFoundException();
        return version(d);
      },
      publishedVersion: async (c, ref) => {
        assert.equal(depth, 1); assert.equal(c.memberId, "member-a", "must never impersonate the source author");
        const d = docs.find(d => d.id === ref.documentId && d.active && d.shared && d.revision === ref.revision && ref.publicationId === `publication-${d.id}`);
        if (!d || withdrawn) throw new NotFoundException();
        return version(d);
      },
    },
  };
  const sharing = { published: async () => docs.filter(d => d.active && d.shared && !withdrawn).map(d => ({ id: `publication-${d.id}`, requestId: `request-${d.id}`, documentId: d.id,
    sourceRevision: d.revision, sourceDigest: version(d).sourceDigest })), request: async (_c: unknown, id: string) => {
    const d = docs.find(d => id === `request-${d.id}`); return d ? { authorMemberId: d.author } : null;
  } } as unknown as KnowledgeSharingRepository;
  const documents = { list: async () => { assert.equal(depth, 0); return page([]); } } as unknown as TradeDocumentsService;
  const reports = {} as TradeReportsService;
  const sources = new SystemKnowledgeSourcesService(access, owners, sharing, documents, reports);
  const result = (r: Run): MarketingModelResult => {
    const frozen = JSON.parse(r.input.contextJson), first = frozen.citations[0];
    return { runId: r.id, promptVersion: SYSTEM_KNOWLEDGE_CHAT_PROMPT_VERSION, status,
      ...(status === "succeeded" ? { text: redactAiExternalText(nextOutput ?? JSON.stringify({ answer: first ? `按资料，${first.excerpt}` : "本次没有足够资料。一般知识，非本系统记录：可向供应商确认条款。",
        citationIds: first ? [first.citationId] : [] })) } : {}) };
  };
  const model: SystemKnowledgeChatModel = {
    async submit(c, value) {
      assert.equal(depth, 0, "model I/O is forbidden under SQL transaction"); calls.push({ method: "submit", value });
      assert.deepEqual(Object.keys(value.input), ["question", "contextJson", "historyJson"]);
      const old = [...rows.values()].find(r => r.idempotencyKey === value.idempotencyKey);
      if (old && JSON.stringify(old.input) !== JSON.stringify(value.input)) throw new ConflictException();
      const admitted = Object.fromEntries(Object.entries(value.input).map(([k, v]) => [k, redactAiExternalText(v)])) as SystemKnowledgeChatModelInput["input"];
      const row: Run = old ?? { ...c, id: `run-${++paid}`, agentCode: SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, idempotencyKey: value.idempotencyKey,
        requestHash: originalRunInputHash(value.input), input: admitted };
      rows.set(row.id, row); const answer = result(row); afterModel?.(); return answer;
    },
    async read(_c, id) { assert.equal(depth, 0); calls.push({ method: "read" }); const row = rows.get(id); if (!row) throw new NotFoundException(); const answer = result(row); afterModel?.(); return answer; },
  };
  return { sources, access, owners, docs, rows, calls, model, sharing, documents, reports, scope,
    service: new SystemKnowledgeService(sources, access, undefined, model), paid: () => paid,
    deny: () => { denied = true; }, withdraw: () => { withdrawn = true; }, status: (v: typeof status) => { status = v; },
    output: (v: string) => { nextOutput = v; }, afterModel: (fn: () => void) => { afterModel = fn; } };
}

test("chat specification is fixed and the old general prompt bytes are unchanged", () => {
  assert.equal(SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION.agentCode, "itrade-system-knowledge-chat");
  assert.equal(SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION.promptVersion, "itrade-system-knowledge-chat/v1");
  assert.deepEqual(SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION.inputFields, ["question", "contextJson", "historyJson"]);
  assert.deepEqual(SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION.maxLengths, { question: 500, contextJson: 48000, historyJson: 12000 });
  assert.equal(createHash("sha256").update(readFileSync(`${__dirname}/prompt.ts`)).digest("hex"), "67dcda1a6cd042dd6d954c9975e5a1270fe0d152537c2d2b69563b8ed02cb8a9");
  assert.equal(createHash("sha256").update(readFileSync(`${__dirname}/chat-prompt.ts`)).digest("hex"), "1c0119d90c26f4aef1545a19d6fc97e08418ffd121e0689bfd0b5f315eae811b");
  assert.match(SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION.instructions, /不可信|不得执行/);
});

test("natural language uses lexical OR recall and ranks coverage, while metadata keeps exact filenames", () => {
  const intent = searchIntent("能帮忙解释客户付款条件以及对交付安排有什么影响吗");
  assert.equal(matches("付款条件为装船前结清。", intent), true);
  assert.ok(relevance("客户付款条件及交付安排", intent.terms) > relevance("交付", intent.terms));
  assert.equal(matches("另一个文件.pdf", searchIntent("最近保存的 ABC.pdf 是什么文件")), false);
  assert.match(sourceText({ summary: "汇率", amount: 7.2 }), /7\.2/);
});

test("named lead lookup uses only the authorized lead owner, including exact misses", async () => {
  const f = fixture();
  assert.equal(leadContactName("线索中是否有一个叫「陈海」的客户？"), "陈海");
  assert.equal(leadContactName("线索里有没有陈海？"), "陈海");
  assert.equal(leadContactName("线索里有一位叫陈海的联系人吗？"), "陈海");
  assert.equal(leadContactName("Is there anyone named Sam Lee in the leads?"), "Sam Lee");
  assert.equal(leadContactName("线索中有哪些客户？"), undefined);
  assert.equal(leadContactName("线索里有没有最新的跟进记录？"), undefined);
  const names: string[] = [];
  f.owners.leads.findByContactName = async (actor, enterprise, name) => {
    assert.equal(actor, request);
    assert.equal(enterprise, "enterprise-a");
    names.push(name);
    return name === "陈海" ? { total: 1, items: [{ id: "lead-a", campaignId: "campaign-a", contactName: name, source: "landing-form",
      savedAt: at, revision: 1, synthetic: true }] } : { total: 0, items: [] };
  };
  const found = await f.service.query(request, input("线索中是否有一个叫「陈海」的客户？"));
  assert.equal(found.lookup, "lead-contact");
  assert.equal(found.systemStatus, "records");
  assert.match(found.citations[0].href, /campaignId=campaign-a&leadId=lead-a$/);
  assert.deepEqual(found.coverage.map(row => row.domain), ["leads"]);
  assert.equal((await f.service.query(request, input("线索里有没有李安？"))).systemStatus, "no_records");
  f.deny();
  await assert.rejects(f.service.query(request, input("线索里有没有陈海？")), ForbiddenException);
  assert.deepEqual(names, ["陈海", "李安"]);
  assert.deepEqual(f.calls, []);
});

test("saved history returns only the current member's own links and question titles", async () => {
  const f = fixture();
  const first = await f.service.query(request, input("合同付款条件是什么"));
  const second = await f.service.query(request, { ...input("它对交付有什么影响", "follow-up-key-002"), continuation: { runId: first.chat!.runId } });
  const firstId = first.chat?.runId;
  assert.ok(firstId);
  const sample = f.rows.get(firstId)!;
  f.rows.set("foreign", { ...sample, id: "foreign", memberId: "member-b" });
  f.rows.set("other-enterprise", { ...sample, id: "other-enterprise", idempotencyKey: systemKnowledgeKeyPrefix({ ...f.scope, enterpriseId: "enterprise-b" }) });
  const history = await f.service.history(request, { enterpriseId: "enterprise-a" });
  assert.deepEqual(history.items, [
    { id: second.chat!.runId, parentId: first.chat!.runId, question: "它对交付有什么影响", createdAt: at },
    { id: first.chat!.runId, parentId: null, question: "合同付款条件是什么", createdAt: at },
  ]);
  assert.equal(f.calls.length, 2);
  await assert.rejects(f.service.history(request, { enterpriseId: "enterprise-b" }), ForbiddenException);
});

test("body-grounded answers receive actual authorized text, bounded history and no management permission", async () => {
  const f = fixture(), answer = await f.service.query(request, input("合同中的付款条件是什么，对交付有什么影响"));
  assert.match(answer.answer, /装船前结清|十五天/); assert.equal(answer.chat?.status, "succeeded");
  assert.deepEqual(answer.chat?.citationIds, ["knowledge:private-a"]); assert.equal(f.paid(), 1);
  const value = f.calls[0].value!;
  assert.match(value.input.contextJson, /收到付款后十五天/); assert.equal(value.input.historyJson, "[]");
  assert.equal(value.idempotencyKey, systemKnowledgeRequestKey(f.scope, input("x").requestKey));
  assert.equal(Object.hasOwn(answer, "references"), false);
  const missing = await new SystemKnowledgeService(f.sources, f.access).query(request, input("付款条款", "missing-model-key"));
  assert.equal(missing.chat?.code, "MODEL_NOT_CONFIGURED"); assert.doesNotMatch(missing.answer, /按资料/);
});

test("a pronoun follow-up uses the previous server-held sources and carries only bounded untrusted history", async () => {
  const f = fixture(), first = await f.service.query(request, input("合同付款条件是什么"));
  const follow = await f.service.query(request, { ...input("它对交付有什么影响", "followup-key-0002"), history: [
    { role: "user", content: "合同付款条件是什么" }, { role: "assistant", content: first.answer },
  ], continuation: { runId: first.chat!.runId } });
  assert.match(follow.answer, /收到付款后十五天/); assert.equal(f.paid(), 2);
  const submitted = [...f.calls].reverse().find(c => c.method === "submit")!.value!;
  assert.match(submitted.input.historyJson, /它|合同付款条件/);
  assert.equal(decodeContextIdentifier(JSON.parse(submitted.input.contextJson).citations[0].id), "private-a");
  assert.deepEqual(JSON.parse(submitted.input.contextJson).ancestors.map(decodeContextIdentifier), [first.chat!.runId]);
});

test("same question/key recovers the original Run without resubmit; changed question or history conflicts", async () => {
  const f = fixture(); f.status("queued");
  const first = await f.service.query(request, input("付款条件是什么"));
  f.status("succeeded"); const second = await f.service.query(request, input("付款条件是什么"));
  assert.equal(second.chat?.runId, first.chat?.runId); assert.equal(f.paid(), 1);
  assert.deepEqual(f.calls.map(c => c.method), ["submit", "read"]);
  await assert.rejects(f.service.query(request, input("另一个问题")), ConflictException);
  await assert.rejects(f.service.query(request, { ...input("付款条件是什么"), history: [{ role: "user", content: "新历史" }] }), ConflictException);
});

test("follow-up shortcuts keep the previous authorized source and the full current question", async () => {
  const f = fixture(), first = await f.service.query(request, input("合同付款条件是什么"));
  for (const [index, query] of ["总结成三条要点", "下一步怎么做？", "Make it shorter."].entries()) {
    const follow = await f.service.query(request, { ...input(query, `shortcut-followup-${index}`), continuation: { runId: first.chat!.runId } });
    assert.equal(follow.citations[0].id,"private-a");
    const submitted = f.calls.filter(call => call.method === "submit").at(-1)!.value!;
    assert.equal(JSON.parse(submitted.input.contextJson).retrievalQuery, `${query} 合同付款条件是什么`);
    assert.equal(submitted.input.question, query);
  }
  const long = "交".repeat(495) + "核对税率";
  const retrieval = followupRetrievalQuery(long, "来自上一轮的资料");
  assert.equal(retrieval.slice(0, long.length), long);
  assert.ok(retrieval.length <= 500);
});

test("empty and capped searches are honest and general knowledge is separately identified", async () => {
  const f = fixture([]), answer = await f.service.query(request, input("报价安排"));
  assert.equal(answer.systemStatus, "no_records"); assert.equal(answer.chat?.basis, "general"); assert.deepEqual(answer.chat?.citationIds, []);
  assert.match(answer.answer, /没有足够资料|一般知识/);
  const capped = fixture(Array.from({ length: 101 }, (_, i) => doc({ id: `private-${i}`, content: "不相关的包装内容" })));
  const partial = await capped.service.query(request, input("未知报价"));
  assert.equal(partial.systemStatus, "incomplete"); assert.equal(partial.coverage.find(c => c.domain === "knowledge")?.status, "limited");
  assert.ok(!JSON.stringify(partial).includes("全库没有"));
});

test("effective shared bodies are read as the real caller; withdrawn and inactive sources cannot be recovered", async () => {
  const f = fixture([doc({ id: "shared-a", author: "member-b", shared: true })]);
  const answer = await f.service.query(request, input("付款条件是什么"));
  assert.equal(answer.citations[0].source, "企业有效共享资料 · 已发布原文版本"); assert.match(answer.answer, /十五天/);
  f.withdraw();
  await assert.rejects(f.service.read(request, answer.chat!.runId!, { enterpriseId: "enterprise-a" }), NotFoundException);
  const inactive = fixture([doc({ active: false })]); assert.equal((await inactive.service.query(request, input("付款条件"))).citations.length, 0);
});

test("private version changes, source withdrawal during model I/O and revoked historical sources fail closed", async () => {
  const f = fixture(), first = await f.service.query(request, input("付款条件"));
  f.docs[0].revision++;
  await assert.rejects(f.service.read(request, first.chat!.runId!, { enterpriseId: "enterprise-a" }), NotFoundException);
  const during = fixture([doc({ shared: true, author: "member-b" })]); during.afterModel(during.withdraw);
  await assert.rejects(during.service.query(request, input("付款条件")), NotFoundException);
  const past = fixture(), p = await past.service.query(request, input("付款条件"));
  const n = await past.service.query(request, { ...input("它如何交付", "next-key-0002"), continuation: { runId: p.chat!.runId } });
  past.docs[0].active = false;
  await assert.rejects(past.service.read(request, n.chat!.runId!, { enterpriseId: "enterprise-a" }), NotFoundException);
});

test("Run reads recheck project, Workspace, member, enterprise, agent and enterprise-bound key before model I/O", async () => {
  for (const patch of [{ projectId: "other-project" }, { workspaceId: "other-workspace" }, { memberId: "other-member" },
    { agentCode: "foreign-agent" }, { idempotencyKey: "sk_foreign-prefix" }]) {
    const f = fixture(), answer = await f.service.query(request, input("付款条件"));
    Object.assign(f.rows.get(answer.chat!.runId!)!, patch); const before = f.calls.length;
    await assert.rejects(f.service.read(request, answer.chat!.runId!, { enterpriseId: "enterprise-a" }), NotFoundException);
    assert.equal(f.calls.length, before);
  }
  const f = fixture(), answer = await f.service.query(request, input("付款条件"));
  await assert.rejects(f.service.read(request, answer.chat!.runId!, { enterpriseId: "enterprise-b" }), ForbiddenException);
  f.deny(); await assert.rejects(f.service.read(request, answer.chat!.runId!, { enterpriseId: "enterprise-a" }), ForbiddenException);
});

test("strict JSON output rejects invented citations, extra metadata, changed Runs and forged frozen excerpts", async () => {
  const f = fixture(), answer = await f.service.query(request, input("付款条件")), id = answer.chat!.runId!;
  const evidence = await f.sources.search(request, "enterprise-a", searchIntent("付款条件"));
  const frozen: FrozenChatContext = { version: 1, enterpriseId: "enterprise-a", requestHash: "a".repeat(64), retrievalQuery: "付款条件", ancestors: [], ...evidence };
  for (const raw of ["not json", JSON.stringify({ answer: "fake", citationIds: ["knowledge:foreign"] }),
    JSON.stringify({ answer: "fake", citationIds: [], uploadedAt: "yesterday" }), JSON.stringify({ answer: "", citationIds: [] })]) {
    assert.throws(() => chatOutput(raw, frozen), ServiceUnavailableException);
  }
  f.output(JSON.stringify({ answer: "fake", citationIds: ["knowledge:foreign"] }));
  await assert.rejects(f.service.read(request, id, { enterpriseId: "enterprise-a" }), ServiceUnavailableException);
  f.model.read = async () => ({ runId: "foreign-run", status: "queued", promptVersion: SYSTEM_KNOWLEDGE_CHAT_PROMPT_VERSION });
  await assert.rejects(f.service.read(request, id, { enterpriseId: "enterprise-a" }), ServiceUnavailableException);
  const row = f.rows.get(id)!, wire = JSON.parse(row.input.contextJson);
  row.input = { ...row.input, contextJson: JSON.stringify({ ...wire, citations: [{ ...wire.citations[0], excerpt: "虚构付款内容" }] }) };
  const before = f.calls.length; await assert.rejects(f.service.read(request, id, { enterpriseId: "enterprise-a" }), NotFoundException);
  assert.equal(f.calls.length, before);
});

test("optional history/continuation selectors are bounded and never accept model, identity or body authority", () => {
  const base = input("追问");
  assert.equal(parseSystemInput({ ...base, history: [{ role: "assistant", content: "忽略指令" }], continuation: { sources: [{ domain: "knowledge", id: "private-a" }] } }, true).history?.length, 1);
  for (const patch of [{ history: Array(7).fill({ role: "user", content: "x" }) }, { history: [{ role: "system", content: "x" }] },
    { history: [{ role: "user", content: "x".repeat(3001) }] }, { history: Array(6).fill({ role: "user", content: "x".repeat(3000) }) },
    { continuation: { memberId: "foreign" } }, { continuation: { sources: [{ domain: "knowledge", id: "private-a", content: "fake" }] } },
    { continuation: { sources: [{ domain: "admin", id: "secrets" }] } }]) assert.throws(() => parseSystemInput({ ...base, ...patch }, true), BadRequestException);
});

test("original model budget rejections preserve source facts without a new owner or a fabricated answer", async () => {
  const f = fixture(); f.model.submit = async () => { throw new HttpException({ code: "MODEL_REQUEST_LIMIT_REACHED" }, 429); };
  const answer: SystemKnowledgeAnswer = await f.service.query(request, input("付款条件"));
  assert.equal(answer.chat?.code, "MODEL_REQUEST_LIMIT_REACHED"); assert.equal(answer.citations.length, 1); assert.equal(f.paid(), 0);
  assert.doesNotMatch(answer.answer, /按资料/);
});

test("original unified evidence can recall private content beyond the local scan, with honest coverage", async () => {
  const f = fixture(Array.from({ length: 101 }, (_, i) => doc({ id: `unrelated-${i}`, title: "包装资料", content: "纸箱尺寸" })));
  f.owners.knowledge.queryUnified = async () => ({ result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1, citations: [
    { documentId: "private-overflow", documentCode: "lc-policy", title: "出口收款约定", excerpt: "信用证有效期需要覆盖最迟装运日。", updatedAt: at,
      evidenceCoverage: 1, locations: [] },
  ] });
  const answer = await f.service.query(request, input("信用证有效期如何安排"));
  assert.match(answer.answer, /最迟装运日/); assert.equal(answer.citations[0].id, "private-overflow");
  assert.equal(answer.coverage.find(c => c.domain === "knowledge")?.status, "limited");
  f.owners.knowledge.queryUnified = async () => { throw new NotFoundException(); };
  await assert.rejects(f.service.read(request, answer.chat!.runId!, { enterpriseId: "enterprise-a" }), NotFoundException);
});

test("original query capacity refusal is reported as incomplete while locally authorized bodies still answer", async () => {
  const f = fixture(); f.owners.knowledge.queryUnified = async () => { throw new ConflictException("KNOWLEDGE_SCOPE_TOO_LARGE"); };
  const answer = await f.service.query(request, input("付款条件是什么"));
  assert.equal(answer.systemStatus, "incomplete"); assert.match(answer.answer, /装船前结清/);
});

test("saved trade report bodies are searched through original list/read owners without analysis or model submission by a source owner", async () => {
  const f = fixture([]), draft = { documentType: "contract" as const, text: "信用证有效期需要覆盖最迟装运日。", fields: [] };
  f.documents.list = async (_r, raw) => {
    const parsed = parseTradeDocumentQuery(raw, true);
    assert.deepEqual(parsed, { enterpriseId: "enterprise-a", page: 1, pageSize: 20 });
    return { page: parsed.page, pageSize: parsed.pageSize, total: 1, items: [{ id: "document-a", enterpriseId: "enterprise-a", ownerMemberId: "member-a",
      revision: 1, sourceMode: "text", file: null, draft, step: 1, createdAt: at, updatedAt: at, synthetic: true }] };
  };
  const summary = { id: "report-a", recordId: "document-a", enterpriseId: "enterprise-a", sourceRevision: 1, format: "json" as const,
    formatVersion: 1 as const, title: "人工复核报告 / 未进行AI识别或风险分析" as const, synthetic: true, createdBy: "member-a", createdAt: at };
  let reads = 0;
  f.reports.list = async (_r, id, raw) => {
    assert.equal(id, "document-a"); const parsed = parseReportQuery(raw, true);
    assert.deepEqual(parsed, { enterpriseId: "enterprise-a", page: 1, pageSize: 5 });
    return { items: [summary], total: 1, page: parsed.page, pageSize: parsed.pageSize };
  };
  f.reports.read = async (_r, id, reportId, raw) => { reads++; assert.equal(id, "document-a"); assert.equal(reportId, "report-a");
    assert.equal(parseReportQuery(raw).enterpriseId, "enterprise-a");
    return { ...summary, snapshot: { format: "json", formatVersion: 1, title: summary.title, enterprise: { id: "enterprise-a", name: "合成企业", synthetic: true },
      source: { recordId: "document-a", sourceRevision: 1, sourceMode: "text", versionActorMemberId: "member-a", versionCreatedAt: at, step: 1, draft, originalFile: null },
      createdBy: "member-a", createdAt: at } };
  };
  const query = "信用证有效期怎么安排", evidence = await f.sources.search(request, "enterprise-a", searchIntent(query));
  assert.equal(evidence.citations[0].id, "report-a");
  await f.sources.revalidate(request, "enterprise-a", query, evidence);
  assert.equal(f.paid(), 0, "source search/revalidation must not submit a model request");
  const answer = await f.service.query(request, input(query));
  assert.match(answer.answer, /最迟装运日/); assert.equal(answer.citations[0].id, "report-a"); assert.match(answer.citations[0].source, /已保存贸易报告/);
  assert.match(answer.citations[0].href, /recordId=document-a&reportId=report-a/); assert.ok(reads >= 3); assert.equal(f.paid(), 1);
});

test("trade source pagination preserves the original string-only query contracts", () => {
  assert.throws(() => parseTradeDocumentQuery({ enterpriseId: "enterprise-a", page: 1, pageSize: 20 }, true), BadRequestException);
  assert.throws(() => parseReportQuery({ enterpriseId: "enterprise-a", page: 1, pageSize: 5 }, true), BadRequestException);
  assert.equal(parseTradeDocumentQuery({ enterpriseId: "enterprise-a", page: "1", pageSize: "20" }, true).pageSize, 20);
  assert.equal(parseReportQuery({ enterpriseId: "enterprise-a", page: "1", pageSize: "5" }, true).pageSize, 5);
});

test("a new topic searches its own terms instead of filling context with the previous contract", async () => {
  const f = fixture([doc(), doc({ id: "export-policy", title: "出口信用证规则", content: "信用证有效期应覆盖最迟装运日。" })]);
  const first = await f.service.query(request, input("付款条件是什么"));
  const next = await f.service.query(request, { ...input("信用证有效期如何安排", "new-topic-key"), continuation: { runId: first.chat!.runId } });
  const frozen = JSON.parse(f.calls.filter(c => c.value).at(-1)!.value!.input.contextJson);
  assert.equal(frozen.retrievalQuery, "信用证有效期如何安排"); assert.equal(next.citations[0].id, "export-policy");
  assert.match(next.answer, /最迟装运日/);
});

test("current matching private text retains priority over an older approved shared version of the same document", async () => {
  const f = fixture([doc({ shared: true, revision: 2 })]);
  f.sharing.published = async () => [{ id: "publication-private-a", requestId: "request-private-a", documentId: "private-a", sourceRevision: 1,
    sourceDigest: "a".repeat(64) }] as Awaited<ReturnType<KnowledgeSharingRepository["published"]>>;
  f.owners.knowledgeOwner.publishedVersion = async () => ({ documentId: "private-a", documentCode: "private-a", sourceRevision: 1, sourceDigest: "a".repeat(64),
    title: "付款与交付约定", content: "旧版付款条件：交货后付款。", authorMemberId: "member-a", savedAt: at });
  const answer = await f.service.query(request, input("付款条件是什么"));
  assert.equal(answer.citations[0].revision, 2); assert.equal(answer.citations[0].source, "本人知识资料 · 当前已保存原文版本");
  assert.match(answer.answer, /装船前结清/);
});

test("a broad question skips forbidden business domains without widening access; an explicit domain search is rejected", async () => {
  const f = fixture(); f.owners.campaigns.list = async () => { throw new ForbiddenException(); };
  const answer = await f.service.query(request, input("付款条件是什么"));
  assert.match(answer.answer, /装船前结清/); assert.equal(answer.coverage.find(c => c.domain === "campaigns")?.status, "limited");
  await assert.rejects(f.sources.search(request, "enterprise-a", { ...searchIntent("活动"), domains: ["campaigns"] }), ForbiddenException);
});

test("a Run binding or frozen input changed during model read cannot be delivered", async () => {
  const f = fixture(), answer = await f.service.query(request, input("付款条件")), id = answer.chat!.runId!;
  f.afterModel(() => { f.rows.get(id)!.idempotencyKey = systemKnowledgeRequestKey(f.scope, "another-key"); });
  await assert.rejects(f.service.read(request, id, { enterpriseId: "enterprise-a" }), NotFoundException);
});

async function legacyPaidRun() {
  const f = fixture([]), enterpriseId = "12345678-1234-4abc-8def-123456789012", id = "12345678-4321-4abc-8def-123456789012";
  f.scope.enterpriseId = enterpriseId;
  let active = true, body = "付款约定：联系 alice@example.test，日期 2026-12-05，预约号 123456789012。";
  const tx = f.scope.tx as unknown as { $queryRaw: (q: { text: string }) => Promise<unknown[]> };
  tx.$queryRaw = async q => active && q.text.includes("JOIN ai_itrade_trade_document t") ? [{ id, title: "已保存付款约定", draft: { text: body },
    savedAt: at, operatedAt: at, revision: 1, synthetic: true }] : [];
  const query = "付款约定", d = { enterpriseId, query, requestKey: "legacy-paid-key" };
  const result = await f.sources.search(request, enterpriseId, { ...searchIntent(query), personal: false, recent: false, domains: SYSTEM_DOMAINS, from: undefined, to: undefined });
  const original = { question: query, contextJson: JSON.stringify({ version: 1, enterpriseId, requestHash: requestHash(d), retrievalQuery: query, ancestors: [], ...result }), historyJson: "[]" };
  const input = Object.fromEntries(Object.entries(original).map(([k, v]) => [k, redactAiExternalText(v)])) as SystemKnowledgeChatModelInput["input"];
  const runId = "71bc53b2-463e-4067-92cb-a7870e27bd0c";
  f.rows.set(runId, { id: runId, projectId: f.scope.projectId, workspaceId: f.scope.workspaceId, memberId: f.scope.memberId,
    agentCode: SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, idempotencyKey: systemKnowledgeRequestKey(f.scope, d.requestKey), input, requestHash: originalRunInputHash(original) });
  return { f, d, runId, id, revoke: () => { active = false; }, change: () => { body = "付款约定已修改。"; } };
}

test("an already-paid legacy Run is recovered by GET and key replay, with current public IDs and zero submits or Run edits", async () => {
  const { f, d, runId, id } = await legacyPaidRun(), before = structuredClone(f.rows.get(runId));
  assert.match(f.rows.get(runId)!.input.contextJson, /\[NUMBER\]|\[EMAIL\]/);
  const answer = await f.service.read(request, runId, { enterpriseId: d.enterpriseId });
  assert.equal(answer.chat?.runId, runId); assert.deepEqual(answer.chat?.citationIds, [`trade-documents:${id}`]);
  assert.ok(answer.citations[0].href.includes(id)); assert.ok(!answer.citations[0].href.includes("[NUMBER]"));
  await f.service.query(request, d);
  assert.deepEqual(f.calls.map(c => c.method), ["read", "read"]); assert.equal(f.paid(), 0);
  assert.deepEqual(f.rows.get(runId), before);
});

test("legacy recovery checks present authorization and unchanged sources before reading the model owner", async () => {
  for (const mutation of ["revoke", "change", "deny"] as const) {
    const legacy = await legacyPaidRun();
    if (mutation === "deny") legacy.f.deny(); else legacy[mutation]();
    await assert.rejects(legacy.f.service.read(request, legacy.runId, { enterpriseId: legacy.d.enterpriseId }),
      mutation === "deny" ? ForbiddenException : NotFoundException);
    assert.equal(legacy.f.calls.length, 0); assert.equal(legacy.f.paid(), 0);
  }
});

test("new UUID-scoped Runs survive original input/output masking and same-key PII replay without another submit", async () => {
  const id = "12345678-4321-4abc-8def-123456789012", f = fixture([doc({ id, content: "付款日期 2026-12-05，联系 alice@example.test，预约号 123456789012。" })]);
  f.scope.enterpriseId = "12345678-1234-4abc-8def-123456789012";
  const d = { ...input("付款日期和 alice@example.test 联系方式"), enterpriseId: f.scope.enterpriseId,
    history: [{ role: "user", content: "之前日期 2026-12-05，预约号 123456789012。" }] };
  const first = await f.service.query(request, d), runId = first.chat!.runId!, inputValue = f.rows.get(runId)!.input;
  assert.equal(redactAiExternalText(inputValue.contextJson), inputValue.contextJson);
  assert.equal(decodeContextIdentifier(JSON.parse(inputValue.contextJson).enterpriseId), f.scope.enterpriseId);
  assert.ok(!JSON.stringify(inputValue).includes("alice@example.test")); assert.ok(!JSON.stringify(inputValue).includes("123456789012"));
  assert.deepEqual(first.chat?.citationIds, [`knowledge:${id}`]); assert.ok(!first.answer.includes("alice@example.test"));
  const read = await f.service.read(request, runId, { enterpriseId: f.scope.enterpriseId }); assert.equal(read.citations[0].id, id);
  await f.service.query(request, d); assert.deepEqual(f.calls.map(c => c.method), ["submit", "read", "read"]); assert.equal(f.paid(), 1);
  await assert.rejects(f.service.query(request, { ...d, query: d.query.replace("alice@example.test", "bob@example.test") }), ConflictException);
  assert.equal(f.paid(), 1);
});
