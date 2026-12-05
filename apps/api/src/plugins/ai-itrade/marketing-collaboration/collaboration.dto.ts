import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { IsInt, IsString, Matches, Max, Min, validateSync } from "class-validator";

export class CollaborationQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  enterpriseId!: string;
}
export class CollaborationMutationDto extends CollaborationQueryDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/)
  expectedRevision!: string;
}
export class HandoverMutationDto extends CollaborationQueryDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  memberId!: string;
  @IsInt() @Min(1) @Max(2147483646)
  expectedRevision!: number;
}
const allowedFields = new Map<unknown, readonly string[]>([
  [CollaborationQueryDto, ["enterpriseId"]], [CollaborationMutationDto, ["enterpriseId", "expectedRevision"]],
  [HandoverMutationDto, ["enterpriseId", "memberId", "expectedRevision"]],
]);
export function collaborationInput<T extends CollaborationQueryDto>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException("Invalid collaboration request");
  const keys = allowedFields.get(type) ?? [];
  if (Object.keys(input).some(key => !keys.includes(key))) throw new BadRequestException("Invalid collaboration request");
  const value = plainToInstance(type, input);
  if (validateSync(value, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) {
    throw new BadRequestException("Invalid collaboration request");
  }
  return value;
}
export function collaborationId(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new BadRequestException("Invalid collaboration request");
  return value;
}
