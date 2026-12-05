import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Transform } from "class-transformer";
import { Equals, IsEmail, IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, validateSync } from "class-validator";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim().replace(/\r\n?/g, "\n") : value;
// Text only. Newlines/tabs allowed in message/note; reject executable markup and hidden control characters.
// eslint-disable-next-line no-control-regex -- reject hidden control characters in untrusted plain text.
export const LEAD_PLAIN_TEXT = /^[^<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u;
// eslint-disable-next-line no-control-regex -- single-line fields additionally reject CR/LF/tab.
export const LEAD_SINGLE_LINE = /^[^<>\u0000-\u001f\u007f]*$/u;
export class LeadContactDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) @Matches(LEAD_SINGLE_LINE)
  contactName!: string;
  @Transform(trim) @IsString() @MaxLength(254) @IsEmail({ allow_utf8_local_part: false }) @Matches(/^[\x21-\x7e]+$/) @Matches(LEAD_SINGLE_LINE)
  email!: string;
  @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(trim) @IsString() @MaxLength(160) @Matches(LEAD_SINGLE_LINE)
  company?: string;
  @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(trim) @IsString() @MaxLength(40) @Matches(LEAD_SINGLE_LINE)
  phone?: string;
  @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(trim) @IsString() @MaxLength(2000) @Matches(LEAD_PLAIN_TEXT)
  message?: string;
}
export class SubmitLeadDto extends LeadContactDto {
  @Equals(true)
  consent!: true;
}
export class CreateManualLeadDto extends LeadContactDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  enterpriseId!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  campaignId!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
}
export class LeadActivityQueryDto extends MarketingEnterpriseQueryDto {
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  campaignId?: string;
}
export const LEAD_STATUSES = ["new", "contacted", "qualified", "closed"] as const;
export type LeadStatus = typeof LEAD_STATUSES[number];
export class LeadListDto extends LeadActivityQueryDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(1000000) page: number = 1;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100) pageSize: number = 20;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsIn(LEAD_STATUSES) status?: LeadStatus;
}
export class UpdateLeadDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(2147483646) expectedRevision!: number;
  @IsIn(LEAD_STATUSES) status!: LeadStatus;
  @Transform(trim) @IsString() @MaxLength(2000) @Matches(LEAD_PLAIN_TEXT) note!: string;
}
export function leadInput<T extends object>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException("Invalid lead request");
  // Check raw JSON keys before class-transformer can discard reserved keys such as constructor/__proto__.
  const keys = type === SubmitLeadDto ? ["contactName", "email", "consent", "company", "phone", "message"]
    : type === CreateManualLeadDto ? ["enterpriseId", "campaignId", "idempotencyKey", "contactName", "email", "company", "phone", "message"]
    : type === LeadListDto ? ["enterpriseId", "campaignId", "page", "pageSize", "status"]
    : type === LeadActivityQueryDto ? ["enterpriseId", "campaignId"]
    : type === UpdateLeadDto ? ["enterpriseId", "expectedRevision", "status", "note"]
    : type === MarketingEnterpriseQueryDto ? ["enterpriseId"] : [];
  if (Object.keys(input).some(key => !keys.includes(key))) throw new BadRequestException("Invalid lead request");
  const value = plainToInstance(type, input);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw new BadRequestException("Invalid lead request");
  return value;
}
/** v1: validated ASCII email, trim, lowercase entire address. No provider-specific dot/plus folding. */
export const normalizeLeadEmailV1 = (email: string) => email.trim().toLowerCase();
export type Lead = { id: string; enterpriseId: string; publicationId: string | null; campaignId: string; sourceRecordId: string;
  source: "manual" | "landing-form"; recordedByMemberId: string | null; recordedByName: string | null;
  contactName: string; email: string; company: string; phone: string; message: string; consent: true | null; consentAt: string | null;
  status: LeadStatus; note: string; revision: number; synthetic: boolean; createdAt: string; updatedAt: string };
export type LeadChange = { revision: number; status: LeadStatus; note: string; actorMemberId: string; createdAt: string };
export type LeadDetail = { lead: Lead; changes: LeadChange[] };
export type LeadPage = { items: Lead[]; total: number; page: number; pageSize: number };
export type LeadExport = { filename: string; contentType: "text/csv;charset=utf-8"; csv: string; total: number; enterpriseId: string };
