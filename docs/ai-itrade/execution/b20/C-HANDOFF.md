# IT-B20-C 营销洞察方案生成与版本服务

Status: candidate patch, STOP after final Worker receipt; root integration and owner check pending.

- Writer/worktree: `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B20-C`, branch `weiyang86/ITRADE-B20-C`.
- Task `task_5b08e3bbb42d`, Dispatch `ctx_062694edd820`, terminal `term_97672a23-2cb1-4fa6-8b89-f72ca4374c99`.
- Starting HEAD `447e79a77c5a81137f956e7e89059e0aa9668ce4`; no inherited changes. Origin remains the business repo; Foundation source remote remains read-only.
- Scope: only `apps/api/src/plugins/ai-itrade/marketing-plan/**`, `apps/api/test/ai-itrade-marketing-plan.test.ts`, and B20 `C-*` records. No shared file, registry, schema/migration, environment, secret, DB, Foundation, dependency manifest or lockfile modification.

## Actual candidate

Nest DTO/controller/service; real parameterized persistence repository and SQL proposal; exact source-bound parser; separate bounded marketing-plan Prompt; original BusinessAccess/source/model structural ports; immutable generated/manual versions with CAS; explicit production serializers and frontend contract fixtures. All source authorization stays in the root's original owners with captured real ClientClaims. Original task versions and guards/CSRF/audit remain authoritative. The model wire uses quote+occurrence; the server computes exact overlapping UTF-16 ranges and persisted/manual evidence is slice-revalidated.

Reused code evidence: baseline original `marketing-generation/{marketing-generation.service.ts,model.port.ts,marketing-generation.controller.ts}` (two transactions/original model idempotency and read), `trade-analysis/analysis-output.ts` (duplicate-key rejection and overlapping quote location), `marketing-tasks/{business-access.port.ts,marketing-tasks.dto.ts}` and existing plugin guards/exception filter/browser origin helper. These unchanged business-repo implementations were read and reused/adapted; no Foundation repository edits or generic admin code were added.

The SQL suggestion and exact root provider, source/runtime, event, permission and D route instructions are in [C-BRIDGE.md](C-BRIDGE.md). No runtime adapter is simulated in production. Deterministic runtime and in-memory repository appear only in explicitly labeled unit tests/serialized fixtures.

## Verification

Independent local `pnpm install --offline --frozen-lockfile --ignore-scripts` succeeded with 805 packages; no root/shared node_modules or symlink was used. Original schema-only `pnpm --filter @aij/api prisma:generate` succeeded, using its compile-only scrubbed environment/port 1 and skipping environment files; no DB connection or migration was performed. The initial missing-generated-Prisma strict failure and a test readonly-claims assignment were corrected before final checks.

Final targeted commands (run from this child): strict PASS (exit 0), 20/20 tests PASS (no skip/cancel), lint PASS (exit 0), and baseline-index patch/whitespace validation PASS. The final targeted test run took 4.99 seconds on 2026-12-01 23:36 CST.

```sh
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/marketing-plan/tsconfig.json --noEmit
TS_NODE_PROJECT=apps/api/tsconfig.test.json node --test -r ts-node/register apps/api/test/ai-itrade-marketing-plan.test.ts
pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-plan apps/api/test/ai-itrade-marketing-plan.test.ts --max-warnings=0
git diff --check
# Exact untracked additions are also checked against the unchanged baseline index:
git apply --cached --check --whitespace=error-all docs/ai-itrade/execution/b20/C-candidate.patch
```

Target tests cover prepare/audit-before-network, post-network all-source/task/session denial, exact source revisions and quote structure, refusal/invalid model without success versions, unknown original Run read, ambiguous transport with the same original key, duplicate/CAS conflicts, immutable edits, audit rollback on prepare/settle/edit/export, exact 10000-unit three-source bound, JSONB key-order stability, emoji and overlapping quote occurrence, strict DTOs, current grant capabilities, historical task behavior, production serializer fixtures and parameterized scoped repository CAS. These are unit simulations, not real provider/DB/HTTP acceptance.

`verify:task`: NOT_RUN: this baseline has no formal IT-B20-C verification registry entry and that dispatch ID is not a supported formal numeric task ID. Per dispatch, deliver an exact patch; do not fabricate a passed registry result or verified local card commit. No local commit/push or queue/registry update was made.

NOT_RUN / root remaining: actual Prisma/migration/DB constraints, original source/publication adapter, original model adapter/budget/1500-token configuration and one bounded real generation, full module/route/event/permission registration, real HTTP 401/403/404/409/CID/CSRF success/refusal checks, native page/D panel/export at 1440/390, and owner acceptance. No service or page was started in C, so there is no newly running candidate URL. No paid request, env/secret read or DB write occurred.

## Root validation and handoff

Apply `C-candidate.patch` only after this Writer's explicit STOP/worker_done. Patch includes the candidate source/test and C Markdown records; it excludes its own patch file and all installed/generated dependencies. Its checksum is supplied in the final Worker mail. Root reviews/applies the SQL proposal into root-owned schema/migration, composes the original owners, registers fixed events/permissions and then runs its formal task and isolated real acceptance. The frontend D implementation can use the exported production serializer fixtures immediately after precision integration, with no dependency on A/index.

Human checks after root assembly: save a real task; select 1..3 authorized exact saved sources; submit one bounded real plan and verify original Run/Trace/Prompt and literal quotes; edit with expectedRevision and confirm old version/export stays unchanged; retry stale revision/key and verify 409; revoke/change any source and verify history/detail/export yield no derived data; verify a task assignee cannot read another member's private knowledge; force audit rejection in the isolated acceptance harness and verify no result/version/export escapes. Root controls any necessary second paid retry, bounded by the B20 budget.

This delivery is a stopped candidate, not CODE_VERIFIED integration, OWNER_CHECK_PENDING batch exit or owner acceptance. No follow-up task is started by this Writer.
