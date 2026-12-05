import { Transform } from "class-transformer";
import { IsInt, IsString, Matches, Max, Min } from "class-validator";
import { MarketingEnterpriseQueryDto, marketingInput } from "../marketing-tasks/marketing-tasks.dto";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";

export class CampaignPublicationQueryDto extends MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  campaignId!: string;
}
export class PublishCampaignDto extends CampaignPublicationQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  reviewId!: string;
  @IsInt() @Min(1) @Max(1000)
  expectedRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
}
export class DirectPublishCampaignDto extends CampaignPublicationQueryDto {
  @IsInt() @Min(1) @Max(1000)
  expectedRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
}
export class WithdrawCampaignPublicationDto extends CampaignPublicationQueryDto {
  @IsInt() @Min(1) @Max(2)
  expectedPublicationRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
}
export class CampaignPublicationListDto extends MarketingEnterpriseQueryDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(1000000)
  page: number = 1;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;
}
export const campaignPublicationInput = marketingInput;
export type CampaignPublication = {
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; reviewId: string | null; publicationMode: "reviewed" | "direct";
  taskId: string; generationId: string; sourceTaskRevision: number; resultRevision: number;
  publicSlug: string; template: CampaignTemplate; synthetic: boolean; status: "published" | "withdrawn";
  revision: 1 | 2; publishedAt: string; withdrawnAt: string | null;
};
export type CampaignPublicationPage = { items: CampaignPublication[]; total: number; page: number; pageSize: number };
/** Explicit allowlist: never return a publication row or an internal review through public HTTP. */
export type PublicCampaign = CampaignTemplate & { publicationId: string; synthetic: boolean; publishedAt: string };
