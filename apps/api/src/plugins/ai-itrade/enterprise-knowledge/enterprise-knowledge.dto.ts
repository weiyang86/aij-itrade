import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Type } from "class-transformer";
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";

export class KnowledgeEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class KnowledgePageDto extends KnowledgeEnterpriseDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize = 20;
}
export class KnowledgeDocumentsDto extends KnowledgePageDto {
  @IsOptional() @IsIn(["active", "inactive", "all"])
  status: "active" | "inactive" | "all" = "all";
}
export class KnowledgeImportDto extends KnowledgeEnterpriseDto {
  @IsString() @Matches(/^[a-z0-9][a-z0-9._-]{1,79}$(?![\s\S])/)
  documentCode!: string;
  @IsString() @MaxLength(160) @Matches(/\S/)
  title!: string;
}
export class KnowledgeCreateDto extends KnowledgeImportDto {
  @IsString() @MaxLength(50000) @Matches(/\S/)
  content!: string;
}
export class KnowledgeUpdateDto extends KnowledgeEnterpriseDto {
  @IsDateString()
  expectedUpdatedAt!: string;
  @IsOptional() @IsString() @MaxLength(160) @Matches(/\S/)
  title?: string;
  @IsOptional() @IsString() @MaxLength(50000) @Matches(/\S/)
  content?: string;
  @IsOptional() @IsIn(["active", "inactive"])
  status?: "active" | "inactive";
}
export class KnowledgeQueryDto extends KnowledgeEnterpriseDto {
  @IsString() @MaxLength(500) @Matches(/\S/)
  query!: string;
}
export class KnowledgeSourceDto extends KnowledgeQueryDto {
  @IsDateString()
  expectedUpdatedAt!: string;
}
export class KnowledgeSubmitDto extends KnowledgeQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export function knowledgeInput<T extends KnowledgeEnterpriseDto>(type: new () => T, raw: unknown): T {
  const invalid = () => new BadRequestException("Invalid enterprise knowledge request");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const sample = new type();
  const allowed = ["enterpriseId",
    ...(sample instanceof KnowledgePageDto ? ["page", "pageSize"] : []),
    ...(sample instanceof KnowledgeDocumentsDto ? ["status"] : []),
    ...(sample instanceof KnowledgeImportDto ? ["documentCode", "title"] : []),
    ...(sample instanceof KnowledgeCreateDto ? ["content"] : []),
    ...(sample instanceof KnowledgeUpdateDto ? ["title", "content", "status", "expectedUpdatedAt"] : []),
    ...(sample instanceof KnowledgeQueryDto ? ["query"] : []),
    ...(sample instanceof KnowledgeSourceDto ? ["expectedUpdatedAt"] : []),
    ...(sample instanceof KnowledgeSubmitDto ? ["idempotencyKey"] : []),
  ];
  if (Object.keys(raw).some(key => !allowed.includes(key)) || Object.values(raw).some(value => value === null)) throw invalid();
  const value = plainToInstance(type, raw);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  if (value instanceof KnowledgeUpdateDto && ![value.title, value.content, value.status].some(v => v !== undefined)) throw invalid();
  // Preserve original byte bounds as well as DTO character bounds.
  if ("content" in value && typeof value.content === "string" && Buffer.byteLength(value.content, "utf8") > 64 * 1024) throw invalid();
  if (value instanceof KnowledgeQueryDto && Buffer.byteLength(value.query, "utf8") > 2000) throw invalid();
  return value;
}
export function knowledgeId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9]{20,32}$(?![\s\S])/.test(value)) throw new BadRequestException("Invalid enterprise knowledge identifier");
  return value;
}
