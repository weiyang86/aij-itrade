import { Type, Transform } from "class-transformer";
import { IsDefined, IsInt, IsObject, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { MarketingEnterpriseQueryDto, marketingInput } from "../marketing-tasks/marketing-tasks.dto";

export class CampaignTemplateDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(160)
  heading!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(20000)
  body!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(80)
  ctaText!: string;
}
export class CreateCampaignDto extends MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  taskId!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  generationId!: string;
  @IsInt() @Min(1) @Max(1000)
  resultRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => CampaignTemplateDto)
  template!: CampaignTemplateDto;
}
export class UpdateCampaignDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(999)
  expectedRevision!: number;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => CampaignTemplateDto)
  template!: CampaignTemplateDto;
}
export class EnsureGenerationCampaignDto extends MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  taskId!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  generationId!: string;
  @IsInt() @Min(1) @Max(1000)
  resultRevision!: number;
}
/** Arrays, booleans, whitespace, exponent notation and caller authority are rejected. */
export class CampaignListDto extends MarketingEnterpriseQueryDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(1000000)
  page: number = 1;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;
}
export const campaignInput = marketingInput;
export type CampaignTemplate = { heading: string; body: string; ctaText: string };
export type Campaign = {
  id: string; enterpriseId: string; taskId: string; generationId: string; resultRevision: number; sourceTaskRevision: number;
  revision: number; status: "draft"; heading: string; synthetic: boolean; createdByMemberId: string; createdAt: string; updatedAt: string;
};
export type CampaignDetail = { campaign: Campaign; template: CampaignTemplate; sourceText: string };
export type CampaignVersion = { revision: number; template: CampaignTemplate; actorMemberId: string; createdAt: string };
export type CampaignPage = { items: Campaign[]; total: number; page: number; pageSize: number };
export type CampaignVersionPage = { campaignId: string; items: CampaignVersion[]; total: number; page: number; pageSize: number };
