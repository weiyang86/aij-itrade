import { Transform } from "class-transformer";
import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from "class-validator";

const id = /^[A-Za-z0-9_-]{1,128}$/;
// Reject blank, exponential, array and null pagination instead of coercing them.
const integer = ({ value }: { value: unknown }) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value;

export class AdminWorkspaceGrantParamsDto {
  @IsString() @Matches(id) workspaceId!: string;
}
export class AdminWorkspaceGrantTargetParamsDto extends AdminWorkspaceGrantParamsDto {
  @IsString() @Matches(/^(?:c[a-z0-9]{24}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/) sysUserId!: string;
}
export class AdminWorkspaceGrantQueryDto {
  @ValidateIf((_object, value) => value !== undefined) @IsString() @MaxLength(80) q?: string;
  @Transform(integer) @IsInt() @Min(1) @Max(100000) page = 1;
  @Transform(integer) @IsInt() @Min(1) @Max(100) pageSize = 20;
}
export class AdminWorkspaceGrantEmptyQueryDto {}
export class UpdateAdminWorkspaceGrantDto {
  @IsIn(["read", "manage", null]) mode!: "read" | "manage" | null;
  // null is explicit and valid; undefined is never a wildcard version.
  @ValidateIf((_object, value) => value !== null) @IsString() @Matches(/^[a-f0-9]{64}$/) expectedVersion!: string | null;
}
