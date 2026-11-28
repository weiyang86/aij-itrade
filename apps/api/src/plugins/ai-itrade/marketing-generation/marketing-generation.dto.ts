import { Transform } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { MARKETING_TASK_OPTIONS, MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";

export class SubmitMarketingGenerationDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(2147483646)
  expectedSourceRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/)
  requestKey!: string;
  @IsString() @IsIn(MARKETING_TASK_OPTIONS.languages)
  language!: string;
}
export class SaveMarketingResultDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(2147483646)
  expectedResultRevision!: number;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(20000)
  text!: string;
}
export type MarketingGenerationSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  language: string; status: "queued" | "running" | "succeeded" | "failed";
  resultRevision: number; requestedByCurrentMember: boolean; runId: string | null;
  promptVersion: "itrade-marketing-copy/v1"; errorCode: "MODEL_FAILED" | null;
  /** Derived from the original AI Run; never a separate execution/cost truth. */
  outcomeUncertain: boolean;
  createdAt: string; updatedAt: string;
};
export type MarketingResultVersion = {
  revision: number; text: string; origin: "generated" | "edited"; actorMemberId: string;
  runId: string; promptVersion: "itrade-marketing-copy/v1"; createdAt: string;
};
export type MarketingGenerationDetail = { generation: MarketingGenerationSummary; versions: MarketingResultVersion[] };
export type MarketingGenerationPage = { items: MarketingGenerationSummary[]; total: number; page: number; pageSize: number };
