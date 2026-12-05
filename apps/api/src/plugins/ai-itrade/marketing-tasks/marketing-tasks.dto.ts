import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsObject, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested, validateSync } from "class-validator";

/** Equivalent to B5 model.ts; source: frozen prototype C3759–3765. */
export const MARKETING_TASK_OPTIONS = {
  markets: ["东南亚", "中东", "欧洲", "拉丁美洲", "北美", "非洲"],
  countries: ["印度尼西亚", "越南", "泰国", "阿联酋", "沙特阿拉伯", "德国", "巴西", "新加坡", "墨西哥"],
  languages: ["中文", "英语", "印尼语", "泰语", "越南语", "阿拉伯语", "西班牙语", "葡萄牙语"],
  goals: ["获取潜在客户询盘", "推广产品与品牌", "收集展会报名", "获取经销合作线索"],
} as const;

export class MarketingEnterpriseQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  enterpriseId!: string;
}
export class MarketingTaskListDto extends MarketingEnterpriseQueryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000)
  page: number = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;
}
export const MARKETING_CHANNELS = ["wechat", "x", "youtube", "bilibili"] as const;
export class MarketingBriefAnswerDto {
  @IsString() @IsIn(["audience", "sellingPoints", "channels", "outputMode"])
  field!: string;
  @IsString() @MinLength(1) @MaxLength(600)
  text!: string;
}
export class MarketingBriefDto {
  @IsString() @IsIn(["marketing-brief/v1"])
  version!: "marketing-brief/v1";
  @IsString() @MaxLength(240)
  audience!: string;
  @IsString() @MaxLength(600)
  sellingPoints!: string;
  @IsArray() @ArrayMaxSize(4) @ArrayUnique() @IsIn(MARKETING_CHANNELS, { each: true })
  channels!: string[];
  @IsArray() @ArrayMaxSize(4) @ArrayUnique((answer: MarketingBriefAnswerDto) => answer.field)
  @ValidateNested({ each: true }) @Type(() => MarketingBriefAnswerDto)
  conversation!: MarketingBriefAnswerDto[];
}
export class MarketingTaskDraftDto extends MarketingEnterpriseQueryDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(70)
  product!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ArrayUnique() @IsIn(MARKETING_TASK_OPTIONS.markets, { each: true })
  markets!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(9) @ArrayUnique() @IsIn(MARKETING_TASK_OPTIONS.countries, { each: true })
  countries!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ArrayUnique() @IsIn(MARKETING_TASK_OPTIONS.languages, { each: true })
  languages!: string[];
  @IsString() @IsIn(MARKETING_TASK_OPTIONS.goals)
  goal!: string;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsString() @IsIn(["content", "landing-page"])
  outputMode?: "content" | "landing-page";
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsObject() @ValidateNested() @Type(() => MarketingBriefDto)
  brief?: MarketingBriefDto;
}
export function requireCompleteMarketingBrief(draft: MarketingTaskDraftDto): void {
  if (draft.brief && (!draft.brief.audience.trim() || !draft.brief.sellingPoints.trim() || !draft.brief.channels.length || !draft.outputMode)) {
    throw new BadRequestException("Complete and save the marketing brief before generation");
  }
}
export class CreateMarketingTaskDto extends MarketingEnterpriseQueryDto {
  @ValidateNested() @Type(() => MarketingTaskDraftDto)
  draft!: MarketingTaskDraftDto;
  @IsInt() @IsIn([1, 2, 3, 4])
  step!: 1 | 2 | 3 | 4;
}
export class UpdateMarketingTaskDto extends CreateMarketingTaskDto {
  @IsInt() @Min(1) @Max(2147483646)
  expectedRevision!: number;
}

/** Also validate direct service calls; no entry point can bypass server validation. */
export function marketingInput<T extends MarketingEnterpriseQueryDto>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException("Invalid marketing task request");
  const value = plainToInstance(type, input);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length ||
      (value instanceof CreateMarketingTaskDto && (!value.draft || value.enterpriseId !== value.draft.enterpriseId))) {
    throw new BadRequestException("Invalid marketing task request");
  }
  return value;
}
export function marketingRecordId(id: string): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new BadRequestException("Invalid marketing task request");
  return id;
}

export type MarketingTaskDto = {
  id: string;
  enterpriseId: string;
  ownerMemberId: string;
  revision: number;
  draft: MarketingTaskDraftDto;
  step: 1 | 2 | 3 | 4;
  createdAt: string;
  updatedAt: string;
  synthetic: boolean;
};
export type MarketingTaskVersionDto = {
  revision: number;
  draft: MarketingTaskDraftDto;
  step: 1 | 2 | 3 | 4;
  actorMemberId: string;
  createdAt: string;
};
export type MarketingTaskPageDto = { items: MarketingTaskDto[]; total: number; page: number; pageSize: number };
