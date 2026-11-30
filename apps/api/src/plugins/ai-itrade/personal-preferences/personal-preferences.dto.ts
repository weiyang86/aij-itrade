import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, Max, Min, validateSync } from "class-validator";
import type { PersonalPreferencesScope } from "./access.port";
import type { PersonalPreferencesRow } from "./personal-preferences.repository";
import { isPersonalPreferenceLanguage, PERSONAL_PREFERENCE_LANGUAGES, type PersonalPreferenceLanguage, type PersonalPreferencesDto } from "./types";

export class SavePersonalPreferencesDto {
  @IsInt() @Min(0) @Max(2147483646)
  expectedRevision!: number;
  @IsIn(PERSONAL_PREFERENCE_LANGUAGES)
  uiLocale!: PersonalPreferenceLanguage;
  @IsIn(PERSONAL_PREFERENCE_LANGUAGES)
  defaultBusinessLanguage!: PersonalPreferenceLanguage;
}
export function personalPreferencesInput(input: unknown): SavePersonalPreferencesDto {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException("Invalid personal preferences");
  const allowed = ["expectedRevision", "uiLocale", "defaultBusinessLanguage"];
  // Inspect the original keys: class-transformer intentionally drops constructor/__proto__.
  if (Object.keys(input).length !== allowed.length || Object.keys(input).some(key => !allowed.includes(key))
    || allowed.some(key => !Object.hasOwn(input, key))) throw new BadRequestException("Invalid personal preferences");
  const dto = plainToInstance(SavePersonalPreferencesDto, input);
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length) {
    throw new BadRequestException("Invalid personal preferences");
  }
  return dto;
}
export function personalPreferencesQuery(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) {
    throw new BadRequestException("Personal preferences do not accept a scope selector");
  }
}
/** Explicit wire serializer: no identity fields or Date objects escape. */
export function serializePersonalPreferences(scope: PersonalPreferencesScope, row: PersonalPreferencesRow | null): PersonalPreferencesDto {
  const unavailable = () => new ServiceUnavailableException("Personal preferences unavailable");
  if (!scope.projectId || !scope.memberId || !isPersonalPreferenceLanguage(scope.defaultBusinessLanguage)) throw unavailable();
  if (!row) return { projectId: scope.projectId, memberId: scope.memberId, revision: 0, uiLocale: "zh",
    defaultBusinessLanguage: scope.defaultBusinessLanguage, source: "project-default", updatedAt: null };
  if (row.projectId !== scope.projectId || row.memberId !== scope.memberId || !Number.isInteger(row.revision)
    || row.revision < 1 || row.revision > 2147483647 || !isPersonalPreferenceLanguage(row.uiLocale)
    || !isPersonalPreferenceLanguage(row.defaultBusinessLanguage) || !row.updatedAt) throw unavailable();
  const timestamp = new Date(row.updatedAt);
  if (!Number.isFinite(timestamp.getTime())) throw unavailable();
  return { projectId: row.projectId, memberId: row.memberId, revision: row.revision, uiLocale: row.uiLocale,
    defaultBusinessLanguage: row.defaultBusinessLanguage, source: "personal", updatedAt: timestamp.toISOString() };
}
