# B21-A candidate / root adapter notes

Source e459d468457a0556fc4336b1405230d57bf96b1b; registered Orca task task_2b577bb214ab, dispatch ctx_3d5fad53234d; Issue865-274. Writer scope is only the two indexed-knowledge-questions directories and this file.

## Frozen root port

`apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/owner.port.ts` is the narrow port. Root supplies `ITRADE_INDEXED_KNOWLEDGE_QUESTIONS_OWNER`; no fallback provider is registered. `types.ts` reuses original KnowledgeRuntimeQuestion and knowledge-index IndexSummary/ChunkSource/Page. Frozen methods: listIndexes, submit, listQuestions, readQuestion, citation. Context carries the original live request, frozen real claims, enterpriseId, own visibility and CID. Inputs: submit `{indexId,query,requestKey}`, citation `(questionId,chunkId)`, page `{page,pageSize}`.

Producer wire data is `{mode:'chunk-lexical/v1',index:IndexSummary,inputChunks:ChunkSource[],query,question:KnowledgeRuntimeQuestion}`. `inputChunks` contains actual immutable persisted chunks supplied to the original runtime, maximum4 and total6000 UTF16; original question citations are validated against them. Citation response is `{mode,questionId,index,chunk}`. All ISO dates and nulls retain the original contracts. Index selectors for new submit must be active/ready; history/citation permits inactive ready indexes after rebuild when the exact source/publication remains authorized.

## Required root patches (outside Worker scope)

1. Implement the port in a root-owned bridge over original AiKnowledgeService, KnowledgeIndexService/repository and EnterpriseKnowledgeRuntimeService. Persist only immutable binding metadata keyed by the original retained question, with cleanup tied to original7-day retention; no new answer table. Add trusted original-owner evidence hooks instead of calling original lexical retrieval. Validate input chunks against actual persisted chunk metadata and current exact original source digest; enforce topK4/6000 UTF16.
2. Submit through original authorization -> prepare/bind -> network outside transaction -> reauthorization/settle, retaining Run/Trace/unknown/cost/idempotency. All original generic read/citation/prepare/settle entry points must recheck binding, source/publication and original execution privilege. Rebuild alone retains immutable citations; withdrawal/replacement/inactivation/deletion/revocation denies them. Query-only access never inherits manage or file-download rights.
3. Register controller/service and the port provider in root module, extend original fixed permission/event vocabulary if needed, and wire the host with original clientApi and SINGLE SideEffectFence. No shell or independent auth owner.
4. Root alone registers formal verify:task, applies schema/migration, runs real private PDF/shared calls and runtime/HTTP/browser checks. Worker uses no credentials, DB, model, root runtime or shared node_modules.

## Host patch instructions

Import `IndexedKnowledgeQuestionsPanel` and `createIndexedKnowledgeQuestionsApi` from the new web directory. Construct the adapter only in the EXISTING client host with its original `clientApi`, SINGLE `SideEffectFence`, and existing denial handler. Memoize per existing identity lifecycle. Props are `{api,enterprise,sessionKey,memberId,permissions:{view,operate,query,modelExecute}}`. `api` may explicitly be null during root wiring; the panel disables all operations. `query` gates directory/history/read/citation; `operate && modelExecute` additionally gates submit. `manage` is absent and must not be required to query. Root derives these flags from actual existing contracts; server original owner remains authoritative. Changing enterprise/session/member/permissions remounts the controlled state; pagehide/hidden clears private transient data. Mount as a subsection of the original knowledge host; no shell, auth, storage, polling or global state was introduced.

Exact routes (same original success-envelope interceptor):

- GET `/client/plugins/ai-itrade/indexed-knowledge-questions/indexes?enterpriseId&page&pageSize`.
- POST `/client/plugins/ai-itrade/indexed-knowledge-questions/questions` body `{enterpriseId,indexId,query,requestKey}`.
- GET same `/questions?enterpriseId&page&pageSize`; GET `/questions/:id?enterpriseId`.
- GET `/questions/:id/citations/:chunkId?enterpriseId`.

New submit selects an active ready index. Summary/detail/citation accept inactive ready index after rebuild; root still rechecks exact current source/publication and original rights. Producer accepts one original source citation with at most three ordered locations, each exact substring of an actual input chunk. Its excerpt must equal those location texts joined with one space (the original excerpt convention). This prevents a correct location from lending credibility to unrelated display text. All chunk IDs are recomputed through original B20 `chunkId`; source digest/index version/metadata and UTF16 length are bound. File metadata remains the original optional qualification, never download permission. Runtime serialization strips usage/provider/internal payload fields and keeps original Run/Trace/status/prompt/error only.

## Actual diff / impact

Only new files in `apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/**`, `apps/web/app/ai-itrade/_components/indexed-knowledge-questions/**` and this notes file. API adds optional REQUIRED-at-runtime port, thin request/session facade, strict request DTO parsing, defensive producer projection, original guards/origin/no-store/audit decorators, synthetic test-only producer, and targeted tests/tooling. UI adds controlled panel, narrow SDK/fence adapter and transient controller/model. It directly reuses existing shared-knowledge CSS, original knowledge format/status/question parsing, B20 index/chunk parsing, and existing fence. No database/schema, original owner/runtime, route host/module, permissions registry, queue, lockfile or dependencies changed; no DB/model/credential/network runtime accesses. Routes and page are NOT running in this worktree. Root registration introduces the HTTP/page surface and original audit event assembly; this candidate alone is unregistered and fails closed without the owner.

## Validation actually executed

From this registered worktree, using root compiler/ESLint tooling read-only (no shared application runtime or node_modules link):

1. `TYPE_TOOL_ROOT='/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade' node apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/check-types.mjs` — PASS, strict API and UI configs each zero diagnostics. Tool resolves installed package/type declarations read-only; it does not execute application dependencies, import environment configuration, or emit files.
2. `TYPE_TOOL_ROOT='/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade' node --test apps/web/app/ai-itrade/_components/indexed-knowledge-questions/pure.test.mjs` — PASS8/8. Only TypeScript transpiler tool and current-checkout pure source execute; synthetic input data is explicitly unit-only. Covers exact UTF16/page subset, old index retention, unknown retry key,409 reload/reselect,input preservation,401/403/404/409/410 purge, late identity response, separate query/model/operate rights, and original fence.
3. `NODE_PATH='/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/node_modules' '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/node_modules/.bin/eslint' --config '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/eslint.config.mjs' apps/api/src/plugins/ai-itrade/indexed-knowledge-questions apps/web/app/ai-itrade/_components/indexed-knowledge-questions --max-warnings=0` — PASS. Tool prints a React-detection notice because this Worker deliberately has no installed React; ESLint reports zero errors/warnings. NODE_PATH is used only by this lint tool to resolve Next's Babel parser, never to run application/test runtime.
4. `git diff --check` — PASS after intent-to-add of ONLY the candidate paths so all new source participates in diff review.

## Not run / exact limitations / root commands

`node --test apps/web/app/ai-itrade/_components/indexed-knowledge-questions/indexed-knowledge-questions.test.mjs` was attempted and STOPPED before any test ran: `MODULE_NOT_FOUND: Cannot find module 'ts-node'`, originating in this candidate's `test-runtime.mjs`. There is no local node_modules/isolated install. No shared application runtime was used to bypass that restriction. Therefore full actual producer→React/SDK/envelope tests, Nest Controller/Service tests, browser visual/keyboard and real HTTP/DB/model are NOT claimed passed.

After root receives and integrates into its independently installed checkout, execute:

- `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/indexed-knowledge-questions.test.ts` (9 API cases; root may use existing ts-node package aliases loader if required by original guard dependencies).
- `node --test apps/web/app/ai-itrade/_components/indexed-knowledge-questions/indexed-knowledge-questions.test.mjs` (11 full actual DTO/service/projection JSON→UI cases, including original SDK success envelopes/pagination, original Run/Trace, read-only/states/fence and denial purge).
- `node --test apps/web/app/ai-itrade/_components/indexed-knowledge-questions/browser.test.mjs` (actual component + actual producer, synthetic transport ONLY, Orca1440/390, Ctrl+Enter, Tab/Shift+Tab, Escape/focus restoration, loading/empty/failed/read-only/409/late identity). It reuses B20 test loader and writes component-only screenshots/results beneath this UI directory's `.artifacts`; these are not native authorization or DB evidence.
- Root formal `verify:task` registration, suitable full typecheck, original source/permission/retention/rebuild tests, guarded private PDF and shared real calls remain mandatory. No formal registry was present for this new fragment; Worker did NOT run or claim verify:task and made no verified commit.

Manual native acceptance: enter original knowledge host using a query-authorized member, select a ready private PDF index, submit a supported question, verify original Run/Trace and exact page/UTF16 source; repeat once for approved shared source under controlled root model budget. Rebuild same valid source and reopen old question/citation; then withdraw/replace/delete/revoke and confirm original detail, generic detail and citation fail. Query-only member may list/search/read as actually authorized and cannot submit without original execution privilege. At1440/390 verify no overflow and keyboard submit/modal focus; unknown/409 preserves question while denial clears private evidence. No new answer storage exists.

## Writer handoff

Candidate is uncommitted; only these new paths have intent-to-add for an exact reviewable `git diff --binary -- B21-A-ADAPTER-NOTES.md apps/api/src/plugins/ai-itrade/indexed-knowledge-questions apps/web/app/ai-itrade/_components/indexed-knowledge-questions`. Root may apply that exact scoped diff after explicit STOP; do not merge a verified card commit because none exists. Source remains e459d468457a0556fc4336b1405230d57bf96b1b. Runtime/host/DB/permission integration and formal verification are root dependencies, not claimed candidate completion evidence. Explicit STOP: Worker has stopped writing and yields single-writer ownership for root reception; outcome is candidate delivered, OWNER_CHECK_PENDING unchanged.
