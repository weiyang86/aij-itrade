# IT-B16-A backend candidate — OWNER_CHECK_PENDING

Task `task_28e45b695c0e`, dispatch `ctx_8b678aab18ac`, Run `run_ea85fb033593`.
Registered local Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-ADMIN-ACCESS-REVIEW`.
Start SHA `99d5997ad5c3b5b9e982abb84627c84ef18df5ca`, branch `weiyang86/ITRADE-B16-ADMIN-ACCESS-REVIEW`, clean at start.

## Frozen integration contract

Canonical interfaces: `apps/api/src/plugins/ai-itrade/admin-access-review/ports.ts`; strict input and wire DTOs: adjacent `dto.ts`.
Access token `ITRADE_ADMIN_ACCESS_REVIEW_ACCESS`: `directory(request, callback(scope))`, `run(request, event, {enterpriseId, requestId?}, callback(scope))`.
Events: targets/create/list/detail/decision. Root maps events to registered view/request/review permissions and always requires original grant-manage ability plus explicit current enterprise manage grant, including view/list/targets.
Scope has trusted original Prisma tx, namespace/project/enterprise/Workspace, original actor SysUser/session reference and original session expiry, permissions/CID and exact actor authority fingerprint; directory scope carries only authorized manage Workspace IDs.
Grant token `ITRADE_ADMIN_ACCESS_REVIEW_GRANTS`: `targets(scope,page)`, `snapshot(scope,targetSysUserId)`, `assertApplicantCurrent(scope,applicantReference)`, `applyRead(scope,targetSysUserId,expectedSnapshot)`.
Snapshots contain only safe target `{sysUserId,displayName}`, target fingerprint and original grant fingerprint/version; absent original grant version is `null`.
`applyRead` returns original `{grantId,fingerprint}` and only creates previously-ungranted read inside the same tx. Exact approved replay compares the current original grant fingerprint with the saved resulting fingerprint and never calls apply again.
Original grant fingerprint MUST use Foundation `adminWorkspaceGrantVersion` at SHA `224a2d3735ca20579b1fe2603bfb228b07a51c16`; no second grant algorithm/owner/table.
Root must exclude inactive/deleted/super targets and current actor from targets and reject them at snapshot/apply. Service also rejects self request and self/target decision.
Applicant reference is internal only: original SysUser ID, original session ID/tokenVersion/transport and authority fingerprint; no token, CSRF, credentials, serialized session or identity copy is returned.
Root owns all original auth/session/RBAC/plugin/project checks before/after callback, locks, final clock check and original AuditLog success/failure; audit failure rolls back metadata and grant together.
Required `scope.registerFinalCheck(check)` records source checks that root awaits after callback AND after success audit, immediately before original final actor session clock check. Each registered service check ends with original applicant authority/session authorization as its last await; target/grant checks precede it. Missing registration support fails closed.
Request expiry is `min(createdAt + 24 hours, original applicant session expiresAt)`; original sessions normally last 900 seconds, so the displayed expiry reflects that actual cap. Exact terminal decision retries remain readable after application TTL only while original applicant authority/session/target/applied original grant remain exact; an expired original applicant session still rejects.

## HTTP and wire proposal

Base `/api/admin/plugins/ai-itrade/admin-access-review` (root mounts controller/guards/CSRF/filter).
`GET enterprises?page=1&pageSize=20`; `GET targets?enterpriseId=...&page=1&pageSize=20`;
`POST requests` body `{enterpriseId,targetSysUserId,reason,idempotencyKey}`;
`GET requests?enterpriseId=...&page=1&pageSize=20`; `GET requests/:id?enterpriseId=...`;
`POST requests/:id/decision?enterpriseId=...` body `{expectedRevision,idempotencyKey,decision:"approve"|"return",reason}`.
All IDs canonical `[A-Za-z0-9_-]{1,128}`, body revision is integer, pageSize fixed 20, unknown fields rejected. Requested mode is server-fixed `read`.
Pages are `{items,total,page,pageSize}`; detail fields are id/enterpriseId/workspaceId/applicant/target/requestedMode/reason/state/revision/createdAt/expiresAt/decision; dates ISO UTC.
No raw fingerprints, idempotency keys, grant IDs, session references, username/email/password or capability grants appear on wire.

## Implementation and source evidence

Only this module and this record were written. No controller/module/Guard/RBAC registry/Prisma schema/migration/lockfile/env/dev or public owner was edited. Ignored local dependency installation and Prisma client generation are worktree-local; `node_modules` is a real directory in this checkout, with no link to another checkout. Git stderr (including inherited AppleDouble pack-index warnings) is preserved in module `.artifacts/git-stderr.log`; nothing was cleaned/reset/stashed.

Targeted baseline reads: business `src/client-workspaces/admin-workspace-access.service.ts`, `src/rbac/management-access.service.ts`, `permissions.service.ts`, `plugins/ai-itrade/admin-access/**`, enterprise-ledger access/DTO/repository/service, and current SysUser/AdminAuthSession/AdminWorkspaceGrant/enterprise schema. Business checkout has only the original access reader under `client-workspaces/admin-workspace-*` and no production `adminWorkspaceGrant.create/update/upsert/delete` there. Root subsequently identified the original grant writer in Foundation; worker read committed `admin-workspace-grants.helpers.ts` and `admin-workspace-grants.service.ts` at exact Foundation SHA `224a2d3735ca20579b1fe2603bfb228b07a51c16` read-only. The original helper hashes every original grant field; its source has no release/license grant inferred here.

Actual diff:

- `ports.ts`: exact typed original transaction/access/grant boundary and mandatory final source checks. No default authorization or grant implementation.
- `dto.ts` / `projector.ts`: strict unknown-field rejection and allowlisted safe original SysUser display fields; ISO dates; fixed read; pages of 20. Current original names are projected at read time, never copied into metadata.
- `admin-access-review.service.ts`: immutable request creation, applicant-scoped request-key hashing, independent decision, exact source checks, expiry, CAS, reviewer-scoped decision keys and safe terminal replay. No call to grant apply on replay or return.
- `repository.ts`: parameterized metadata-only SQL in original `scope.tx`; one-statement count/page; exact namespace/project/enterprise/Workspace predicates; creation-key and decision-key transaction locks; row lock and pending/revision CAS. Zero grant/auth/audit writes.
- `metadata.proposal.sql`: unexecuted additive metadata table/FKs/indexes/shape checks and immutable single-decision trigger proposal. Root must adapt/register/validate it; it is not a migration or applied schema.
- `admin-access-review.test.ts`, module strict `tsconfig.json`, `index.ts`: scoped verification and exports, with no root registration.

SQL uses `timestamptz(3)` for all new metadata clocks and projects them without stripping timezone, so JSON-aggregate page dates retain the same instant as detail dates. Immutable references use original SysUser, original session, original grant and existing enterprise/Workspace/project owners. Session reference FK is internal only; root must validate exact session↔user↔namespace relationship and consider session-retention policy before adopting FK. Metadata does not duplicate identities, sessions, bodies, grant state or audit truth. Request/decision text and internal idempotency hashes are module metadata. The enterprise FK preserves project ownership; current exact Workspace mapping is rechecked by root, so remapping makes old requests unusable rather than rewriting history.

## Real DTO/projector wire evidence

Generated by the actual strict DTO/projector test, using explicitly synthetic fixture IDs/names (not a live database):
`apps/api/src/plugins/ai-itrade/admin-access-review/.artifacts/wire-samples.json`.
It contains `createBody`, `decisionBody`, `nonemptyPage`, `emptyPage`, and `detail`; root received the absolute path during implementation for B/D consumption.

```json
{
  "emptyPage": {"items":[],"total":0,"page":1,"pageSize":20},
  "detail": {
    "id":"55555555-5555-4555-8555-555555555555",
    "enterpriseId":"enterprise-A","workspaceId":"workspace-A",
    "applicant":{"sysUserId":"11111111-1111-4111-8111-111111111111","displayName":"申请管理员"},
    "target":{"sysUserId":"33333333-3333-4333-8333-333333333333","displayName":"目标管理员"},
    "requestedMode":"read","reason":"处理企业只读查询","state":"approved","revision":2,
    "createdAt":"2026-11-30T15:45:00.000Z","expiresAt":"2026-11-30T16:00:00.000Z",
    "decision":{
      "reviewer":{"sysUserId":"22222222-2222-4222-8222-222222222222","displayName":"复核管理员"},
      "decision":"approve","reason":"已独立核对工作需要","decidedAt":"2026-11-30T15:46:00.000Z"
    }
  }
}
```

The nonempty page wraps this projected detail in `items:[detail],total:1,page:1,pageSize:20`. Pending details use `state:pending,revision:1,decision:null`; returned details use `state:returned,revision:2,decision.decision:return`. The wire contains no session IDs/claims, raw permission/authority snapshots, hashes, keys, grant reference, username, email, password, token or CSRF values. The synthetic sample request expiry is 15 minutes; its `+08:00` fixture date is normalized by the real projector to UTC.

## Verification

Run from this registered worktree on Node `v24.21.0`, pnpm `10.0.0`:

```sh
pnpm install --offline --frozen-lockfile --ignore-scripts
pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/admin-access-review/tsconfig.json
pnpm exec eslint apps/api/src/plugins/ai-itrade/admin-access-review --max-warnings=0
ITRADE_WRITE_SAMPLES=1 TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/admin-access-review/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/admin-access-review/admin-access-review.test.ts
git diff --check
```

Final results: install PASS (offline; lockfile unchanged); Prisma generation PASS (generation only, no connection/migration/seed); strict module tsc PASS; scoped ESLint PASS; **44/44 tests PASS**, zero failed/skipped/cancelled; diff whitespace PASS. Evidence logs live only in module `.artifacts/` and are ignored. Initial lint found three unused test imports plus a control-character regex rule; corrected. A later added expiry precheck initially had an overly broad `RequestRecord` argument type; narrowed to `Pick<RequestRecord,"expiresAt">` and reran all scoped checks successfully. No unresolved test failure is hidden.

Tests cover actual input DTOs, exact output projection/ISO dates/nonempty and empty pages, missing owners, self review/request and target review rejection, request/decision idempotency conflicts, no-op terminal replay, independent return, two pending requests for one target, concurrent exact creation, serialized approve/return race, source grant version opacity, stale revision, expiry, applicant disabled/revoked/expired/tokenVersion/manage/grant-manage/authority changes, target disabled/super/source changes, current/historical grants, revoked/deleted/different-mode/different-version/hard-deleted approved-grant replay, malformed adapters, invalid source grant result, CAS failure, audit failure, final actor clock, post-audit applicant clock/target drift and post-apply target drift. Real repository methods are exercised against an instrumented Prisma raw-SQL boundary to verify parameterization, metadata-only writes and scoped CAS.

**Limits:** auth/session/RBAC/grant owners, their source clocks, serialization and transaction rollback are explicitly simulated in unit tests. Repository SQL executes through an instrumented boundary, not PostgreSQL. There was no database access, credential/environment copying, real HTTP/server/native page/model/network inference, full API build or registered `verify:task` run. Task registry/real schema/DB/HTTP/native acceptance are root-owned, explicitly outside this worker scope. No address is running; no product acceptance or parent issue closure is claimed.

## Root integration and original-owner gate

Root binds both tokens to original owners, provides the two added scope fields (`actorSessionExpiresAt`, `registerFinalCheck`), maps events to final registered view/request/review permissions and retains explicit enterprise manage + original grant-manage checks for every event. Original success and failure AuditLog writes and all owner checks remain root-owned, including DTO/Guard rejection paths. Root must await final registered checks after its success audit before the original final session authorization; failure rejects and rolls the single tx back. Avoid logging raw reason/body/session references.

Precise original write gate: in the directionally reused `AdminWorkspaceGrantsService.update`, after current scope/target lock and original CAS check but before an expanding write, resolve the trusted current project's AI-iTrade enterprise↔Workspace binding. For that slice deny direct creation, restored suspended/deleted/disabled grants, and read→manage expansion; require the reviewed same-tx read primitive. Preserve immediate `mode:null` revoke and original CAS/no-op behavior; a permitted reduction must not reactivate an ineffective row. Gate through original owner so alternate controllers cannot bypass it; do not broaden to unrelated project/workspace slices. Original reviewed primitive rechecks root-supplied expected target fingerprint and exact original `adminWorkspaceGrantVersion` under original locks, refuses any current/historical grant, and only creates active read. Never use upsert/restore. Original owner must retain/detect hard-delete history or deny ambiguous absence; module metadata alone cannot prove a never-granted target. The proposal's approved-grant FK prevents deleting grants referenced by these decisions without weakening revoke/disable.

Root acceptance sequence: adopt and validate metadata proposal in isolated protected test DB; bind original owners; mount guarded/CSRF-protected controller/filter/envelope; register exact RBAC/menu permissions; run registered formal verification and real HTTP success/refusal paths using distinct original SysUsers. Verify requester and target cannot decide, reviewer lacking enterprise manage or functional permission is denied, applicant revocation/expiry/source change blocks approval, two competing decisions leave one result, exact retry never restores a revoked grant, original direct expansion rejects and immediate revoke remains effective, and audit failure leaves neither request decision nor grant committed. Then perform native Admin page acceptance and owner review. No mock page or unit transaction test substitutes for those checks.

No dependency among parent `865-114` / `865-113` / `865-138` is removed or closed by this read-only grant request slice. Candidate is ready for root review/integration only; formal acceptance remains `OWNER_CHECK_PENDING`. Writer will STOP after the required local candidate commit and exactly one `worker_done`; no push, branch/dev integration or additional task follows.

## 总控代码接收
Writer已明确STOP并按回执释放；root精确应用候选。正式verify:task IT-008-L run-AHuJJq PASS，局部strict/定向lint通过。真实环境与原生页面由B16 M继续验收，本记录不代表完整功能Done或负责人正式接收。
