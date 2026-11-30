import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Type } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, Min, validateSync } from "class-validator";
import type { TradePdfDocumentType } from "./types";

export class TradePdfEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class TradePdfListDto extends TradePdfEnterpriseDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 20;
}
export class TradePdfPreviewDto extends TradePdfEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  fileAssetId!: string;
  @IsString() @IsIn(["contract", "invoice", "packing-list", "customs", "other"])
  documentType!: TradePdfDocumentType;
}
export class TradePdfCreateDto extends TradePdfPreviewDto {
  @IsString() @Matches(/^[0-9a-f]{64}$(?![\s\S])/)
  expectedChecksum!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export function tradePdfInput<T extends TradePdfEnterpriseDto>(type: new () => T, raw: unknown): T {
  const invalid = () => new BadRequestException("Invalid trade PDF request");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const sample = new type(), allowed = ["enterpriseId", ...(sample instanceof TradePdfListDto ? ["page", "pageSize"] : []),
    ...(sample instanceof TradePdfPreviewDto ? ["fileAssetId", "documentType"] : []),
    ...(sample instanceof TradePdfCreateDto ? ["expectedChecksum", "idempotencyKey"] : [])];
  if (Object.entries(raw).some(([key, value]) => !allowed.includes(key) || typeof value !== "string")) throw invalid();
  if (sample instanceof TradePdfListDto && Object.entries(raw).some(([key, value]) => ["page", "pageSize"].includes(key) && !/^[1-9]\d{0,6}$/.test(String(value)))) throw invalid();
  const value = plainToInstance(type, raw);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  return Object.freeze(value);
}
export function tradePdfImportId(id: string): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(id)) throw new BadRequestException("Invalid trade PDF identifier");
  return id;
}
