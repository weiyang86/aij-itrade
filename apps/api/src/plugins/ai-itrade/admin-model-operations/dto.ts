import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Transform } from "class-transformer";
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, validateSync } from "class-validator";
import type { RunStatus } from "./owner.port";

const integer = ({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value;
export class ModelRunsQuery {
  @Transform(integer) @IsInt() @Min(1) @Max(10000) page = 1;
  @Transform(integer) @IsInt() @Min(1) @Max(100) pageSize = 25;
  @IsOptional() @IsIn(["queued", "running", "succeeded", "failed", "unknown"]) status?: RunStatus;
  @IsOptional() @IsString() @MaxLength(64) @Matches(/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/) modelCode?: string;
  @IsOptional() @IsString() @MaxLength(40) @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/) startAt?: string;
  @IsOptional() @IsString() @MaxLength(40) @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/) endAt?: string;
}
export function modelRunsQuery(input: unknown): ModelRunsQuery {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.values(input).some(value => value == null)
    || Object.keys(input).some(key => !["page", "pageSize", "status", "modelCode", "startAt", "endAt"].includes(key))) throw new BadRequestException("Invalid run query");
  const query = plainToInstance(ModelRunsQuery, input);
  if (validateSync(query, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length
    || (query.startAt && query.endAt && Date.parse(query.startAt) > Date.parse(query.endAt))) throw new BadRequestException("Invalid run query");
  return query;
}
export function modelRunId(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new BadRequestException("Invalid run id");
  return value;
}
export function noRunQuery(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length) throw new BadRequestException("Invalid run query");
}
