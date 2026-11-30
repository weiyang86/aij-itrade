import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Transform } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";
import type { SharingApplyInput, SharingDecisionInput, SharingPublishInput, SharingWithdrawInput } from "./types";

const boundedInteger = ({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : value;
export class SharingEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class SharingPageDto extends SharingEnterpriseDto {
  @Transform(boundedInteger) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @Transform(boundedInteger) @IsInt() @Min(1) @Max(100)
  pageSize = 20;
}
export class SharingRequestsDto extends SharingPageDto {
  @IsIn(["mine", "review"])
  queue: "mine" | "review" = "mine";
}
export class ApplySharingDto extends SharingEnterpriseDto implements SharingApplyInput {
  @IsString() @Matches(/^[a-z0-9]{20,32}$(?![\s\S])/)
  documentId!: string;
  @IsInt() @Min(1) @Max(2147483647)
  sourceRevision!: number;
  @IsString() @MaxLength(1000) @Matches(/\S/)
  purpose!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export class DecideSharingDto extends SharingEnterpriseDto implements SharingDecisionInput {
  @IsInt() @Min(1) @Max(2147483647)
  expectedRevision!: number;
  @IsIn(["approve", "return"])
  decision!: "approve" | "return";
  @IsString() @MaxLength(1000) @Matches(/\S/)
  reason!: string;
}
export class PublishSharingDto extends SharingEnterpriseDto implements SharingPublishInput {
  @IsInt() @Min(1) @Max(2147483647)
  expectedRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/)
  idempotencyKey!: string;
}
export class WithdrawSharingDto extends PublishSharingDto implements SharingWithdrawInput {
  @IsString() @MaxLength(1000) @Matches(/\S/)
  reason!: string;
}
export class SharingQueryDto extends SharingEnterpriseDto {
  @IsString() @MaxLength(500) @Matches(/\S/)
  query!: string;
}
const invalid = () => new BadRequestException("Invalid knowledge sharing request");
export function sharingInput<T extends SharingEnterpriseDto>(type: new () => T, raw: unknown): T {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const sample = new type();
  const keys = ["enterpriseId",
    ...(sample instanceof SharingPageDto ? ["page", "pageSize"] : []),
    ...(sample instanceof SharingRequestsDto ? ["queue"] : []),
    ...(sample instanceof ApplySharingDto ? ["documentId", "sourceRevision", "purpose", "idempotencyKey"] : []),
    ...(sample instanceof DecideSharingDto ? ["expectedRevision", "decision", "reason"] : []),
    ...(sample instanceof PublishSharingDto ? ["expectedRevision", "idempotencyKey"] : []),
    ...(sample instanceof WithdrawSharingDto ? ["reason"] : []),
    ...(sample instanceof SharingQueryDto ? ["query"] : []),
  ];
  if (Object.keys(raw).some(key => !keys.includes(key)) || Object.values(raw).some(value => value === null)) throw invalid();
  const result = plainToInstance(type, raw);
  if (validateSync(result, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw invalid();
  for (const value of Object.values(result)) {
    if (typeof value === "string" && (Buffer.byteLength(value, "utf8") > 4000
      || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value))) throw invalid();
  }
  if (result instanceof SharingQueryDto) {
    result.query = result.query.trim().normalize("NFKC");
    if (!result.query || result.query.length > 500 || Buffer.byteLength(result.query, "utf8") > 2000) throw invalid();
  }
  // Mutation integer fields deliberately do not coerce body strings/booleans into numbers.
  return result;
}
export function sharingBusinessId(id: string): string {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/i.test(id)) throw invalid();
  return id;
}
