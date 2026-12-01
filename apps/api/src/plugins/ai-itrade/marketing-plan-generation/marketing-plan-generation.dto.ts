import { IsInt, IsString, IsUUID, Matches, Max, Min } from "class-validator";
import { SaveMarketingResultDto, SubmitMarketingGenerationDto } from "../marketing-generation/marketing-generation.dto";
import { MarketingEnterpriseQueryDto, MarketingTaskListDto } from "../marketing-tasks/marketing-tasks.dto";

export class PlanGenerationEnterpriseQueryDto extends MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  declare enterpriseId: string;
}
export class PlanGenerationListDto extends MarketingTaskListDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  declare enterpriseId: string;
}
export class SavePlanGenerationDto extends SaveMarketingResultDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  declare enterpriseId: string;
}

/** Only saved server references. Content, sources, author, Run and result fields are never accepted. */
export class SubmitMarketingPlanGenerationDto extends SubmitMarketingGenerationDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  declare enterpriseId: string;
  @IsString() @IsUUID()
  planId!: string;
  @IsInt() @Min(1) @Max(1000)
  planRevision!: number;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$(?![\s\S])/)
  declare requestKey: string;
}
