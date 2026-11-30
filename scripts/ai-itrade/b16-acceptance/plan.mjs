export const policy = Object.freeze({
  explicitExecution: true, importSideEffects: false, credentials: 'ROOT_ADAPTER_ONLY_AFTER_OWNERSHIP_GUARD',
  actorIdsOnlyInPublicFixture: true, sessionOwner: 'ORIGINAL_ADMIN_AND_CLIENT_AUTH',
  sessionStrategy: 'CACHE_AND_PROBE_ORIGINAL_EXPIRY_NO_UNNECESSARY_RELOGIN', maximumFreshLogins: 8,
  retryOn429: false, retryWritesAutomatically: false, modelCalls: 0,
  grantOwner: 'ORIGINAL_ADMIN_WORKSPACE_GRANT', mutations: 'SYNTHETIC_EXACT_SCOPE_ONLY',
  cleanup: 'REVOKE_NEW_READ_WITH_CURRENT_ORIGINAL_CAS_NEVER_RESTORE_REVOKED_AUTHORITY',
});

/** These checks require original owner transactions/clock/SQL/native evidence, not front props. */
export const ownerScenarios = Object.freeze([
  { id: 'admin-source-drift', requires: 'Fresh never-granted target/request for each target name/status/token/grant drift; exact old source fails; old decisions cannot restore historical revoke.' },
  { id: 'admin-applicant-drift', requires: 'Fresh requests with original applicant role, explicit manage grant, RBAC, token, session revoke/expiry drift; approve, return and exact replay all recheck current authority.' },
  { id: 'admin-clock-boundaries', requires: 'Original source epoch/session expires at 900s; request expiresAt <= original session expiry; final original owner clock check after successful audit; transaction rollback on boundary crossing.' },
  { id: 'admin-concurrent-decisions', requires: 'Two original HTTP decisions race; exact replay can return same result, conflicting decisions fail409; one original grant, one immutable decision, no duplicate grant/audit effect.' },
  { id: 'original-audit-rollback', requires: 'CID-scoped original success-audit fault rolls back Admin grant+decision and client decision; exact root trigger/function removal in finally; no broad SQL mutation.' },
  { id: 'client-current-authority', requires: 'Original ClientMember marketing review permission and knowledge operate+review+query/source admission revocation; original member/session/enterprise state drift rejects before immutable decision.' },
  { id: 'knowledge-exact-version', requires: 'Original saved v1 remains exact after private v2 draft; source disable/delete/admission/share revocation blocks; approved remains unpublished and pending never grants search authority.' },
  { id: 'sql-audit-and-model-accounting', requires: 'Match original grant four-tuple, CAS/history, immutable client source/version and correlated success/refusal audit; original model accounting before/after equal; cleanup target guard and exact marker proof.' },
]);

export function plan() {
  return { status: 'NOT_RUN', policy, requiredAdapterExports: ['assertOwnership', 'loadContext'],
    core: [
      'admin: distinct original requester/reviewer/target; target no grant plus minimal ledger-view RBAC; before ledger404',
      'admin: real directory/targets/requests page objects; generic original PATCH read expansion403 with null CAS',
      'admin: create/return and create/approve; self/target/no-range/anonymous denials; immutable detail reread and exact replay',
      'admin: original grant read+version; target ledger200; generic PATCH manage expansion403; null revoke200 with current CAS',
      'admin: revoke gives ledger404; stale revoke409, old decision409, direct restoration403; finally revoke if failure left a new read',
      'clients: original ClientMember only; supplied original pending marketing and knowledge refs each approve/return',
      'clients: page1/page2/detail; self/author/outsider/crossenterprise/Admin-token/anonymous refusals; exact original decision bodies',
      'clients: immutable source/version/hash reread, exact replay and conflict; no publication/model endpoint calls',
    ], ownerScenarios: ownerScenarios.map(v => ({ ...v, status: 'NOT_RUN' })),
    nativeUi: { status: 'NOT_RUN', requires: 'Root visible original host: 1440/390, keyboard/focus, denial clears old content, enterprise/identity change, refresh/relogin, original Admin shell and ClientMember auth.' },
    missing: 'Missing actor/ref/owner/endpoint is BLOCKED or NOT_RUN; core HTTP_PASS never implies full acceptance.' };
}
