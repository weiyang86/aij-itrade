# AF-237 candidate execution record

Status: candidate handed to root for formal verification; this record does not claim CODE_VERIFIED or owner acceptance.

## Checkout and bootstrap

- Task: `task_6cc6303b9dc5`; Dispatch: `ctx_e63ee4ff5043`; terminal: `term_4c9f4a3a-aee7-4bdf-8885-6cee05108296`.
- Worktree: `ab33c63f-00b7-40ab-a5de-fa58b189046d::/Users/lei/orca/workspaces/aij-foundation/AIJ-W26-AF237`.
- Branch: `weiyang86/AIJ-W26-AF237`; initial HEAD and `origin/dev`: `8ba3d30271db8862798665fd81480cc6f573e696`; initial status clean; origin: `git@github.com:weiyang86/aij-foundation.git`.
- Immutable source: `6f5067fe76f650361bb977ebb9a6a3f9efd23c89`; manifest SHA-256 `c4001dc973c5ed959eee687c3638012fe942cc96d12691fc0be82d9fca498269`. All 1210 entries were checked against source tree mode/OID, blob bytes and SHA-256 before writing. Source-only bootstrap commit: `186acc78e64c9a97bfd2da7a4897f38144c799e3`.
- Candidate SHA is the final HEAD of this exact-title candidate commit and is included in the `worker_done` handoff.

## Changes

- Added `scripts/verification/client-document-generation-application-scenarios.mjs` with six ordered groups: success/save, same/no-op, late stale reads, original unknown locks, privacy clearing, and lost-save/CAS recovery.
- Added `scripts/verification/client-document-generation-application-scenarios.test.mjs` with orchestration and adversarial observation tests. The mock driver exercises only the contract and is not business acceptance.
- Added no database, schema, API, UI, permission, provider, audit-log, or runtime changes. No local service or browser was started.
- Counter semantics follow root direction: `documentPatches` counts UI-relay requests including 409/lost replies. Source races require exactly one document revision/version change recorded by the root original-owner fixture ledger, with zero UI PATCH attempts; other late mutations require zero document revision/version changes. The CAS competitor is an original-owner fixture update scheduled only by `prepare(cas-conflict)` after the real draft callback and before the save baseline. Root verifies the separate immutable fixture ledger and owner path.
- History and export digests pin pre-existing bytes/metadata and remain unchanged; versions are tracked as a separate counter. The same case uses exactly one plain-text section matching the raw output. Success replaces the final chapter without appending a newline.

## Validation and remaining evidence

- `pnpm install --frozen-lockfile`: exit 0 (800 packages installed; optional native build scripts remained disabled by package-manager policy).
- `node --test scripts/verification/client-document-generation-application-scenarios.test.mjs`: 88 tests, 88 passed, 0 failed, 0 skipped, 0 todo.
- `pnpm exec eslint scripts/verification/client-document-generation-application-scenarios.mjs scripts/verification/client-document-generation-application-scenarios.test.mjs --max-warnings=0`: exit 0.
- `git diff --check`: exit 0.
- Not run: root `verify:task`, actual original API/authorization/PostgreSQL/SDK/production UI/native driver, whole40, desktop/mobile, W25 regression, schema/build/database checks, or real success/refusal acceptance. This worker's mocks only test scenario wiring and assertions.
- Estimated worker effort: approximately 0.7 hours, including source bootstrap verification, implementation, tests, lint, and handoff.
- Root acceptance advice: run this module using the original-owner fixture/API and production driver; verify each explicit fixture mutation against the original service ledger, run all six groups with operation abort/timeouts, then complete the registered formal gates and inspect the exact candidate diff before integration. Owner acceptance remains pending.
