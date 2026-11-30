import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Type } from "class-transformer";
import { IsInt, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";

export class PdfEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class PdfListDto extends PdfEnterpriseDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize = 20;
}
export class PdfCreateDto extends PdfEnterpriseDto {
  @IsString() @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/i)
  fileAssetId!: string;
  @IsString() @Matches(/^[a-z0-9][a-z0-9._-]{1,79}$(?![\s\S])/)
  documentCode!: string;
  @IsString() @MaxLength(160) @Matches(/\S/)
  title!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export function pdfInput<T extends PdfEnterpriseDto>(type: new () => T, raw: unknown): T {
  const invalid = () => new BadRequestException("Invalid PDF knowledge request");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const sample = new type();
  const allowed = ["enterpriseId", ...(sample instanceof PdfListDto ? ["page", "pageSize"] : []),
    ...(sample instanceof PdfCreateDto ? ["fileAssetId", "documentCode", "title", "idempotencyKey"] : [])];
  if (Object.entries(raw).some(([key, value]) => !allowed.includes(key) || value === null || !["string", "number"].includes(typeof value))) throw invalid();
  if (sample instanceof PdfListDto && Object.entries(raw).some(([key, value]) => ["page", "pageSize"].includes(key) && !/^[1-9]\d*$/.test(String(value)))) throw invalid();
  const value = plainToInstance(type, raw);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  if (value instanceof PdfCreateDto) {
    value.title = value.title.trim();
    if (value.title.length > 160 || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value.title)) throw invalid();
  }
  return value;
}
export function pdfImportId(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/i.test(id)) throw new BadRequestException("Invalid PDF import identifier");
  return id;
}
