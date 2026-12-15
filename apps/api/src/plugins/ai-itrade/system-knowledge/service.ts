import { ConflictException, HttpException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { MarketingModelContext, MarketingModelResult } from "../model-execution/types";
import { parseSystemInput } from "./dto";
import { continuesSources, followupRetrievalQuery, leadContactName, metadataQuestion, searchIntent } from "./intent";
import { ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL, ITRADE_SYSTEM_KNOWLEDGE_MODEL, type SystemKnowledgeChatModel, type SystemKnowledgeModel } from "./ports";
import { SYSTEM_KNOWLEDGE_AGENT_CODE, SYSTEM_KNOWLEDGE_PROMPT_VERSION } from "./prompt";
import { SystemKnowledgeSourcesService } from "./sources.service";
import { SYSTEM_DOMAINS, type GeneralAnswer, type SystemKnowledgeAnswer, type SystemSourceSelector } from "./types";
import { SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, SYSTEM_KNOWLEDGE_CHAT_PROMPT_VERSION } from "./chat-prompt";
import { chatOutput, persistedContext, protectedContext, redactContextData, requestHash, restorePersistedContext, type FrozenChatContext } from "./chat-context";

const label = "一般知识，非本系统记录" as const;
const context = (s: BusinessScope, r: ClientRequest): MarketingModelContext => ({ projectId: s.projectId, workspaceId: s.workspaceId,
  memberId: s.memberId, ...(r.correlationId ? { correlationId: r.correlationId } : {}) });
export function systemKnowledgeKeyPrefix(s: Pick<BusinessScope, "projectId" | "workspaceId" | "memberId" | "enterpriseId">) {
  return "sk_" + createHash("sha256").update(JSON.stringify([s.projectId, s.workspaceId, s.memberId, s.enterpriseId])).digest("hex").slice(0, 32) + "_";
}
export function systemKnowledgeRequestKey(s: BusinessScope, key: string) {
  return systemKnowledgeKeyPrefix(s) + createHash("sha256").update(key).digest("hex");
}
function general(result: MarketingModelResult, expectedRun?: string): GeneralAnswer {
  if (!result || !/^[A-Za-z0-9_-]{1,128}$/.test(result.runId) || (expectedRun && result.runId !== expectedRun) ||
      result.promptVersion !== SYSTEM_KNOWLEDGE_PROMPT_VERSION || !["queued", "running", "succeeded", "failed"].includes(result.status) ||
      (result.status === "succeeded" && (typeof result.text !== "string" || !result.text.trim() || Buffer.byteLength(result.text) > 64000))) {
    throw new ServiceUnavailableException({ code: "MODEL_RESULT_INVALID" });
  }
  // Whitelist the original model text/status only. Model-provided DB citations, files and times are NEVER projected.
  return { label, runId: result.runId, status: result.status, ...(result.status === "succeeded" ? { text: result.text } : {}),
    ...(result.status === "failed" ? { code: result.errorCode === "MODEL_OUTCOME_UNKNOWN" ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED" } : {}) };
}
function unavailable(error: unknown): GeneralAnswer {
  const status = error instanceof HttpException ? error.getStatus() : 503;
  const raw = error instanceof HttpException ? error.getResponse() : undefined;
  const code = raw && typeof raw === "object" && "code" in raw ? String(raw.code) : "";
  const accepted = ["MODEL_REQUEST_LIMIT_REACHED", "MODEL_BUDGET_EXHAUSTED", "MODEL_RATE_LIMITED", "MODEL_CONTEXT_LIMIT", "MODEL_CONFIGURATION_UNAVAILABLE", "MODEL_OUTCOME_UNKNOWN"];
  return { label, status: "unavailable", code: accepted.includes(code) ? code :
    status === 403 ? "MODEL_ACCESS_DENIED" : status === 429 ? "MODEL_RATE_LIMITED" : "MODEL_UNAVAILABLE" };
}

@Injectable()
export class SystemKnowledgeService {
  constructor(private readonly sources: SystemKnowledgeSourcesService,
    @Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccessPort,
    @Optional() @Inject(ITRADE_SYSTEM_KNOWLEDGE_MODEL) private readonly model?: SystemKnowledgeModel,
    @Optional() @Inject(ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL) private readonly chatModel?: SystemKnowledgeChatModel) {}

  private gate<T>(request: ClientRequest, enterpriseId: string, action: "view" | "operate", op: (scope: BusinessScope) => Promise<T>) {
    return this.access.run(request, action, { enterpriseId, kind: "enterprise-knowledge",
      event: action === "operate" ? "enterprise-knowledge.question-submit" : "enterprise-knowledge.query" }, op);
  }
  async query(request: ClientRequest, raw: unknown): Promise<SystemKnowledgeAnswer> {
    const d = parseSystemInput(raw, true);
    const contact = leadContactName(d.query);
    if (contact) return this.lookupLead(request, d.enterpriseId, contact);
    // Recover the ORIGINAL frozen request BEFORE retrieval. Changing sources cannot turn a retry into a new paid request.
    const replay = await this.gate(request, d.enterpriseId, "view", async s => {
      const row = await s.tx.aiAgentRun.findFirst({ where: { projectId: s.projectId, workspaceId: s.workspaceId, memberId: s.memberId,
        agentCode: SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, idempotencyKey: systemKnowledgeRequestKey(s, d.requestKey) }, select: { id: true, input: true, requestHash: true } });
      return row;
    });
    if (replay) {
      const stored = await this.stored(request, replay.input, d.enterpriseId, replay.requestHash);
      if (stored.context.requestHash !== requestHash(d) || stored.question !== redactAiExternalText(d.query)) throw new ConflictException({ code: "MODEL_CONFLICT" });
      return this.read(request, replay.id, { enterpriseId: d.enterpriseId });
    }
    let selected: readonly SystemSourceSelector[] = d.continuation?.sources ?? [], retrievalQuery = d.query;
    let ancestors: readonly string[] = [];
    if (d.continuation?.runId) {
      const prior = await this.locate(request, d.enterpriseId, d.continuation.runId);
      if (prior.row.agentCode !== SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE) throw new NotFoundException();
      const stored = await this.stored(request, prior.row.input, d.enterpriseId, prior.row.requestHash);
      await this.revalidate(request, d.enterpriseId, stored.context);
      const related = continuesSources(d.query, stored.context.citations);
      const requested = d.continuation.sources;
      selected = related ? stored.context.citations.filter(c => !requested || requested.some(s => s.domain === c.domain && s.id === c.id)).slice(0, 6) : [];
      ancestors = [prior.row.id, ...stored.context.ancestors].slice(0, 3);
      // Resolve pronouns against server-held source selection and the previous question, without trusting historical authority.
      if (related) retrievalQuery = followupRetrievalQuery(d.query, stored.question);
    } else if (selected.length && d.history?.length) {
      const previous = [...d.history].reverse().find(h => h.role === "user");
      retrievalQuery = followupRetrievalQuery(d.query, previous?.content ?? "");
    }
    const metadata = metadataQuestion(d.query) && !d.continuation;
    // New persisted excerpts are selected with the same deidentified query available during later reads.
    if (!metadata) retrievalQuery = redactAiExternalText(retrievalQuery).slice(0, 500);
    const intent = { ...searchIntent(retrievalQuery), ...(!metadata ? { personal: false, recent: false, domains: SYSTEM_DOMAINS, from: undefined, to: undefined } : {}) };
    // Owner services each own their short transaction. No nesting, concurrent transaction or external AI IO in SQL.
    const result = await this.sources.search(request, d.enterpriseId, intent, selected);
    await this.gate(request, d.enterpriseId, "view", async () => undefined);
    const incomplete = result.coverage.some(c => c.status === "limited");
    const publicResult = { citations: result.citations, coverage: result.coverage };
    if (metadata && result.citations.length) {
      const first = result.citations[0], at = intent.uploaded ? first.uploadedAt : first.operatedAt ?? first.savedAt ?? first.uploadedAt;
      return { ...publicResult, systemStatus: incomplete ? "incomplete" : "records", answer:
        `${intent.personal ? "找到你有权读取的本人保存或操作记录" : "在当前有权读取的系统范围内找到记录"}：${first.title}。${at ? `${intent.uploaded ? "上传" : "记录"}时间为 ${new Date(at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}（北京时间）。` : ""}${first.file ? `文件名为 ${first.file.originalName}。` : ""}内容来源为${first.source}。${incomplete ? "部分范围搜索不完整，请结合下方覆盖说明核实。" : "可在下方核对原文摘录和真实时间。"}` };
    }
    const empty: SystemKnowledgeAnswer = { ...publicResult, systemStatus: incomplete ? "incomplete" : result.citations.length ? "records" : "no_records",
      answer: result.citations.length ? "已找到相关资料，正在根据正文整理回答。" : incomplete ?
        "本次已检索部分暂未找到足够依据，部分来源未能完整覆盖；可以补充资料名称或问题细节。" : "在本次有权检索的范围内，没有找到足够的资料依据。" };
    if (metadata) return empty;
    const frozen: FrozenChatContext = { version: 2, enterpriseId: d.enterpriseId, requestHash: requestHash(d), retrievalQuery, ancestors, ...result };
    const contextJson = protectedContext(frozen), historyJson = JSON.stringify(redactContextData(d.history ?? [])), question = redactAiExternalText(d.query);
    if (historyJson.length > 12000 || question.length > 500 || redactAiExternalText(historyJson) !== historyJson) throw new ServiceUnavailableException({ code: "MODEL_CONTEXT_LIMIT" });
    if (!this.chatModel) return { ...empty, answer: result.citations.length ? "已找到相关资料，但知识回答服务尚未启用。可展开来源查看原文。" : empty.answer,
      chat: { status: "unavailable", basis: result.citations.length ? "sources" : "general", code: "MODEL_NOT_CONFIGURED" } };
    try {
      const prepared = await this.gate(request, d.enterpriseId, "operate", async s => ({ context: context(s, request), key: systemKnowledgeRequestKey(s, d.requestKey) }));
      await this.revalidate(request, d.enterpriseId, frozen);
      // ORIGINAL owner retains request-key conflict detection, Run, admission, AI.execute and cost truth.
      const modelResult = await this.chatModel.submit(prepared.context, { idempotencyKey: prepared.key, input: { question, contextJson, historyJson } });
      await this.revalidate(request, d.enterpriseId, frozen);
      await this.gate(request, d.enterpriseId, "view", async () => undefined);
      return this.chatAnswer(modelResult, frozen);
    } catch (error) {
      if (error instanceof HttpException && [400, 401, 404, 409, 410].includes(error.getStatus())) throw error;
      await this.revalidate(request, d.enterpriseId, frozen);
      await this.gate(request, d.enterpriseId, "view", async () => undefined);
      return { ...empty, answer: result.citations.length ? "找到了相关资料，但本次回答未完成。可以展开来源查看原文。" : empty.answer,
        chat: { status: "unavailable", basis: result.citations.length ? "sources" : "general", code: unavailable(error).code } };
    }
  }

  private async lookupLead(request: ClientRequest, enterpriseId: string, contact: string): Promise<SystemKnowledgeAnswer> {
    await this.gate(request, enterpriseId, "view", async () => undefined);
    const { total, citations } = await this.sources.findLeadContact(request, enterpriseId, contact);
    await this.gate(request, enterpriseId, "view", async () => undefined);
    const limited = total > citations.length;
    return { lookup: "lead-contact", systemStatus: limited ? "incomplete" : total ? "records" : "no_records", citations,
      coverage: [{ domain: "leads", status: limited ? "limited" : "searched",
        note: limited ? "按当前可查看的活动线索精确检索联系人姓名，仅显示前 12 条。" : "按当前可查看的活动线索精确检索联系人姓名。" }],
      answer: total ? `找到 ${total} 条姓名为「${contact}」的活动线索。可打开对应线索核对。`
        : `当前可查看的活动线索中，未找到姓名为「${contact}」的记录。` };
  }

  /** The original Run owns saved dialogue and retention. List only the member's own question and opaque links. */
  async history(request: ClientRequest, raw: unknown) {
    const { enterpriseId } = parseSystemInput(raw);
    return this.gate(request, enterpriseId, "view", async s => {
      const rows = await s.tx.aiAgentRun.findMany({ where: { projectId: s.projectId, workspaceId: s.workspaceId, memberId: s.memberId,
        agentCode: SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, idempotencyKey: { startsWith: systemKnowledgeKeyPrefix(s) },
        expiresAt: { gt: new Date() }, contentPurgedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 60,
        select: { id: true, input: true, createdAt: true } });
      return { items: rows.flatMap(row => {
        const input = row.input as Record<string, unknown> | null;
        if (!input || typeof input.question !== "string" || !input.question.trim() || input.question.length > 500) return [];
        try {
          const context = persistedContext(input.contextJson, enterpriseId);
          return [{ id: row.id, parentId: context.ancestors[0] ?? null, question: input.question, createdAt: row.createdAt.toISOString() }];
        } catch (error) {
          if (error instanceof NotFoundException) return [];
          throw error;
        }
      }) };
    });
  }

  async read(request: ClientRequest, runId: string, raw: unknown): Promise<SystemKnowledgeAnswer> {
    const d = parseSystemInput(raw);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(runId)) throw new NotFoundException();
    const prepared = await this.locate(request, d.enterpriseId, runId);
    if (prepared.row.agentCode === SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE) {
      if (!this.chatModel) throw new ServiceUnavailableException({ code: "MODEL_UNAVAILABLE" });
      const stored = await this.stored(request, prepared.row.input, d.enterpriseId, prepared.row.requestHash);
      await this.revalidate(request, d.enterpriseId, stored.context);
      const answer = await this.chatModel.read(prepared.context, runId);
      await this.revalidate(request, d.enterpriseId, stored.context);
      const after = await this.locate(request, d.enterpriseId, runId);
      if (!isDeepStrictEqual(prepared.row, after.row)) throw new NotFoundException();
      return this.chatAnswer(answer, stored.context, runId);
    }
    if (!this.model) throw new ServiceUnavailableException({ code: "MODEL_UNAVAILABLE" });
    const answer = general(await this.model.read(prepared.context, runId), runId);
    const after = await this.locate(request, d.enterpriseId, runId);
    if (!isDeepStrictEqual(prepared.row, after.row)) throw new NotFoundException();
    return { systemStatus: "not_rechecked", answer: "仅同步本次一般知识回答；本次未重新查询系统记录。", citations: [], coverage: [], general: answer };
  }

  private locate(request: ClientRequest, enterpriseId: string, runId: string) {
    return this.gate(request, enterpriseId, "view", async s => {
      // Same member/workspace can have several enterprises: the ORIGINAL Run key binds this enterprise too.
      const row = await s.tx.aiAgentRun.findFirst({ where: { id: runId, projectId: s.projectId, workspaceId: s.workspaceId,
        memberId: s.memberId, agentCode: { in: [SYSTEM_KNOWLEDGE_AGENT_CODE, SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE] },
        idempotencyKey: { startsWith: systemKnowledgeKeyPrefix(s) } },
        select: { id: true, input: true, agentCode: true, idempotencyKey: true, projectId: true, workspaceId: true, memberId: true, requestHash: true } });
      if (!row || row.id !== runId || row.projectId !== s.projectId || row.workspaceId !== s.workspaceId || row.memberId !== s.memberId ||
          ![SYSTEM_KNOWLEDGE_AGENT_CODE, SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE].includes(row.agentCode) || !row.idempotencyKey?.startsWith(systemKnowledgeKeyPrefix(s))) throw new NotFoundException();
      return { context: context(s, request), row };
    });
  }
  private async stored(request: ClientRequest, raw: unknown, enterpriseId: string, ownerHash: unknown) {
    const v = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    if (Object.keys(v).length !== 3 || typeof v.question !== "string" || !v.question.trim() || v.question.length > 500 ||
        typeof v.historyJson !== "string" || v.historyJson.length > 12000) throw new NotFoundException();
    try {
      parseSystemInput({ enterpriseId, query: v.question, requestKey: "stored-run-validation", history: JSON.parse(v.historyJson) }, true);
    } catch { throw new NotFoundException(); }
    const envelope = persistedContext(v.contextJson, enterpriseId);
    // One bounded, read-only replay through the ORIGINAL source owners. Never repairs a Run or submits a model request.
    const current = await this.sources.search(request, enterpriseId, { ...searchIntent(envelope.retrievalQuery), personal: false, recent: false,
      from: undefined, to: undefined, domains: SYSTEM_DOMAINS }, envelope.selectors);
    return { question: v.question, context: restorePersistedContext(envelope, current, {
      question: v.question, contextJson: v.contextJson as string, historyJson: v.historyJson,
    }, ownerHash) };
  }
  private async revalidate(request: ClientRequest, enterpriseId: string, frozen: FrozenChatContext) {
    await this.sources.revalidate(request, enterpriseId, frozen.retrievalQuery, frozen);
    for (const id of frozen.ancestors) {
      const prior = await this.locate(request, enterpriseId, id);
      if (prior.row.agentCode !== SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE) throw new NotFoundException();
      const stored = await this.stored(request, prior.row.input, enterpriseId, prior.row.requestHash);
      await this.sources.revalidate(request, enterpriseId, stored.context.retrievalQuery, stored.context);
    }
  }
  private chatAnswer(result: MarketingModelResult, frozen: FrozenChatContext, expectedRun?: string): SystemKnowledgeAnswer {
    if (!result || !/^[A-Za-z0-9_-]{1,128}$/.test(result.runId) || expectedRun && result.runId !== expectedRun ||
        result.promptVersion !== SYSTEM_KNOWLEDGE_CHAT_PROMPT_VERSION || !["queued", "running", "succeeded", "failed"].includes(result.status)) {
      throw new ServiceUnavailableException({ code: "MODEL_RESULT_INVALID" });
    }
    const output = result.status === "succeeded" ? chatOutput(result.text, frozen) : undefined;
    const basis = output ? output.citationIds.length ? "sources" : "general" : frozen.citations.length ? "sources" : "general";
    return { systemStatus: frozen.coverage.some(c => c.status === "limited") ? "incomplete" : frozen.citations.length ? "records" : "no_records",
      answer: output?.answer ?? (result.status === "failed" ? "本次回答未完成，已保留相关来源。" : "正在根据有权资料整理回答。"),
      citations: frozen.citations, coverage: frozen.coverage, chat: { status: result.status, runId: result.runId, basis,
        ...(output ? { citationIds: output.citationIds } : {}), ...(result.status === "failed" ? { code: result.errorCode === "MODEL_OUTCOME_UNKNOWN" ? "MODEL_OUTCOME_UNKNOWN" : "MODEL_EXECUTION_FAILED" } : {}) } };
  }
}
