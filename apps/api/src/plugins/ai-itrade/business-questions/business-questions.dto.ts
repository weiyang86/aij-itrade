import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Type } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, Min, validateSync } from "class-validator";
import { QUESTION_IDS, type QuestionId } from "./types";

export class QuestionEnterpriseDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/)
  enterpriseId!: string;
}
export class CreateQuestionDto extends QuestionEnterpriseDto {
  @IsString() @IsIn(QUESTION_IDS)
  questionId!: QuestionId;
  @IsString() @Matches(/^[\x21-\x7e]{16,128}$(?![\s\S])/)
  requestKey!: string;
}
export class QuestionListDto extends QuestionEnterpriseDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000)
  page: number = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;
}
export function questionInput<T extends QuestionEnterpriseDto>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException("Invalid business question request");
  const instance = new type();
  const allowed = instance instanceof CreateQuestionDto ? ["enterpriseId", "questionId", "requestKey"]
    : instance instanceof QuestionListDto ? ["enterpriseId", "page", "pageSize"] : ["enterpriseId"];
  // Reject unknown keys before class-transformer can discard prototype-shaped properties.
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new BadRequestException("Invalid business question request");
  const value = plainToInstance(type, input);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) {
    throw new BadRequestException("Invalid business question request");
  }
  return value;
}
export function questionRecordId(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value)) throw new BadRequestException("Invalid business question request");
  return value;
}
