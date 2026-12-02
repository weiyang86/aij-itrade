# IT-B22-C 企业资料与来源问答产品化展示

Status: PATCH_READY / CHECKS_UNAVAILABLE / STOP. Writer has stopped; root owns integration and native verification. This is a presentation candidate, not CODE_VERIFIED or owner acceptance.

- Task: `task_75b50f6366a6`; Dispatch: `ctx_cc5a0d6cbc7b`; Run: `run_ea85fb033593`.
- Registered local worktree: `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B22-C`, branch `weiyang86/ITRADE-B22-C`.
- Starting and final HEAD: `b864da488df9103c6d5baf00625db55fe1eeaded`; clean at start. B21 source integration: `task_c489d2da80ec`.
- No local commit: applicable type/lint/runtime checks could not start without an isolated install. No push or queue/registry update.
- Exact application/test patch: sibling `B22-C.patch` (10 files including the new local question CSS; this handoff and patch are delivery artifacts and are not recursively included).
- Patch SHA-256: `d4c9ddcda827cc917920a8dc419618d4ace3fc49cf6d7f1d2e59f202fbe70998`; `git apply --reverse --check` passes against the candidate worktree.

## Actual diff

1. `enterprise-knowledge/panel.tsx` and local CSS: keep original PageHeading, library management, CAS editor, query controls, citation owner component and Modal; group question entry/history next to current answer, show an actionable initial answer state, classify failed/refused question Alerts as error/warning, show exact source location text once, collapse technical records/checksum, compact existing server pagination. Existing synthetic-enterprise notice and seven-day copy remain.
2. `knowledge-index/panel.tsx` and local CSS: put lexical search/results ahead of source/index management; explicitly explain that build-source selection does not scope lexical search. Keep source revisions, index versions, actual excerpts, UTF-16 ranges/paragraphs/PDF pages visible; place source/index/chunk IDs and SHA/parse/build request details behind native `details` titled 来源与运行记录. Place source-record disclosure outside the radio label so opening records does not select a build source. Remove inner list scroll areas; all four existing server pagers remain. A failed saved index uses an error Alert.
3. `indexed-knowledge-questions/panel.tsx` plus new `styles.module.css`: replace the borrowed shared-question stylesheet with a scoped stylesheet using the existing knowledge palette/spacing. Group selection/composer/history in one column and current answer/actual citations/retrieved excerpts in the other; stack at 900px. Keep source/index versions and exact UTF-16/PDF location visible; disclose UUID/SHA/Run/Trace/prompt and failure metadata separately. Distinguish answer citations from retrieved chunks and bounded model excerpts; keep old-index and source-recheck controls, keyboard submit, original Modal close/Escape/focus hooks and seven-day retention.
4. Three existing browser tests gain native keyboard disclosure coverage; the index test also verifies disclosure does not select a source or issue a request. The question browser fixture adds only a 410 rejection mode; the question test checks expired-source removal of answer/records/modal. Successful indexed/index fixture data still comes from the existing actual producer. The older enterprise browser fixture remains explicitly synthetic, as before.

## Contracts and scope

No API, DTO, types, controller/state/model, server, owner, source authorization, history semantics, SideEffectFence, permissions, registry, route/hash/host, schema, dependencies, lockfile or environment change. All three complete `Connected`/`Panel` lifecycle tails compare byte-for-byte equal to HEAD. No credentials, database, files/download grant, real model call, process or Foundation resource was used. Modal props and close/focus behavior remain original. Original licenses/provenance apply.

There are no new props or adapter contracts. Root keeps the B21 library/index/questions hash entrances and one mounted panel per entrance. Existing opaque session/enterprise/permission keys must continue to change as currently wired. Index/Q props have no synthetic flag; the existing host warning remains its owner. Enterprise current-question citation UI still reuses original `KnowledgeCitationDetails` inside the disclosure; it is the current saved source, not a generated historical snapshot.

## Target checks actually attempted

Passed:

- `git diff --check`.
- `node --check` on `enterprise-knowledge/enterprise-knowledge.browser.test.mjs`, `knowledge-index/browser.test.mjs`, `indexed-knowledge-questions/browser.test.mjs`, and `indexed-knowledge-questions/browser-fixture.mjs`.
- A read-only Python scope comparison confirmed only allowed presentation/test paths differ and all three lifecycle tails are unchanged.

Unavailable / startup failures (no test cases reached, not test passes):

- `pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/enterprise-knowledge/tsconfig.json`: `Command "tsc" not found`. The other two component projects require the same missing compiler and React/Next types and were not claimed checked.
- `pnpm exec eslint` for the three changed panels: `Command "eslint" not found`.
- `node --test .../indexed-knowledge-questions/pure.test.mjs`: `Cannot find module 'typescript'`.
- `node --test .../enterprise-knowledge/enterprise-knowledge.test.mjs .../knowledge-index/contract.test.mjs .../indexed-knowledge-questions/indexed-knowledge-questions.test.mjs`: all fail during loader startup with missing `ts-node`.
- `node --test .../enterprise-knowledge/enterprise-knowledge.browser.test.mjs .../knowledge-index/browser.test.mjs .../indexed-knowledge-questions/browser.test.mjs`: enterprise fails on missing `next/dist/compiled/webpack/webpack`; index/questions fail on missing `ts-node` before browser launch.

No `node_modules` exists here; no install, symlink or shared application dependencies were introduced. The Next local documentation required by `apps/web/AGENTS.md` is also absent. No Next routing/server API was changed. The enterprise browser runner created an empty `.artifacts/enterprise-knowledge/dist/run-HCsOhA` before failing; that run and its newly created empty parent directories were removed using `rmdir`. No generated test artifact remains.

## Root integration / UI verification

After applying the exact patch to an independently installed checkout, run targeted ESLint on the changed panels and test files, the three existing local `tsconfig.json` projects, the existing pure/producer tests above, and relevant browser tests. Root owns `verify:task`, actual registered application/native HTTP authorization checks and the existing host routes. No heavy build or fee suite is requested.

Stable selectors supplied for the real harness:

- Mounted entrance: `[data-knowledge-view="library"]`, `[data-knowledge-view="index"]`, `[data-knowledge-view="questions"]`.
- Current answer: `[data-knowledge-result]`; original accessible region names stay 企业资料与来源问答 / 知识索引与来源定位 / 持久分块知识问答 and 分块问答结果.
- Technical disclosure: `[data-knowledge-records] > summary`, visible text 来源与运行记录. Source Modal question records also use native `details > summary`; current answer disclosure is `[data-knowledge-result] details`.
- Existing query/index selectors remain `#knowledge-index-query`, `#indexed-knowledge-index`, `#indexed-knowledge-query`; library fields retain their original aria-labels.
- Existing buttons remain 定位原文 / 核验原文 / 重新核验分块 1 原文 / 打开问题 / 刷新同一问题 / 提交分块问答. Existing pager aria-labels remain unchanged.

Manual acceptance at 1440 and 390: inspect loaded and empty entrances; use lexical search and verify actual hit terms; open history and an answered result; verify useful status messages for queued/running/refused/failed/readonly; expand/collapse technical records via Enter without network/model work or radio selection; recheck a source and verify exact text, UTF-16 end-exclusive ranges, PDF page selection; use Escape and check trigger focus; verify 404/409/410 purge and 409 reselection requirements; switch identity/enterprise during an outstanding read and confirm no old result, records or Modal returns. Keep original synthetic warnings visible in the real host. No application address was started by this worker and no screenshot or native acceptance is claimed.

## Remaining gaps and handoff

All runtime, type, lint, actual viewport and live authorization evidence remains for root; inability to install is the explicit dispatch fallback. Root can accept the patch for verification or return concrete failures to this writer. No original owner change is requested, and no downstream code dependency is declared until the root integration task has real evidence. STOP: no further writes after the final handoff.
