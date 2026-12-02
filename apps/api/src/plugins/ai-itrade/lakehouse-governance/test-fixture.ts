import type { BusinessScope } from "../business-access/types";
import { GovernanceDomainService } from "./domain.service";
import { governanceMutationDto, governanceViewDto } from "./lakehouse-governance.dto";
import type { GovernanceAudit, GovernanceRepository } from "./store";
import type { GovernanceRunRecord, GovernanceState } from "./types";

export const exerciseScope = (patch: Partial<BusinessScope> = {}): BusinessScope => ({
  tx: {} as BusinessScope["tx"], projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A",
  role: "user", recordVisibility: "own-or-assigned", synthetic: true, ...patch,
});
export const mutationInput = (expectedRevision = 0, requestKey = "exercise-request-1") => ({ enterpriseId: "enterprise-A", expectedRevision, requestKey });
const key = (c: BusinessScope) => JSON.stringify([c.projectId, c.enterpriseId, c.workspaceId, c.memberId]);

/** In-memory transactional repository DOUBLE, explicitly NOT PostgreSQL or the real Gate.
 * It tests the production domain's rollback contract; root must test real SQL/permission/session paths.
 */
export function governanceFixture() {
  let states = new Map<string, GovernanceState>(), runs = new Map<string, GovernanceRunRecord[]>(), audits: { scope: string; event: GovernanceAudit }[] = [];
  let auditFailure = false, appendFailure = false, historyTotalOverride: number | null = null;
  const calls: { method: string; scope: string; tx: BusinessScope["tx"] }[] = [];
  const note = (method: string, c: BusinessScope) => { calls.push({ method, scope: key(c), tx: c.tx }); };
  const repository: GovernanceRepository = {
    async lock(c) { note("lock", c); },
    async read(c) { note("read", c); return structuredClone(states.get(key(c)) ?? null); },
    async write(c, state) { note("write", c); states.set(key(c), structuredClone(state)); },
    async findRun(c, requestKey) { note("findRun", c); return structuredClone((runs.get(key(c)) ?? []).find(r => r.requestKey === requestKey) ?? null); },
    async appendRun(c, run) {
      note("appendRun", c); if (appendFailure) throw new Error("Synthetic run insert failure");
      const list = runs.get(key(c)) ?? [];
      if (list.some(r => r.requestKey === run.requestKey || r.revisionAfter === run.revisionAfter)) throw new Error("Synthetic unique constraint failure");
      runs.set(key(c), [...list, structuredClone(run)]);
    },
    async history(c, page, pageSize) {
      note("history", c); const list = [...runs.get(key(c)) ?? []].sort((a, b) => b.revisionAfter - a.revisionAfter);
      return { items: structuredClone(list.slice((page - 1) * pageSize, page * pageSize)), page, pageSize, total: historyTotalOverride ?? list.length };
    },
    async audit(c, event) { note("audit", c); if (auditFailure) throw new Error("Synthetic AuditLog failure"); audits.push({ scope: key(c), event: structuredClone(event) }); },
  };
  const domain = new GovernanceDomainService(repository);
  async function transaction<T>(operation: () => Promise<T>): Promise<T> {
    const before = structuredClone({ states, runs, audits });
    try { return await operation(); }
    catch (error) { ({ states, runs, audits } = before); throw error; }
  }
  return { domain, repository, transaction, calls, state: (c: BusinessScope) => states.get(key(c)),
    runs: (c: BusinessScope) => runs.get(key(c)) ?? [], audits: () => audits,
    failAudit() { auditFailure = true; }, failAppend() { appendFailure = true; },
    overrideTotal(total: number) { historyTotalOverride = total; }, seedState(c: BusinessScope, state: GovernanceState) { states.set(key(c), structuredClone(state)); },
  };
}

/** Actual DTO -> production domain service -> production wire serializer -> JSON roundtrip.
 * Storage is the clearly identified unit-test repository double above, never a claimed PG fixture.
 */
export async function governanceProducerSample() {
  const f = governanceFixture(), c = exerciseScope(), q = governanceViewDto({ enterpriseId: c.enterpriseId });
  const before = await f.transaction(() => f.domain.view(c, q.page, q.pageSize));
  const checked = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(0, "producer-check-1")), "check", null));
  const sourceRepaired = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(1, "producer-source-1")), "repair", "source"));
  const countryRepaired = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(2, "producer-country-1")), "repair", "country"));
  const eventRepaired = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(3, "producer-event-1")), "repair", "event"));
  const replay = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(0, "producer-check-1")), "check", null));
  const exported = await f.transaction(() => f.domain.export(c));
  return JSON.parse(JSON.stringify({ before, checked, sourceRepaired, countryRepaired, eventRepaired, replay, exported })) as {
    before: typeof before; checked: typeof checked; sourceRepaired: typeof sourceRepaired; countryRepaired: typeof countryRepaired;
    eventRepaired: typeof eventRepaired; replay: typeof replay; exported: typeof exported;
  };
}
