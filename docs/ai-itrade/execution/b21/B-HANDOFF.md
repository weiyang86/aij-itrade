# B21-B candidate handoff — STOP

Issue865-275 UUID `cb8087e4-9beb-4c01-bedd-3f914395f929`, parent865-142. Task `task_00bd109caba1`, Dispatch `ctx_c17195127c5c`, terminal `term_a4acf956-6ff1-40cc-94ea-2dab4e2873d1`. Registered worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B21-B`, branch `weiyang86/ITRADE-B21-B`, starting/ending HEAD `e459d468457a0556fc4336b1405230d57bf96b1b`. B20 dependency `task_2761a0b34a88` CODE_VERIFIED; owner acceptance and full parent dependencies remain pending/unchanged.

Candidate only; no formal registry entry exists for this worker, so no fake `verify:task`, candidate-verified commit or CODE_VERIFIED declaration. No commit/push/PR/merge/deployment. Writer explicitly STOP after the exact patch and this record are complete; root may precision-integrate only after confirmed worker_done.

## Actual difference

New API `apps/api/src/plugins/ai-itrade/marketing-plan-generation/**`: six thin routes/service operations, strict DTO subclasses reusing original generation/task DTOs, root-owned original-owner port, explicit immutable binding producer serializer, actual queued contract sample, seven target tests, scoped strict config, and review-only minimal binding SQL. No persistence/model/runtime is implemented by the adapter; it returns canonical ORIGINAL MarketingGeneration/versions/export plus source binding metadata.

New UI `apps/web/app/ai-itrade/_components/marketing-plan-generation/**`: controlled saved-plan selection/provenance panel; original ClientApi/SideEffectFence adapter; strict binding decoder; composition of ORIGINAL `createMarketingGenerationController` and `MarketingGenerationView`; fifteen producer-driven target tests; responsive binding CSS; scoped strict config and static queued layout-check renderer. Original manual CAS editing, immutable history, selected export and input retention remain in their original implementation owner. The default download directly reuses original `deliverMarketingResultExport`; no copied Blob or browser persistence implementation.

Reused business source SHA is the starting HEAD above. Relevant originals are `marketing-generation/{marketing-generation.dto.ts,marketing-generation.controller.ts,marketing-generation.service.ts,model.port.ts}`, `marketing-plan/{types.ts,marketing-plan.service.ts,repository.ts,source-binding.ts,serializer.ts,contract-sample.ts}`, and Web `marketing-workbench/{marketing-generation-api.ts,marketing-generation-state.ts,marketing-generation-panel.tsx,marketing-workbench.module.css}` / `marketing-plan/{types.ts,model.ts}`. No Foundation source or resource was written.

Root adapter instructions are [B-ADAPTER.md](B-ADAPTER.md). They give precise baseline hooks for same-tx plan access, idempotency/digest, original generic list count filtering, read/edit/export/settlement reauthorization, identity snapshots, exact fixed-agent <=2000 UTF-16 saved-plan goal JSON, controlled props and root acceptance. Port and actual producer sample were sent in the first fifteen minutes. All original owner/host/routes registration/schema/permissions/registry changes remain ROOT ONLY.

## Checks actually run

Independent worker-local `pnpm install --offline --frozen-lockfile --ignore-scripts` installed 805 packages with downloaded0, hoisted/copy linker; no other worktree's node_modules was shared or symlinked. Manifest and lock have no changes. Original `pnpm --filter @aij/api prisma:generate` generated compile-only local types using the existing scrubbed port1/no-env script, with no DB connection; original contracts/SDK package builds prepared only this worker's ignored dist for real SDK envelope tests.

- `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts` — PASS 7/7.
- `node --test apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs` — PASS 15/15.
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/marketing-plan-generation/tsconfig.json --noEmit` — PASS.
- `pnpm exec tsc -p apps/web/app/ai-itrade/_components/marketing-plan-generation/tsconfig.json --noEmit` — PASS.
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-plan-generation apps/web/app/ai-itrade/_components/marketing-plan-generation --max-warnings=0` — PASS, zero warnings.
- Exact candidate patch whitespace/reverse applicability checks and changed-path audit — recorded in final worker mail with SHA256.

Tests cover direct-call strict selectors/CUID-vs-new-plan-UUID distinction/forged fields, exact identity/CAS/port forwarding, fixed original route/audit metadata and origin rejection, owner denial/audit/unknown propagation, no export header before owner commit, producer projection, queued/list canonical decoding, binding drift, dirty/busy/model guards, original key recovery, manual immutable review, 409/transient input retention, history load confirmation, denial clearing, original selected export receipt, stale session/abort/disposal, SDK envelope/credentials/no-store, and original UI composition. Fake port/synthetic saved-version fixtures are explicitly unit evidence, not real source authorization/DB/model evidence. Public producer sample is queued only and contains no fabricated generated text.

Initial local failures were resolved: missing generated Prisma types, a serializer callback annotation and generic union return, React ref lint, and an SDK test that initially used the wrong factory signature/missed required envelope message. Final listed checks pass; no failure is hidden as a successful runtime acceptance.

## 1440 / 390 static layout evidence

`node apps/web/app/ai-itrade/_components/marketing-plan-generation/layout-check.mjs /tmp/itrade-b21-b-contract-layout.html` rendered actual production queued serializer data and original view/styles. Orca browser inspected this local file at 1440x1000 and 390x844; the page explicitly labels itself static synthetic queued evidence. Desktop measured `innerWidth1440 / scrollWidth1425`, binding columns `627.883px 627.883px`, original history columns `419.922px 839.844px`; mobile measured `innerWidth390 / scrollWidth390`, binding/history each `329.766px`. Both screenshots visually inspected; no horizontal overflow, identifiers wrap and original controls remain readable. Browser tab was closed after inspection; no server/process was started.

Screenshots (temporary artifacts, expire after 2026-12-03 04:14 CST):

- Desktop `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/85a187e4-3279-4f12-8aec-4a26b0512bcc-screenshot.png`.
- Mobile `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/c53cedc8-ed8e-415b-865b-8bbb234f4b7a-screenshot.png`.

## Runtime impact and outstanding root work

No DB/provider/network inference/credential/environment writes, no source/plan/result/version/runtime/cost owner duplication, no schema application, no shared files, dependency update, registry edit, root dev change or external communication beyond authorized coordinator mail. The SQL file is only a proposal. Existing identities, original auth/audit/log owners and event vocabulary are reused. No publish/approval/image path was added.

The real API and product page are NOT running/registered from this candidate. No authenticated HTTP, DB permission test, root workbench integration, paid native generation or full shared-owner typecheck/build was run by this worker. Root must implement/register the accepted port and generic original protections, review/apply its own SQL, wire original step2->3 saved selection (sourceDirty is actual input change, not step navigation), then run bounded real success/denial/model/history/export/old-unlinked compatibility acceptance. A wrapper-only guard is expressly insufficient: generic original list/detail/refresh/save/export and settlement must deny revoked bindings, including count leakage.

Human/root acceptance: save task and authorized plan, choose exact saved version, open copy stage without rewriting task source revision, submit one bounded Chinese original generation, verify task/plan/source/request/Run links, edit and save new original result revision, load/export each immutable result revision, provoke409 with changed selectors/CAS, revoke a source and prove both new and old generic routes deny derived data, verify task assignment never grants private knowledge, then check 1440/390 in the actual root host and original session-change download fence.

Exact patch: `docs/ai-itrade/execution/b21/B-candidate.patch`, excludes itself and all ignored dependencies/dist/screenshots. The final worker mail supplies checksum and explicit STOP; root integration/model/DB/owner acceptance remains outstanding.
