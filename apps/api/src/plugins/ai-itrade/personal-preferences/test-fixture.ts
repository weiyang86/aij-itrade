/** Synthetic transaction double for candidate tests only; NOT DB/auth/HTTP acceptance evidence. */
import { UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { PersonalPreferencesAccess, PersonalPreferencesScope } from "./access.port";
import { PersonalPreferencesRepository, type PersonalPreferencesRow } from "./personal-preferences.repository";
import { PersonalPreferencesService } from "./personal-preferences.service";

export function personalPreferencesFixture() {
  const request = { client: { id: "member-A", email: null, nickname: "Synthetic member" },
    clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 0 }, correlationId: "cid-synthetic" } as ClientRequest;
  let rows: PersonalPreferencesRow[] = [], audits: unknown[] = [];
  let auditFailure = false, storageFailure = false;
  let beforeReturn: (() => void) | null = null;
  const actions: string[] = [], queries: { sql: string; values: unknown[] }[] = [];
  const access: PersonalPreferencesAccess = {
    async run<T>(r: ClientRequest, action: "read" | "save", operation: (scope: PersonalPreferencesScope) => Promise<T>): Promise<T> {
      actions.push(action);
      if (!r.clientClaims || r.client?.id !== r.clientClaims.sub) throw new UnauthorizedException();
      const working = structuredClone(rows), pendingAudits = [...audits];
      const tx = {
        async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
          const sql = strings.join("?"); queries.push({ sql, values });
          if (storageFailure) throw new Error("Synthetic storage failure");
          const [projectId, memberId] = values as string[];
          const index = working.findIndex(row => row.projectId === projectId && row.memberId === memberId);
          if (sql.includes("SELECT project_id")) return index < 0 ? [] : [structuredClone(working[index])];
          if (sql.includes("INSERT INTO")) {
            if (index >= 0) return [];
            const row = { projectId, memberId, uiLocale: values[2], defaultBusinessLanguage: values[3], revision: 1,
              updatedAt: new Date("2026-11-30T12:00:00.000Z") } as PersonalPreferencesRow;
            working.push(row); return [structuredClone(row)];
          }
          if (sql.includes("UPDATE public.ai_itrade_personal_preference")) {
            const [uiLocale, defaultBusinessLanguage, project, member, revision] = values;
            const row = working.find(row => row.projectId === project && row.memberId === member && row.revision === revision);
            if (!row) return [];
            Object.assign(row, { uiLocale, defaultBusinessLanguage, revision: row.revision + 1, updatedAt: new Date("2026-11-30T12:01:00.000Z") });
            return [structuredClone(row)];
          }
          throw new Error("Unexpected SQL in candidate transaction double");
        },
        auditLog: { async create(value: unknown) {
          if (auditFailure) throw new Error("Synthetic audit failure");
          pendingAudits.push(structuredClone(value)); return value;
        } },
      } as unknown as Prisma.TransactionClient;
      const result = await operation({ tx, projectId: "project-A", memberId: r.clientClaims.sub,
        correlationId: r.correlationId ?? null, defaultBusinessLanguage: "id" });
      beforeReturn?.();
      rows = working; audits = pendingAudits;
      return result;
    },
  };
  const repository = new PersonalPreferencesRepository(), service = new PersonalPreferencesService(access, repository);
  return { service, repository, access, request, actions, queries, get rows() { return rows; }, get audits() { return audits; },
    failAudit(value = true) { auditFailure = value; }, failStorage(value = true) { storageFailure = value; },
    beforeReturn(callback: () => void) { beforeReturn = callback; } };
}
