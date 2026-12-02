# IT-B24-B 原型湖仓驾驶舱图谱与交互动效

Candidate only. **STOP — Writer 已停止本目录写入，等待总控精确接收。**

- Worktree: `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B24-B`, branch at dispatch `weiyang86/ITRADE-B24-B`.
- Task `task_0b6c4b337364`, Dispatch `ctx_b389f6c66393`, Run `run_ea85fb033593`.
- Start/source SHA: `63d35a00e0cd3b706bd08257cd1c841ffe5ed193`; B23 `task_7772b1240345` CODE_VERIFIED，负责人待验状态保留。
- Only new `apps/web/app/ai-itrade/_components/lakehouse-cockpit/` files. No host, route, theme owner, registry, queue, lockfile, DB, auth, original batch owner, Foundation or old knowledge-portal edits. No dependencies installed or borrowed.

## Source and reuse

Visual CSS and React SVG geometry/shapes directly adapted from `docs/ai-itrade/baseline/AI-iTrade-Brain.html:2333–2640,7728–8345` at source SHA above. The 15 node / 18 edge catalog, field definitions, mappings and three fixed case paths retain prototype IDs. Rule metadata follows `3220–3305`. The catalog is **logical architecture**, with `逻辑视图/未接入` badges; it does not assert physical ODS/DWD/DWS/ADS tables or production ETL. Keep the original repository's source/license boundary; no new distribution permission is asserted.

The original `../shell/Icon.tsx` remains the only shared icon owner; equivalent existing ShellIcon names are used. No graph library, editor, iframe or HTML injection was added. Root owns the original ClientApi, CSRF/CID, authorization, SAME SideEffectFence, business-route whitelist and Blob export sink.

`contract.ts` exactly matches worker A's final `apps/api/src/plugins/ai-itrade/lakehouse-governance/types.ts` as read from its Users worktree (no API implementation copied). SHA256: `986457c809fcb75e0830435352e9fc8544b41de68c856fa807a94f60207c2595`.

`producer-sample.json` is A's actual domain-service serialized fixture, byte-identical at handoff, not UI-generated rows. SHA256: `0ea08fb57217e24fcc379d79e284ddaad90dac4a07c90bc8ce8fb871791243be`. It is used only by tests; product UI never imports or seeds it.

## Exact delivery

- `index.ts`, `types.ts`, `contract.ts`: frozen component props and actual A wire shapes.
- `cockpit.tsx`, `cockpit.module.css`: prototype navy/cyan/blue/violet/mint cockpit, 4 KPIs, right queue, evidence dialog, 4 inspection tabs, records/CSV controls.
- `catalog-data.ts`, `catalog.ts`: original full logical catalog, fixed rule metadata, topic/case/selection traversal and measured Bezier geometry.
- `graph.tsx`, `motion.ts`: React nodes, holograms, perspective grid, measured SVG arrows/glow/dashes/SMIL packets, 3 sequential 2050 ms transitions, unified pause/resume, reduced-motion and hidden-document cleanup. Pause keeps **remaining** phase duration; SVG time resets per new phase so stages 2/3 actually animate. Playback finishes paused; it is solely visual preview.
- `state.ts`: read-only initial GET, explicit checks, confirmed canonical repairs with expectedRevision/requestKey, busy/duplicate guards, conflict evidence retention, uncertain same-body retries, auth purge, abort/old-response/old-export protection.
- `cockpit.test.mjs`, `native-loader.mjs`: dependency-free native production-state/catalog/motion tests.
- `ssr.test.mjs`, `tsconfig.json`: root-runnable serialized-fixture SSR coverage and scoped TypeScript check.
- `candidate.patch` and `candidate.sha256` are handoff artifacts, excluded from their own patch. Apply only the patch; these two transport files need not enter the business commit.

## Root integration contract

Import `LakehouseCockpit` and the types from `./_components/lakehouse-cockpit`. Props are exactly:

```tsx
<LakehouseCockpit enterprise={enterprise} sessionKey={sessionKey}
  api={memoizedOriginalFencedApiOrNull}
  permissions={{ view, operate, export: mayExport, manage }}
  batchView={originalAuthorizedBatchAndCorrectionUi}
  onOpenRag={originalRagNavigation}
  onOpenBusiness={originalCurrentEnterpriseWhitelistedNavigation}
  onExport={originalFencedExportSink} />
```

`LakehouseGovernanceApi` methods: `read(enterpriseId,page,signal)`, `check(body,signal)`, `repair(ruleId,body,signal)`, `export(enterpriseId,signal)`. Base `/client/plugins/ai-itrade/lakehouse-governance`; reads use history pageSize 20. Mutations send only `{enterpriseId,expectedRevision,requestKey}`; rule IDs are `source|country|event`. API factory is root-owned, deliberately absent here. Keep `api` and `onExport` stable across ordinary parent renders. Export response is passed unchanged so root can consume the original fence receipt before creating any Blob.

Only static catalog route keys are emitted; no navigation from server-provided URLs. Root must retain its current-enterprise navigation whitelist. All mutations require both `operate` and `manage`; export requires both `export` and `manage`. These are UI gates, never server authorization. Changing sessionKey/enterprise/permission scope remounts the UI. `batchView` is mounted lazily on its first tab visit and remains mounted while hidden, retaining owner drafts until identity remount.

## Checks and evidence

PASS (12/12):

```sh
node --import ./apps/web/app/ai-itrade/_components/lakehouse-cockpit/native-loader.mjs --test apps/web/app/ai-itrade/_components/lakehouse-cockpit/cockpit.test.mjs
```

Covers actual serialized initial 9/12 = 75%, three open/three impacted, no automatic writes, confirm + CAS body, conflicts retaining evidence and inputs through refresh, same-key/same-object retry, readonly/manage/view refusals, pending double-click, dispose abort, old success/denial/export after restart, unchanged export receipt/500 row bound, 15/18 catalog and topic/case selection, measured geometry, three motion stages, bounded finish, timer cleanup and remaining-time pause/resume.

NOT_RUN because this isolated worktree has no installed dependencies (commands were attempted; exact errors: `Cannot find module 'ts-node'`, `Command "tsc" not found`, `Command "eslint" not found`):

```sh
node --test apps/web/app/ai-itrade/_components/lakehouse-cockpit/ssr.test.mjs
pnpm exec tsc --project apps/web/app/ai-itrade/_components/lakehouse-cockpit/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/lakehouse-cockpit --max-warnings=0
```

SSR tests are supplied for real producer KPIs, honest unloaded state, four layers/queue/tabs, readonly and denial hiding, evidence/CAS retention, and identity remount. The local Next guide under node_modules is also absent; this candidate follows existing repository React client-component patterns and introduces no Next-specific API.

Whitespace check: all candidate text files have final newlines and no trailing whitespace; CSS references were checked for defined static classes. Final Git status/diff/check/commit and verify:task cannot run because `.git` points to the now-unmounted Lexar repository; the checks above inspect the new files directly. No Git metadata workarounds or database operations were attempted. The exact all-new-file patch can be read without that mount.

## Remaining integration acceptance

No URL/server was started by this worker. No real HTTP, database, browser or pixel-comparison acceptance is claimed. No formal verification, CODE_VERIFIED card commit, push or registry update was performed; root owns those gates after mount recovery.

1. Apply the candidate, wire the original fenced API/export/navigation and original batch slot, then run the three dependency checks and registered `verify:task`.
2. With an authorized member/enterprise, verify initial service KPIs 75.0%, 9/12, open 3, impacted 3; explicit scan adds the original run/revision, refresh and relogin read persisted results without writing.
3. Inspect each case's real current/proposed/raw rows; confirm each canonical repair. Induce a real CAS conflict in another session, keep old evidence/checked input, re-read, load current evidence, re-confirm. Confirm no original knowledge/lead/channel rows change.
4. Verify readonly and missing-manage rejection at API and UI, current/late denial clearing, identity remount, original fenced export receipt and audited CSV max500 behavior.
5. Compare desktop/mobile with the actual prototype; test all 15 nodes/18 edges, topics, upstream/downstream field navigation, dialog keyboard/focus return and contained horizontal graph scrolling. Verify visual replay moves all three transitions, pauses CSS and SMIL together, resumes remaining time, stops after 6150 ms, reacts to reduced-motion changes and hidden/unmount cleanup.
6. Enter an original batch/correction draft, switch all tabs, return and confirm it remains; confirm original resource/batch counts are unchanged.

**STOP.** Candidate is ready for root review/integration; remaining work is explicitly the root's mounted-environment gates above.
