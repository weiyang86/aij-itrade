import { HttpException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { MarketingModelContext, MarketingModelResult } from "../model-execution/types";
import { parseSystemInput } from "./dto";
import { searchIntent } from "./intent";
import { ITRADE_SYSTEM_KNOWLEDGE_MODEL, type SystemKnowledgeModel } from "./ports";
import { SYSTEM_KNOWLEDGE_AGENT_CODE, SYSTEM_KNOWLEDGE_PROMPT_VERSION } from "./prompt";
import { SystemKnowledgeSourcesService } from "./sources.service";
import type { GeneralAnswer, SystemKnowledgeAnswer } from "./types";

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
    @Optional() @Inject(ITRADE_SYSTEM_KNOWLEDGE_MODEL) private readonly model?: SystemKnowledgeModel) {}

  private gate<T>(request: ClientRequest, enterpriseId: string, action: "view" | "operate", op: (scope: BusinessScope) => Promise<T>) {
    return this.access.run(request, action, { enterpriseId, kind: "enterprise-knowledge",
      event: action === "operate" ? "enterprise-knowledge.question-submit" : "enterprise-knowledge.query" }, op);
  }
  async query(request: ClientRequest, raw: unknown): Promise<SystemKnowledgeAnswer> {
    const d = parseSystemInput(raw, true), intent = searchIntent(d.query);
    await this.gate(request, d.enterpriseId, "view", async () => undefined);
    // Owner services each own their short transaction. No nesting, concurrent transaction or external AI IO in SQL.
    const result = await this.sources.search(request, d.enterpriseId, intent);
    await this.gate(request, d.enterpriseId, "view", async () => undefined);
    const incomplete = result.coverage.some(c => c.status === "limited");
    if (result.citations.length) {
      const first = result.citations[0], at = intent.uploaded ? first.uploadedAt : first.operatedAt ?? first.savedAt ?? first.uploadedAt;
      return { ...result, systemStatus: incomplete ? "incomplete" : "records", answer:
        `${intent.personal ? "找到你有权读取的本人保存或操作记录" : "在当前有权读取的系统范围内找到记录"}：${first.title}。${at ? `${intent.uploaded ? "上传" : "记录"}时间为 ${new Date(at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}（北京时间）。` : ""}${first.file ? `文件名为 ${first.file.originalName}。` : ""}内容来源为${first.source}。${incomplete ? "部分范围搜索不完整，请结合下方覆盖说明核实。" : "可在下方核对原文摘录和真实时间。"}` };
    }
    if (incomplete) return { ...result, systemStatus: "incomplete", answer: "当前已检索部分没有找到匹配记录，但搜索不完整，暂时不能判断库内是否有记录。请打开对应业务列表核实或缩小业务范围。" };
    const empty: SystemKnowledgeAnswer = { ...result, systemStatus: "no_records",
      answer: intent.personal ? "在本次有权检索的范围内，没有找到你的匹配保存或操作记录。可以核对当前账号、企业，或到相应业务列表确认是否已保存；不需要提供原文关键词。" :
        "在本次检索覆盖的系统范围内，没有找到可作为本题依据的记录。" };
    if (intent.system) return empty;
    if (!this.model) return { ...empty, general: { label, status: "unavailable", code: "MODEL_NOT_CONFIGURED" } };
    try {
      const prepared = await this.gate(request, d.enterpriseId, "operate", async s => ({ context: context(s, request), key: systemKnowledgeRequestKey(s, d.requestKey) }));
      // ORIGINAL owner retains request-key conflict detection, Run, admission, AI.execute and cost truth.
      const result = general(await this.model.submit(prepared.context, { idempotencyKey: prepared.key, input: { question: d.query } }));
      await this.gate(request, d.enterpriseId, "view", async () => undefined);
      return { ...empty, general: result };
    } catch (error) {
      if (error instanceof HttpException && [400, 401, 409].includes(error.getStatus())) throw error;
      await this.gate(request, d.enterpriseId, "view", async () => undefined);
      return { ...empty, general: unavailable(error) };
    }
  }

  async read(request: ClientRequest, runId: string, raw: unknown): Promise<SystemKnowledgeAnswer> {
    const d = parseSystemInput(raw);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(runId)) throw new NotFoundException();
    const prepared = await this.gate(request, d.enterpriseId, "view", async s => {
      // Same member/workspace can have several enterprises: the ORIGINAL Run key binds this enterprise too.
      const row = await s.tx.aiAgentRun.findFirst({ where: { id: runId, projectId: s.projectId, workspaceId: s.workspaceId,
        memberId: s.memberId, agentCode: SYSTEM_KNOWLEDGE_AGENT_CODE, idempotencyKey: { startsWith: systemKnowledgeKeyPrefix(s) } }, select: { id: true } });
      if (!row || row.id !== runId) throw new NotFoundException();
      return context(s, request);
    });
    if (!this.model) throw new ServiceUnavailableException({ code: "MODEL_UNAVAILABLE" });
    const answer = general(await this.model.read(prepared, runId), runId);
    await this.gate(request, d.enterpriseId, "view", async () => undefined);
    return { systemStatus: "not_rechecked", answer: "仅同步本次一般知识回答；本次未重新查询系统记录。", citations: [], coverage: [], general: answer };
  }
}
