import { BadRequestException } from "@nestjs/common";
import { plainToInstance, Transform } from "class-transformer";
import { IsInt, IsString, Matches, Max, Min, validateSync } from "class-validator";
import type { LedgerKind } from "./access.port";

export class LedgerQuery {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  enterpriseId!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(1000000)
  page = 1;
  @Transform(({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(50)
  pageSize = 20;
}
export function ledgerQuery(input: unknown): LedgerQuery {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => !["enterpriseId", "page", "pageSize"].includes(key))) throw new BadRequestException("Invalid ledger query");
  const query = plainToInstance(LedgerQuery, input);
  if (validateSync(query, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) {
    throw new BadRequestException("Invalid ledger query");
  }
  return query;
}
export function directoryQuery(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw new BadRequestException("Invalid ledger query");
}
export function ledgerKind(value: LedgerKind): LedgerKind {
  if (value !== "marketing" && value !== "trade") throw new BadRequestException("Invalid ledger kind");
  return value;
}
export function recordId(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new BadRequestException("Invalid record");
  return value;
}
