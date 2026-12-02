# IT-B23-B RAG知识检索与数据湖仓门户

Status: candidate patch, root verification pending. **STOP: Writer has stopped after delivery; no further writes without a new dispatch.**

- Baseline: `844e37664f6b07e97098935a62abb9c4f9120227`; B22 integration `task_0d3e06a84b97` was supplied as CODE_VERIFIED.
- Registered worktree: `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B23-B`; branch `weiyang86/ITRADE-B23-B`.
- Task `task_bd5613451443`; dispatch `ctx_55df9ed79df4`; Writer terminal `term_d1a8c892-3949-445e-9064-5d4b6ec7fcfa`.
- Scope: only new `apps/web/app/ai-itrade/_components/knowledge-portal/`. No inherited diff, source-repo write, dependency installation/borrowing, credential copying or other-terminal control.

## Actual change

`index.ts`, `types.ts`: frozen portal exports importing original API/permission types. `rag-knowledge-portal.tsx` and `retained-tabs.tsx`: blue RAG hero, original question/history/catalog/index slots, lazy first visit, retained mounts, keyboard arrows/Home/End and context resets. `lakehouse-workspace.tsx`, `state.ts`, `model.ts`: sequential bounded original list reads, accurate server paging, loaded-page row sums, explicit batch detail, private accurate-version/digest lineage, original import/source and correction slots. `styles.module.css`: blue density, focus, responsive 1440/390-oriented layouts. Two test files, targeted `tsconfig.json` and this handoff/README complete the diff.

No DB/schema/migration/config/menu/route/registry changes. No new endpoint, model execution, auth identity, answer/body store, repair algorithm or audit owner. The wrapper's real GETs retain the original API audit and authorization. Original imports/repairs and paid questions occur only through supplied original children under their own gates.

## Executed verification

On 2026-12-02, Node `v24.21.0`:

```sh
B23_PRODUCER_SAMPLE=/tmp/B23-producer-samples.json node --experimental-strip-types --test apps/web/app/ai-itrade/_components/knowledge-portal/*.test.mjs
```

Result: **11 PASS, 0 FAIL, 3 SKIP (UNAVAILABLE)**. Passing checks cover actual catalog serializer payload, sequential original GETs, role matrix, exact pages, detail binding, original malformed response rejection, bounded CID/error messages, 401/403 clearing, abort/discard after session/enterprise changes, private exact-version/digest joins and keyboard navigation. The three skipped tests are React SSR/lazy-slot checks because independent React/TypeScript dependencies do not exist. Node reports its expected typeless-package warning; no manifest change was made.

The coordinator supplied `/tmp/B23-producer-samples.json` read-only, marked `serverProduced: true` at the baseline SHA. Its catalog portion contains 9 batches with the actual `items/total/page/pageSize`, including `succeeded`, `partial_failed` and `all_duplicate`; the original validator accepted it. This is serializer sample evidence, not a new HTTP run by this Worker. Other JSON sections were not copied or added to the portal.

```sh
pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/knowledge-portal/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_components/knowledge-portal --max-warnings=0
```

Both **UNAVAILABLE**, exit 254: `Command "tsc" not found` / `Command "eslint" not found`. React, React DOM, TypeScript, ESLint and Next cannot resolve in this worktree; no install or dependency fallback was attempted. The local Next agent-guide dependency path is likewise absent; this patch uses plain React components and no Next API. `git diff --check` passed for the tracked worktree; the new-file patch is additionally checked separately at delivery. No heavy build, DB, HTTP, browser or model check ran. No runtime URL was started or claimed.

## Root integration and acceptance still required

1. Integrate this isolated patch into root's verified baseline; compose the **actual original owners** per README. Keep original enable gates and SDK/fence instances. Pass a direct original `CatalogCorrectionsPanel` element with `rowId` for the direct failed-row action. A fragment cannot accept that selector and falls back to the original catalog flow.
2. Honor `onOpenIndex(indexId)` in the original index owner; wire RAG/lake navigation in the existing host. Do not mount both portals with duplicate hidden original owner trees. Root owns all route/menu/host and registry edits.
3. Run local-dependency render checks, targeted type/lint and registered `verify:task`/applicable quality gates. This Worker has not registered PASS or committed an unverified card.
4. At 1440 and 390, verify keyboard tabs/focus, hidden-owner network counts, retained original question/import/repair input after tab switches and ordinary read errors; no paid call on navigation. Confirm context/permission changes remove prior enterprise data and ignore late responses.
5. Real success path: read a saved catalog batch, inspect invalid row/nulls and exact source IDs, open the actual catalog import/source UI and actual correction owner. Confirm page totals, index version/state and digest-matched lineage against original responses. Test empty pages, no match on loaded index page, 401/403 denial, 404/409/503 and a query-only/manage-only account. Repair CAS/retry and paid/model checks remain with root's original owners.

No native/HTTP acceptance, independent type/lint run, formal queue update or card commit is represented as complete. This handoff is a Worker candidate, not CODE_VERIFIED or owner acceptance. Root retains final integration, exact-title commit/push and OWNER_CHECK_PENDING handling.

## 总控接收附记

原Writer的STOP与当时NOT_RUN保持。总控确认exited/released后精确接收，使用本仓独立依赖补齐实际SSR、strict、lint及正式verify:task；本批真实HTTP与原生功能证据见M-integration.md和忽略B23-native/HTTP记录。候选本身不是负责人验收。
