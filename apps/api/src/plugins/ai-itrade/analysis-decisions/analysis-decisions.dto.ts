import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, validateSync } from "class-validator";
import { QuestionEnterpriseDto } from "../business-questions/business-questions.dto";

export class CreateDecisionDto extends QuestionEnterpriseDto {
  @IsInt() @IsIn([7, 30, 90])
  days!: 7 | 30 | 90;
  @IsString() @Matches(/^[\x21-\x7e]{16,128}$(?![\s\S])/)
  requestKey!: string;
}
export function decisionInput(input: unknown): CreateDecisionDto {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(k => !["enterpriseId", "days", "requestKey"].includes(k))) throw new BadRequestException("Invalid analysis decision request");
  const value = plainToInstance(CreateDecisionDto, input);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) throw new BadRequestException("Invalid analysis decision request");
  return value;
}
