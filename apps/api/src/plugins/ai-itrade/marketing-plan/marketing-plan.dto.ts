import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, Max, Min, ValidateNested } from "class-validator";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import type { PlanContent, SourceSelector } from "./types";

export class MarketingPlanSourceSelectorDto implements SourceSelector {
  @IsString() @IsIn(["private", "shared"]) kind!: "private" | "shared";
  // Original knowledge IDs can be CUIDs. Preserve the existing owner's ID, never manufacture a UUID alias.
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/) documentId!: string;
  @IsInt() @Min(1) @Max(2147483646) sourceRevision!: number;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/) publicationId?: string;
}
export class SubmitMarketingPlanDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(2147483646) expectedSourceRevision!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => MarketingPlanSourceSelectorDto)
  sources!: MarketingPlanSourceSelectorDto[];
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$(?![\s\S])/) requestKey!: string;
}
export class SaveMarketingPlanDto extends MarketingEnterpriseQueryDto {
  @IsInt() @Min(1) @Max(999) expectedRevision!: number;
  /** The exact-key, UTF-16 bounded evidence parser also validates direct service calls. */
  @IsObject() content!: PlanContent;
}
