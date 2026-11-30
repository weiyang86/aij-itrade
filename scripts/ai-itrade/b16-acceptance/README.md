# B16 root acceptance tooling

Test tools only, no business module/owner/auth implementation. Importing `main.mjs`, `plan.mjs` or `http-matrix.mjs` performs no config, credential, HTTP or DB work. The worker ran only the pure checks below. Production/native/DB acceptance is **NOT_RUN** here.

## Pure contract checks

After integration (own locked dependencies installed):

```sh
node scripts/ai-itrade/b16-acceptance/contract.mjs
node --test scripts/ai-itrade/b16-acceptance/safety.test.mjs
pnpm exec eslint scripts/ai-itrade/b16-acceptance --max-warnings=0
```

Before integration, explicitly select read-only candidate roots:

```sh
node scripts/ai-itrade/b16-acceptance/contract.mjs \
  --source-root /absolute/business/source \
  --admin-source-root /absolute/A/candidate \
  --business-source-root /absolute/C/candidate
```

`sourceRoot` defaults to cwd and supplies original SDK/contracts, CampaignReviewService and KnowledgeSharingService. A supplies actual DTO/projector; C supplies actual API/model/controller and original fence. No delivered code imports fixed sibling paths. This runner executes production serializers against synthetic raw rows, JSON serialization, original success-envelope factory, original SDK `createClientApi`, C API factory, C validators and C controller/decision reread. Its fetch replacement is in process and restored in `finally`; run it in a separate serial process. It does not call owner authorization, SQL, login or model execution. Admin response checking uses an independent strict allowlist oracle, **not** the unavailable B Admin UI consumer; root must separately verify B/native.

Checks cover all pending/approved/returned states, detail/list distinction, metadata without knowledge content, immutable saved v1 content/hash, first page of 20/total21, nonempty second page, empty second page and total0, exact approve/return request vocabulary, real DTO whitelist, original controller POST→GET confirmation, bare array/page/double envelope mismatches, invalid dates/states, and safe SDK error classification. A sample 900s expiry is a wire sample; it is **not** real session-expiry evidence. Marketing/knowledge page containers are constructed around actual serializer outputs, not real repository queries. HTTP/SQL must establish actual totals, ordering, visibility and source admission.

## Root HTTP interface (frozen)

```sh
node scripts/ai-itrade/b16-acceptance/main.mjs --plan
node scripts/ai-itrade/b16-acceptance/main.mjs --execute --adapter /absolute/root-private-adapter.mjs
```

Only explicit `--execute --adapter <absolute module>` imports the adapter. It must export:

```js
// Reuse loadTestState + withTestDatabase and original project/container/volume guard.
// Return only this binding, after each original ownership check succeeds.
export async function assertOwnership() {
  return { instanceId, repository, projectId, namespace };
}

// Called ONLY after assertOwnership succeeds. The root implements this privately.
export async function loadContext({ ownership, policy }) {
  // Root may now read its guarded, private B16-actors.json and valid saved refs.
  // Validate exact ownership binding and synthetic provenance. Never log auth.
  return {
    evidenceMode: 'LIVE_HTTP',
    sourceRoot: '/absolute/integrated/business/repository', // optional; default cwd
    fixture: publicFixture,
    http,       // original root HTTP/auth implementation; specified below
    hooks,      // optional named real-owner checks; absent means NOT_RUN
    persist,    // optional async receipt => original privateJson(..., receipt)
  };
}
```

`assertOwnership` is called before the private loader and before **every** HTTP request, including cleanup. Its returned four fields must exactly equal `fixture` on every call. No loader is supplied by this candidate, and the worker never opens the root's private file. An invalid guard is blocked before HTTP. The adapter module itself must have no top-level private loading; keep it inside `loadContext` after the guard.

Public fixture (IDs only; recursive password/token/cookie/session/secret fields are rejected):

```js
const publicFixture = {
  instanceId, repository, projectId, namespace,
  enterprises: { a: { id, workspaceId }, b: { id, workspaceId } },
  admins: { requester: { id }, reviewer: { id }, target: { id }, outsider: { id } },
  clients: { marketingReviewer: { id: client0 }, knowledgeReviewer: { id: client1 }, outsider: { id } },
  marketing: { approve: { id, campaignId }, return: { id, campaignId } },
  knowledge: { approve: { id }, return: { id } },
};
```

Admin requester/reviewer/target are distinct original SysUsers; outsider is a fourth no-range actor. Requester and reviewer need explicit enterprise Workspace **manage** plus original grant-manage/request/review permissions. Target must be active, non-super, originally **never granted** in this exact four-tuple, and already have minimal ledger-view RBAC. Its missing grant must yield ledger404 before creation. Directory and target fixtures must be visible in page1 (20); original grant search is bounded to three pages of100, otherwise BLOCKED. Core return runs before approve against the same never-granted target, with distinct request keys. These records and original suspended grant history are deliberately retained; a repeat live run needs a fresh guarded target, never deletion/restoration of history.

Client actors are original ClientMembers, with no Admin-token mapping. Preserve the existing different grants: only `clients.marketingReviewer` (client0) reviews marketing, only `clients.knowledgeReviewer` (client1) reviews knowledge. They must differ from each other and from each reviewed source's creator/applicant/author. Marketing applicant must be client1; knowledge author must be client0. Knowledge applicant must match a declared original client ID in this fixture (usually client0; add an ID-only alias if different). Self-refusal uses that original ID's explicit alias, never an adapter's path-based identity substitution. Marketing reviewer has valid enterprise b scope, so its wrong-enterprise binding yields404; knowledge reviewer lacks b scope and must yield403. Outsider has no a scope and yields403. Knowledge queue/read/decision need operate + `plugin.ai-itrade.knowledge-sharing.review` + `workspace.knowledge.query` and original source admission. Supply separate **original pending** approve/return refs for each type, from real saved synthetic sources, unpublished knowledge, and current marketing version. This tool creates no campaign/source/model state or extra review privilege.

```js
async function http({ name, actor, method, path, body }) {
  // actor: 'admins.requester'|'admins.reviewer'|'admins.target'|'admins.outsider'
  //      | 'clients.marketingReviewer'|'clients.knowledgeReviewer'|'clients.outsider'
  //      | an explicitly declared original applicant alias in fixture.clients
  //      | 'anonymous'
  // path starts /admin or /client; original root transport supplies /api base.
  // Return RAW original envelope, never pre-unwrapped .data.
  return { status, headers, envelope, correlationId };
}
```

Reuse original Admin login/session/bearer/CSRF and original client Cookie/CSRF HTTP helpers. The adapter owns private credentials and caches/probes valid original sessions; only expired/invalid sessions may require original login. Policy allows at most8 fresh logins; reused IDs under different explicit role aliases share the same original session. Root scenarios must budget any additional login explicitly rather than forcing every actor to reauthenticate. Stop on429, never retry/clear the original limiter. HTTP must retain real CID/header/content-type/cache/envelope, bounded response parsing, redirect refusal, timeouts and current target guard. The tool validates raw CID uniqueness and response/header equality; plugin success/refusal is private,no-store. Original `/admin/workspaces` errors preserve their existing AuthExceptionFilter: exact safe `{success:false,data:null,message}` plus CID header/no-store (no invented nested plugin error or forced private header).

Core directly checks original generic expansion403 (null→read and read→manage), original grant/version read, ledger404→200, successful null revocation with current original CAS, immediate ledger404, stale revoke409, old decision409, direct history restoration403 and new-request history409. It also checks actual ClientMember page1/page2/detail, self/author/crossenterprise/outsider/Admin-token/anonymous refusals, both decision body forms, immutable source reread, exact replay and conflict. It does not publish, withdraw, invoke models or clear sessions/rate limits.

## Root owner hooks and cleanup

`plan.mjs` gives the eight exact hook IDs and required original-owner evidence. Each optional `hooks[id]` is:

```js
async function hook({ request, fixture, policy }) {
  // Root executes/asserts original owner HTTP/transaction/SQL/clock checks here.
  // Fresh targets/saved refs for each drift/race. Own exact cleanup in finally.
  return { status: 'PASS', realOwner: true,
    evidence: ['relative/redacted/root-evidence.json'],
    cleanup: 'NOT_CREATED' }; // or RESTORED_EXACT_PRETEST / REMOVED_EXACT
}
```

The request wrapper signature is `request(name, actor, path, expectedStatusOrArray, {method,body}?)`; it invokes the original target guard and validates raw responses. Each name/CID must be unique. Root may use a separate original harness for parallel HTTP, transaction barriers and original clock checks, then name its inspectable redacted evidence. A hook receipt is root-supplied evidence, not independently validated SQL. Missing hooks stay NOT_RUN and the aggregate stays INCOMPLETE; root can also execute/record these checks outside this tool.

Root scenarios must include old target/name/token/grant/source drift, applicant role/grant/session changes on approve/return/replay, true original900s expiry, original post-audit final clock, duplicate/concurrent decisions, CID-scoped original audit failure rollback, client review/source/member revocation, accurate saved knowledge v1 after a private v2 draft, source disable/delete, original SQL four-tuple/history/CAS, correlated success/refusal audit and equal original model accounting. No broad SQL recipes or credential/state writer is included. Native UI/refresh/relogin are separate NOT_RUN root checks.

After any attempted Admin mutation, including unknown or incorrectly successful forbidden writes, `finally` rereads only the exact synthetic target's original grant. If active read remains, it revokes with its current original CAS, checks ledger404 and retains history. It never restores revoked authority or deletes request/audit history. Cleanup failure is FAIL with ROOT_ACTION_REQUIRED. Hook-created temporary state belongs to that hook's guarded exact-marker cleanup; never restore over a concurrent owner change. Real endpoint/owner/fixture absence is BLOCKED/NOT_RUN, malformed actual response is FAIL; neither becomes a pass. Reports contain only check IDs, safe failure codes, actor aliases, paths without query/body, statuses, CIDs, evidence paths and cleanup receipts. `HTTP_PASS` still leaves native/formal acceptance to root.
