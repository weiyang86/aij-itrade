import { Transform } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { MarketingEnterpriseQueryDto, marketingInput } from "../marketing-tasks/marketing-tasks.dto";
import type { CampaignTemplate } from "../campaigns/campaigns.dto";

export class CampaignReviewQueryDto extends MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  campaignId!: string;
}
export class SubmitCampaignReviewDto extends CampaignReviewQueryDto {
  @IsInt() @Min(1) @Max(1000)
  expectedRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  idempotencyKey!: string;
}
export class DecideCampaignReviewDto extends SubmitCampaignReviewDto {
  @IsInt() @IsIn([0, 1])
  expectedDecisionRevision!: number;
  @IsString() @IsIn(["approved", "returned"])
  decision!: "approved" | "returned";
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(2000)
  reason!: string;
}
export class CampaignReviewListDto extends MarketingEnterpriseQueryDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(1000000)
  page: number = 1;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;
}
export const campaignReviewInput = marketingInput;
export type CampaignReview = {
  id: string; enterpriseId: string; campaignId: string; campaignRevision: number; taskId: string; generationId: string;
  sourceTaskRevision: number; resultRevision: number; templateHash: string; template: CampaignTemplate; synthetic: boolean;
  createdByMemberId: string; submittedByMemberId: string; submittedAt: string; status: "pending" | "approved" | "returned";
  decisionRevision: 0 | 1; decision: null | { decision: "approved" | "returned"; reason: string; reviewerMemberId: string; decidedAt: string };
  /** Historical approvals are retained but cannot authorize publication when false. */
  current: boolean;
};
export type CampaignReviewPage = { items: CampaignReview[]; total: number; page: number; pageSize: number };
