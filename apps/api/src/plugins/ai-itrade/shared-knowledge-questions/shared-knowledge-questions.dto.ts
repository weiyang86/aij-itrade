import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { IsInt, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";

/** Preserve actual original cuid OR UUID identifiers; no rewriting. */
export const SHARED_KNOWLEDGE_ID = /^(?:[a-z0-9]{20,32}|[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})$(?![\s\S])/;
export class SharedKnowledgeEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/) enterpriseId!: string;
}
export class SharedKnowledgePageDto extends SharedKnowledgeEnterpriseDto {
  @IsInt() @Min(1) @Max(10000) page = 1;
  @IsInt() @Min(1) @Max(100) pageSize = 20;
}
export class SharedKnowledgeSubmitDto extends SharedKnowledgeEnterpriseDto {
  @IsString() @Matches(SHARED_KNOWLEDGE_ID) publicationId!: string;
  @IsString() @MaxLength(500) @Matches(/\S/) question!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/) idempotencyKey!: string;
}
export function sharedKnowledgeInput<T extends SharedKnowledgeEnterpriseDto>(type: new () => T, raw: unknown): T {
  const invalid = () => new BadRequestException({ code: "SHARED_KNOWLEDGE_REQUEST_INVALID" });
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) throw invalid();
  const sample = new type(), allowed = ["enterpriseId", ...(sample instanceof SharedKnowledgePageDto ? ["page", "pageSize"] : []),
    ...(sample instanceof SharedKnowledgeSubmitDto ? ["publicationId", "question", "idempotencyKey"] : [])];
  if (Reflect.ownKeys(raw).some(k => typeof k !== "string" || !allowed.includes(k)) || Object.values(raw).some(v => v === null)) throw invalid();
  const normalized: Record<string, unknown> = { ...raw };
  for (const key of ["page", "pageSize"]) if (key in normalized) {
    const value = normalized[key];
    if (typeof value === "string" && /^[1-9]\d{0,4}$/.test(value)) normalized[key] = Number(value);
    else if (typeof value !== "number") throw invalid();
  }
  if (sample instanceof SharedKnowledgeSubmitDto && typeof normalized.question === "string") {
    if (normalized.question.length > 2000 || normalized.question.includes("\0")) throw invalid();
    normalized.question = normalized.question.trim().normalize("NFKC").trim();
  }
  const value = plainToInstance(type, normalized);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  if (value instanceof SharedKnowledgeSubmitDto && (value.question.length > 500 || Buffer.byteLength(value.question) > 2000)) throw invalid();
  return value;
}
export function sharedKnowledgeId(value: unknown): string {
  if (typeof value !== "string" || !SHARED_KNOWLEDGE_ID.test(value)) throw new BadRequestException({ code: "SHARED_KNOWLEDGE_ID_INVALID" });
  return value;
}
