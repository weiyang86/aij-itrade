# IT-B16-B Admin企业访问授权复核页面 — candidate / OWNER_CHECK_PENDING

Task `task_708291820d9b`, Dispatch `ctx_45eed7fbab5b`, Run `run_ea85fb033593`; Linear `865-250`.
Sole Writer, registered local Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-ADMIN-REVIEW-UI`, branch `weiyang86/ITRADE-B16-ADMIN-REVIEW-UI`.
Exact clean start SHA `99d5997ad5c3b5b9e982abb84627c84ef18df5ca`; no fallback, checkout, reset, clean, stash, push or dev integration.
Candidate commit SHA is reported in the final worker_done receipt (this record belongs to that commit).

## Actual difference and reuse boundary

Only `apps/web/app/admin/plugins/ai-itrade/_components/admin-access-review/**` and this record were added.
The feature reuses the already migrated Foundation `@aij/ui` PageHeading, original AntD components, `admin-table-panel` / heading / help conventions, and the original plugin-settings / enterprise-ledger identity-keyed store, injected request and scoped validation patterns at the start SHA.
The only new behavior is the AI-iTrade-specific application/independent-review workflow, its exact wire consumer and its fail-closed state handling; no second generic Admin shell, identity, session, RBAC, grant or audit owner is introduced.
Source/license notices remain unchanged; baseline/source evidence is not a publication or licensing grant.

- `types.ts`, `contract.ts`, `api.ts`: typed consumer, exact field allowlists, canonical IDs/ISO dates, consistent pending/approved/returned revision/decision/time shape, fixed read, page size 20 and strict page/scope checks. Unknown fields, wrapped envelopes, grant/session/key leakage, wrong scope and corrupt states reject.
- `state.ts`: independent directory/target/request pagination/loading/errors; explicit submission; preserved same-identity drafts; frozen retry bodies and idempotency keys; latest-read + explicit new action after 409; no automatic CAS revision replacement/resubmission; author/target/no-review/expiry/time denial; response identity/immutable-scope matching; access rejection clears server content; disposed identity cannot receive late GET/POST or initiate follow-up work.
- `admin-access-review.tsx` / CSS: original Admin panels and Table at desktop, readable list with all people/scope/time/actions at 390; safe full-length identifiers; independent detail with immutable submitted scope and saved reviewer decision; original Modal keyboard/focus behavior, with focus restored to a replacement row button after a saved-list refresh. Count/helper spacing and mobile heading adapt within this component only.
- Producer fixture/provenance, scoped strict tsconfig, Node tests and optional component-only browser QA harness. No production route or mock service is mounted.

Database/models/schema/migration, API/controller/guards/menu/manifest/permission registry, public shell/routes/globals/host, env/credentials, shared dependencies and runtime storage: **no edits**.
No backend grant/session/audit/log writes are added here. Requests go only to the exact six original-admin review endpoints; no direct grant API or download/export path exists.

## Actual producer contract evidence

Pinned A candidate `ca0251a6ffacc74ddf6386c6d37ad93830abb20a`; read-only source Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-ADMIN-ACCESS-REVIEW`.
Read actual `apps/api/src/plugins/ai-itrade/admin-access-review/dto.ts`, `projector.ts`, module `.artifacts/wire-samples.json`, and `docs/ai-itrade/execution/b16/A-candidate.md`.
There is no producer `controller.ts`; controller/envelope/guards/CSRF are explicitly root-owned per A's record. The initially supplied root `.artifacts/wire-samples.json` location did not exist; the actual module-local artifact was used.

SHA-256:

| Producer file | Hash |
| --- | --- |
| dto.ts | `04815a95c3aa67f512057d519327159cdcf1964c810d78765e68c70697ecde49` |
| projector.ts | `43b482ca4fd3bc1b42b8b629ef5c1253f9f674fe9e93ee2e7aca8b171168b894` |
| .artifacts/wire-samples.json | `95be8aacc8720e557b8f8585675ad756e170c5bc6e36c77f5d3a972c5ad53d81` |

The producer-generated JSON is copied byte-for-byte into `fixtures/producer-wire-samples.json`; a test verifies its hash, parses the actual detail/nonempty/empty pages and actual create/decision bodies. Tests derive additional pending/returned/error cases explicitly from that fixture. Enterprise/target directory and transport fixtures are synthetic, not claimed as producer directory HTTP evidence. There are no cross-worktree runtime imports or changes to A.

Exact base passed to original `useAdmin.request`: `/admin/plugins/ai-itrade/admin-access-review`; original request already owns `/api` and response unwrapping.
Factory uses `GET /enterprises?page=...&pageSize=20`, `GET /targets?enterpriseId=...&page=...&pageSize=20`, `POST /requests`, `GET /requests?enterpriseId=...&page=...&pageSize=20`, `GET /requests/:id?enterpriseId=...`, `POST /requests/:id/decision?enterpriseId=...`.
Create/decision bodies exactly match A DTOs. Reason is 1–1000 UTF-16 characters, unchanged and trimmed at its boundaries, with the same control-character rejection. Requested mode is never supplied by the client.
Original `RequestFailure` / AuthException rejects pass through the factory unchanged; no new auth exception or forged 401 for cancellation. State displays bounded status-specific text without dumping error bodies.

## Root hook contract (not exercised against production)

Exports: `AdminAccessReview`, `createAdminAccessReviewApi`, `AdminAccessReviewProps`, `AccessReviewApi`, `AdminRequest`, `AccessRequest`, `Authority`.

Mount the fragment at `/admin/plugins/ai-itrade/admin-access-review` inside the **original AdminShell/useAdmin**, never another shell.
Memoize `createAdminAccessReviewApi(request)` using original `useAdmin.request`. Supply trusted original `sysUserId`, `identityKey`, `canRequest`, `canReview`; optional `canView` supports original view-only accounts. Explicit `canView:false` closes all reads/mutations; if omitted it defaults to `canRequest || canReview`, so a view-only host must pass `canView:true` explicitly.
All capabilities must come from the current original effective permissions plus required original enterprise/grant-manage checks; no role or super-admin inference. Root decides exact registered permission codes and provides API authority on every event.
`identityKey` must include original SysUser/session binding and the full effective-right revision, stable over an unchanged session refresh, changed on identity/session/rights changes. Do not use a role name, a newly allocated key per refresh, or only the two button booleans. No token/cookie/CSRF values are interpreted or stored here.
Replacing the identity/capability boundary remounts/disposes the old store; changing a request function under the same trusted identity updates the injected API without deleting drafts. Drafts are memory-only and survive same-session host/server refresh, not browser reload/unmount or session changes.

The page describes enterprise access read only, never feature/operate/export/review rights or operator identity. It makes no current-access or never-granted inference from stale DTO/target lists; current and historical original grant status is rechecked server-side. Pending is not permission, historical approval is not current access, and the displayed actual expiry is the producer's original-session/24-hour minimum rather than a fabricated 24-hour window.

## Verification

Independent real local dependency directory installed with unchanged lockfile, Node `v24.21.0`, pnpm `10.0.0`:

```sh
pnpm install --offline --frozen-lockfile --ignore-scripts
node --test apps/web/app/admin/plugins/ai-itrade/_components/admin-access-review/admin-access-review.test.mjs
pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/admin-access-review/tsconfig.json
pnpm exec eslint apps/web/app/admin/plugins/ai-itrade/_components/admin-access-review --ignore-pattern '**/.artifacts/**' --max-warnings=0
git diff --check
```

Final result: **28/28 tests PASS**, strict scoped TypeScript PASS, scoped ESLint PASS, whitespace/scope checks PASS. No skipped tests or unresolved failure. Logs are ignored module `.artifacts/{test,tsc,lint}.log`.
Tests cover exact producer samples and DTO input shapes, every endpoint, original error/cancellation propagation, initial/reload/nonempty/empty/page/detail errors, independent/stale pages, approve/return bodies and immutable receipts, self/target/no-rights/view-only/expired/past/corrupt denial, 409 retained drafts/latest-read failure/explicit retry, exact idempotency retry and explicit new-key action, failed/stale target reads, 400/401/403/503, and identity/effective-right disposal with late POST/GET.
Initial sample test exposed Array.map passing its index/array into the parser's optional scope parameters; page parsing now invokes a one-argument callback. An initial broad lint after browser bundling scanned generated nested `.artifacts/app.js`; final lint explicitly excludes only generated artifacts, and all authored source is checked. AntD deprecated Modal props and List use were removed in favor of current installed Modal props and a semantic mobile list. No failure was counted as passing evidence.

Component-only native Orca browser QA used `node .../admin-access-review/browser-fixture.mjs` at temporary `http://127.0.0.1:3786`, with actual module/PageHeading/AntD/original theme/styles and clearly labeled synthetic state derived from the producer sample. The harness uses installed Next webpack to bundle this component only, not a full Next build. No env, API, database, external request or real grant is involved.
Observed at 1440×1000 and 390×844: safe 128-character IDs, no document horizontal overflow, full mobile request people/scope/time/detail action, meaningful detail layout, keyboard Enter selection/open/submit, Tab into modal, Escape close, focus return including after saved-list DOM replacement, same-identity host refresh preserving input, changed identity clearing old list/input/receipts, synthetic server receipt only after explicit submit, no browser console errors. Screenshots/actions are ignored module `.artifacts/` evidence. The temporary fixture process/tab are stopped/closed before STOP; **no product address is running or claimed available**.

## Remaining root validation and manual acceptance

This candidate has no registered `verify:task` profile/queue edit and did not run root-owned formal verification, real API/database/native Admin acceptance, full build or history scan. Root integrates A/B/C/D, mounts the original route, supplies original trusted hooks, registers menu/capabilities and executes formal task gates in the protected isolated runtime.
With distinct original SysUsers, choose an explicitly manage-authorized enterprise, choose a currently eligible original target, enter a reason and submit. Refresh and relogin to read the saved application; compare original applicant/target/enterprise/Workspace/read/time/reason. Independently authorized reviewer reads latest and explicitly approves or returns; verify original grant effect, no feature permission expansion, saved immutable result and refreshed/relogin behavior. Confirm author/target/no permission/expired/source-revoked cases reject at API as well as UI; verify 409 keeps reason, never updates CAS silently, and exact retry does not create/reapply a grant. Switch identity/rights during in-flight GET/POST and confirm old content/receipt cannot return. Repeat keyboard/focus/layout in the actual original shell at 1440/390.
Root retains audit atomicity and source-authority, grant history, target eligibility, source clocks, concurrency and rollback acceptance. Browser/unit fixtures do not prove those properties.

Candidate only; **parent 865-138 and full Admin three audits remain notDone**. This is self-check evidence, not independent review or owner acceptance. No push/remote Issue/PR/release action is authorized here. Writer explicitly **STOP** after the one local candidate commit and exactly one worker_done; root owns integration and OWNER_CHECK_PENDING acceptance.

## Root代码接收
候选2068bdc已明确STOP并释放；正式IT-008-M run-uQDOBG PASS。root在原AdminShell/useAdmin中接线，实际API/native/完整模块验收仍由M执行，未提前Done。
