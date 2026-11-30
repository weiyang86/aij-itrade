import { ConflictException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { PersonalPreferencesScope } from "./access.port";
import type { SavePersonalPreferencesDto } from "./personal-preferences.dto";
import type { PersonalPreferenceLanguage } from "./types";

export type PersonalPreferencesRow = {
  projectId: string; memberId: string; uiLocale: PersonalPreferenceLanguage;
  defaultBusinessLanguage: PersonalPreferenceLanguage; revision: number; updatedAt: Date | string;
};
@Injectable()
export class PersonalPreferencesRepository {
  async read(scope: PersonalPreferencesScope): Promise<PersonalPreferencesRow | null> {
    const rows = await scope.tx.$queryRaw<PersonalPreferencesRow[]>`
      SELECT project_id AS "projectId", member_id AS "memberId", ui_locale AS "uiLocale",
        default_business_language AS "defaultBusinessLanguage", revision, updated_at AS "updatedAt"
      FROM public.ai_itrade_personal_preference WHERE project_id = ${scope.projectId} AND member_id = ${scope.memberId}`;
    if (rows.length > 1) throw new ServiceUnavailableException("Personal preferences unavailable");
    return rows[0] ?? null;
  }

  async save(scope: PersonalPreferencesScope, input: SavePersonalPreferencesDto): Promise<PersonalPreferencesRow> {
    // CAS0 is a conditional create, never an upsert that overwrites another writer.
    const rows = input.expectedRevision === 0
      ? await scope.tx.$queryRaw<PersonalPreferencesRow[]>`
        INSERT INTO public.ai_itrade_personal_preference
          (project_id, member_id, ui_locale, default_business_language, revision, updated_at)
        VALUES (${scope.projectId}, ${scope.memberId}, ${input.uiLocale}, ${input.defaultBusinessLanguage}, 1, CURRENT_TIMESTAMP)
        ON CONFLICT (project_id, member_id) DO NOTHING
        RETURNING project_id AS "projectId", member_id AS "memberId", ui_locale AS "uiLocale",
          default_business_language AS "defaultBusinessLanguage", revision, updated_at AS "updatedAt"`
      : await scope.tx.$queryRaw<PersonalPreferencesRow[]>`
        UPDATE public.ai_itrade_personal_preference SET ui_locale = ${input.uiLocale},
          default_business_language = ${input.defaultBusinessLanguage}, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE project_id = ${scope.projectId} AND member_id = ${scope.memberId} AND revision = ${input.expectedRevision}
        RETURNING project_id AS "projectId", member_id AS "memberId", ui_locale AS "uiLocale",
          default_business_language AS "defaultBusinessLanguage", revision, updated_at AS "updatedAt"`;
    if (!rows.length) throw new ConflictException("Personal preferences revision conflict");
    if (rows.length !== 1 || rows[0].revision !== input.expectedRevision + 1) throw new ServiceUnavailableException("Personal preferences unavailable");
    return rows[0];
  }
}
