import { BadRequestException } from "@nestjs/common";
import { IsString, Matches, MaxLength, MinLength } from "class-validator";

export class SystemKnowledgeEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/) enterpriseId!: string;
}
export class SystemKnowledgeQueryDto extends SystemKnowledgeEnterpriseDto {
  @IsString() @MinLength(1) @MaxLength(500) query!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{8,128}$/) requestKey!: string;
}
export function parseSystemInput(raw: unknown, query = false): SystemKnowledgeQueryDto {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const keys = query ? ["enterpriseId", "query", "requestKey"] : ["enterpriseId"];
  if (Object.keys(v).length !== keys.length || Object.keys(v).some(k => !keys.includes(k)) ||
      typeof v.enterpriseId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v.enterpriseId) ||
      (query && (typeof v.query !== "string" || !v.query.trim() || v.query.length > 500 || /[\0]/.test(v.query) ||
        typeof v.requestKey !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(v.requestKey)))) {
    throw new BadRequestException({ code: "SYSTEM_KNOWLEDGE_INPUT_INVALID" });
  }
  return { enterpriseId: v.enterpriseId, query: query ? (v.query as string).trim() : "", requestKey: query ? v.requestKey as string : "" };
}
