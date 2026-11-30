import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";
import { TRADE_NEWS_CATEGORIES, type TradeNewsCategory } from "./types";

export class TradeNewsEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class TradeNewsPageDto extends TradeNewsEnterpriseDto {
  @IsInt() @Min(1) @Max(10000) page = 1;
  @IsInt() @Min(1) @Max(100) pageSize = 20;
}
export class TradeNewsSourcesDto extends TradeNewsPageDto {
  @IsOptional() @IsIn(TRADE_NEWS_CATEGORIES) category?: TradeNewsCategory;
}
export class TradeNewsSubmitDto extends TradeNewsEnterpriseDto {
  // Original knowledge IDs are CUIDs, NOT assumed UUIDs.
  @IsString() @Matches(/^[a-z0-9]{20,32}$(?![\s\S])/)
  sourceDocumentId!: string;
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER) sourceRevision!: number;
  @IsString() @MaxLength(500) @Matches(/\S/) question!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export function tradeNewsInput<T extends TradeNewsEnterpriseDto>(type: new () => T, raw: unknown): T {
  const invalid = () => new BadRequestException({ code: "TRADE_NEWS_REQUEST_INVALID", message: "Invalid trade news request" });
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) throw invalid();
  const sample = new type(), allowed = ["enterpriseId",
    ...(sample instanceof TradeNewsPageDto ? ["page", "pageSize"] : []),
    ...(sample instanceof TradeNewsSourcesDto ? ["category"] : []),
    ...(sample instanceof TradeNewsSubmitDto ? ["sourceDocumentId", "sourceRevision", "question", "idempotencyKey"] : [])];
  if (Reflect.ownKeys(raw).some(key => typeof key !== "string" || !allowed.includes(key)) || Object.values(raw).some(v => v === null)) throw invalid();
  const normalized: Record<string, unknown> = { ...raw };
  // Only URL page fields are converted; never coerce booleans/arrays/revision/body values.
  for (const key of ["page", "pageSize"]) if (key in normalized) {
    const value = normalized[key];
    if (typeof value === "string" && /^[1-9]\d{0,4}$/.test(value)) normalized[key] = Number(value);
    else if (typeof value !== "number") throw invalid();
  }
  const value = plainToInstance(type, normalized);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  if (value instanceof TradeNewsSubmitDto && (value.question.length > 500 || Buffer.byteLength(value.question) > 2000 || value.question.includes("\0"))) throw invalid();
  return value;
}
export function tradeNewsId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9]{20,32}$(?![\s\S])/.test(value)) throw new BadRequestException({ code: "TRADE_NEWS_ID_INVALID" });
  return value;
}
