# B21 producer contracts and root HTTP tools

Task `task_bc772ed6e016`, Dispatch `ctx_b9910eae1603`; source business SHA `e459d468457a0556fc4336b1405230d57bf96b1b`, B20 dependency `task_2761a0b34a88` CODE_VERIFIED. This directory is tooling, not evidence that B21 features are complete. No identity, permission, source authorization, generation, audit or CSV business owner is replaced.

## Source-only checks

From this worktree, use the primary root's **existing** dependencies and integrated A/B source (no installation, linking, emitted files, credentials, DB or HTTP):

```sh
node scripts/ai-itrade/b21-contract-tools/verify.mjs --source-root /absolute/integrated/business/root
```

Before root integrates C, append `--audit-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B21-C` to read its stable producer/UI files without copying them or changing that worktree. After C is integrated the extra option is unnecessary. D verified the actual stable C source and its eight producer/UI tests with this option.

`contract.mjs` runs real A DTO/service/projection samples into the UI validators, B's real binding serializer into its UI validator, the original SDK/envelopes and identity fence, the original business audit serializer/UI plus original CSV escaping, and actual C export producer→UI/download/same-range checks when present. `verify.mjs` additionally reuses A/B/C's actual producer-driven tests, including immutable result versions, selected-version export, one-use downloads, request-key recovery, rejection clearing and late-response isolation. It runs D's transport/temporary-state safety tests. Source checks print `PRODUCTION_SOURCE_IN_PROCESS`, never a live-model or live-HTTP success.

## Root-only existing sessions

Imports are inert. Root can call `runReadOnlyHttp({ h: existingB9CompatibleHttp, reference, sourceRoot })` from `http.mjs`; it never calls `h.login`, `h.sql` or a generation/refresh endpoint. Existing B9 rejection assertions differ from the dedicated generic citation exception filter (`CITATION_UNAVAILABLE` etc.); use the supplied session transport for those probes, or a root adapter preserving that original filter contract.

Alternatively root can provide two absolute, current-user-owned regular files with mode `0600`. Symlinks and group/world access are rejected. The sessions JSON contains only existing sessions, with shape `{ apiUrl, webOrigin, clients: { [actorKey]: { cookie } }, admins: { [actorKey]: { authorization } } }`. No password, seed, model credential, `.env` discovery or automatic login exists. URLs must be local. Session values stay in memory; reports contain request method/path/status/CID, never headers, bodies or queries.

```sh
node scripts/ai-itrade/b21-contract-tools/http.mjs --execute --source-root /absolute/integrated/business/root --sessions /absolute/private/existing-sessions.json --reference /absolute/private/B21-reference.json
```

Without the exact execution arguments, the CLI reads no private files and makes no requests. Root creates references from actual accepted records; D does not create live fixtures. Reference shape:

- `enterpriseId`, `workspaceId`, optional `crossEnterpriseId`.
- `questions`: nonempty array of `{ actor, questionId, indexId, source?, query?, workspaceId?, requirePdf?, requireAnswered?, crossActor?, genericReadExpected? }`. `source` is the exact original source selector. Answered is required by default. `genericReadExpected` explicitly pins the original generic-read result; application-bound questions may be unavailable there. The harness compares each supplied input chunk to actual index/chunk reads, validates every citation, and reads normal, second and empty-range history/index pages.
- `generations`: nonempty array of `{ actor, recordId, generationId, revision, planBinding, enterpriseId?, legacy? }`. `revision` must be an actual saved original result version; queued results cannot pass as completed copy. For linked records, `planBinding` is the complete exact persisted binding, not a client reconstruction. `legacy: true` checks the unchanged unlinked original list/detail/selected-version export path.

Use private PDF and live shared question references and at least one linked plus one legacy generation to cover the approved matrix. Every export checks attachment headers and the exact saved version. GET endpoints still use the original application owners and may append ordinary audit events; `toolDatabaseWrites: 0` means the tool issues no direct DB writes.

## Root-only denial transitions

`checkQuestionDenied({ h, row, enterpriseId, workspaceId, expected, historyExpected })` consumes an actual question reference plus `documentId`/`source.documentId` and persisted `chunkIds`. It checks indexed, enterprise and original generic question/citation paths and scans all bounded history pages. For source withdrawal use the original owner's actual transition in root; do not reactivate historical publications. For query-right removal, pass the exact expected denial and rejected history status.

`checkGenerationDenied({ h, row, enterpriseId, expected, listExpected, allowDeniedEdit })` checks linked and original generic list/detail/export paths. Full history is scanned. `allowDeniedEdit: true` is an explicit root opt-in for the two original PATCH refusal probes and requires `expectedResultRevision`; default runs no PATCH. Root must establish denial first. The session transport admits only those fixed result-edit paths with 401/403/404 expectations; no POST or generation/refresh call can be enabled.

`withTemporaryDenial(h, { kind, id, authorization: 'ROOT_ONLY_ORIGINAL_GUARDED_SQL' }, operation, cleanup)` accepts **only root's original guarded `h.sql`** and an exact existing row ID. Supported temporary denials are `source` (active original document), `queryPermission` (current original workspace permission row) and `membership` (current active membership). Whole-row compare-and-swap protects both mutation and `try/finally` restoration. Only the immediate active pretest is restored; deleted/historical state and concurrent edits are refused. A failed restore leaves `RESTORE_REQUIRED`; an uncertain mutation leaves `CHANGE_OUTCOME_UNKNOWN_STOP_AND_INSPECT` in the caller's cleanup array. Root must stop and inspect either state. This is not a grant creator, authorization algorithm or generic SQL executor.

`checkOriginalReplayEvidence` only consumes already-existing root first/replay responses, changed-body 409 and durable original execution counts (`beforeCount`, `afterCount`). It verifies one new original execution and the same immutable input/binding. It does not authorize or request an additional paid replay. No paid-call switch is included: all necessary calls, budget occupancy/cap/cumulative/reserve checks and durable paid-call protection remain root-owned. Repeated GETs alone are not labeled idempotency evidence.

## Audit C integration gate

`runAuditExportHttp({ request, kind, selectors, sources })` uses the actual C UI route constant, directory validator, export validator, serializer and CSV columns. Root supplies its existing original SysUser request callback `(path, expected) => { data, response }` (for example a closure over `h.admin(actor, uniqueName, path, expected)` from `createSessionTransport`). Run it once per actual permitted kind and use root's original rejection/fault helpers separately. It does not create permissions or infer export authority.

`runSameRangeAuditHttp` is the lower-level bridge. It accepts root callbacks `readPage`, `exportCsv`, exact frozen `selectors`, actual C `columns`, and `projectRow` implementing **the actual C projection with original CSV neutralization**. It paginates the original audit range in pages of 50, rejects >500 instead of accepting truncation, checks the actual C original JSON response carrying CSV metadata/private headers, and compares every exported row in order with the same-range list projection. A changed total fails and requires a stable range. `readCsv` is an assertion parser only. The actual C metadata response precedes the guarded UI download; an HTTP CSV stream is not C's contract.

C's stable registered source was supplied by root after the initial absence. Offline C serializer/UI and bridge checks now pass; C live HTTP remains root-only and NOT_RUN by D. When neither integrated C nor an explicit `--audit-root` exists, `auditExportC` still reports `NOT_RUN_ACTUAL_C_SOURCE_REQUIRED`. No guessed route, permission name, export columns or alternate business CSV implementation is installed.

## Execution and handoff boundaries

Only this directory and D's candidate note are modified. No shared owners, host, schema, registry, lockfiles, dependencies, sessions, test DB or provider are changed by Worker. Root must integrate the patch, run the registered task verification/appropriate gates, execute authorized real HTTP/source transitions and necessary paid calls once, record actual results and commit under the formal card title. Worker source checks and local candidate delivery are not owner acceptance.
