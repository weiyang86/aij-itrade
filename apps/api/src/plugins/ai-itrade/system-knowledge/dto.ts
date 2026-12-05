import { BadRequestException } from "@nestjs/common";
import { IsString, Matches, MaxLength, MinLength } from "class-validator";
import { SYSTEM_DOMAINS, type SystemHistoryMessage, type SystemSourceSelector } from "./types";

export class SystemKnowledgeEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/) enterpriseId!: string;
}
export class SystemKnowledgeQueryDto extends SystemKnowledgeEnterpriseDto {
  @IsString() @MinLength(1) @MaxLength(500) query!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{8,128}$/) requestKey!: string;
  history?: readonly SystemHistoryMessage[];
  continuation?: Readonly<{ runId?: string; sources?: readonly SystemSourceSelector[] }>;
}
export function parseSystemInput(raw: unknown, query = false): SystemKnowledgeQueryDto {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const keys = query ? ["enterpriseId", "query", "requestKey", "history", "continuation"] : ["enterpriseId"];
  if (Object.keys(v).some(k => !keys.includes(k)) ||
      typeof v.enterpriseId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v.enterpriseId) ||
      (query && (typeof v.query !== "string" || !v.query.trim() || v.query.length > 500 || /[\0]/.test(v.query) ||
        typeof v.requestKey !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(v.requestKey)))) {
    throw new BadRequestException({ code: "SYSTEM_KNOWLEDGE_INPUT_INVALID" });
  }
  const invalid = (): never => { throw new BadRequestException({ code: "SYSTEM_KNOWLEDGE_INPUT_INVALID" }); };
  let history: SystemHistoryMessage[] | undefined;
  if (v.history !== undefined) {
    if (!Array.isArray(v.history) || v.history.length > 6) return invalid();
    history = v.history.map((m: unknown) => {
      if (!m || typeof m !== "object" || Array.isArray(m)) return invalid();
      const h = m as Record<string, unknown>;
      if (Object.keys(h).length !== 2 || !["user", "assistant"].includes(String(h.role)) || typeof h.content !== "string" ||
          !h.content.trim() || h.content.length > 3000 || h.content.includes("\0")) return invalid();
      return { role: h.role as SystemHistoryMessage["role"], content: h.content };
    });
    if (JSON.stringify(history).length > 12000) return invalid();
  }
  let continuation: SystemKnowledgeQueryDto["continuation"];
  if (v.continuation !== undefined) {
    if (!v.continuation || typeof v.continuation !== "object" || Array.isArray(v.continuation)) return invalid();
    const c = v.continuation as Record<string, unknown>;
    if (Object.keys(c).some(k => !["runId", "sources"].includes(k)) || !Object.keys(c).length ||
        c.runId !== undefined && (typeof c.runId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(c.runId))) return invalid();
    let sources: SystemSourceSelector[] | undefined;
    if (c.sources !== undefined) {
      if (!Array.isArray(c.sources) || c.sources.length > 12) return invalid();
      sources = c.sources.map((s: unknown) => {
        if (!s || typeof s !== "object" || Array.isArray(s)) return invalid();
        const ref = s as Record<string, unknown>;
        if (Object.keys(ref).length !== 2 || !SYSTEM_DOMAINS.includes(ref.domain as SystemSourceSelector["domain"]) ||
            typeof ref.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(ref.id)) return invalid();
        return { domain: ref.domain as SystemSourceSelector["domain"], id: ref.id };
      });
    }
    continuation = { ...(c.runId ? { runId: c.runId as string } : {}), ...(sources ? { sources } : {}) };
  }
  return { enterpriseId: v.enterpriseId, query: query ? (v.query as string).trim() : "", requestKey: query ? v.requestKey as string : "",
    ...(history ? { history } : {}), ...(continuation ? { continuation } : {}) };
}
