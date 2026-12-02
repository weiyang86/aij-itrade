# IT-B25-A candidate handoff

Status: **STOP — candidate source only; ready for coordinator integration and independent gates.** The Writer has stopped product changes. This is not CODE_VERIFIED, formal `verify:task`, owner acceptance, a running application or HTTP acceptance evidence.

- Task: `task_f9adede9a19c`; Dispatch: `ctx_dcdc3c01392e`; terminal: `term_757101ef-ae5a-4120-a1a4-f66e136204c0`.
- Registered worktree: `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B25-A`; branch: `weiyang86/ITRADE-B25-A`; start/unchanged HEAD: `68394003d9c2b1bb80c60738ed594dae59bbd760`.
- Write boundary: NEW `apps/web/app/ai-itrade/_components/analysis-cockpit/` only. No shared shell, host, owner, route, auth, permission, schema, registry, config, manifest or lockfile changes. No DB writes, credentials, installs, borrowed dependencies, paid/model calls, commit, push or release.

## Frozen integration contract

Import `AnalysisCockpit` from `./_components/analysis-cockpit` (relative to the current host). Props are exactly `BusinessOverviewPropsV2 & { questions: ReactNode; onOpenRag?: () => void; onOpenLakehouse?: () => void }`.

The coordinator supplies the **original fenced V2 api**, authorized `enterprise`, opaque `sessionKey`, original `onOpenRecord`, and B's real question presentation as `questions`. The cockpit owns one H1, hero, original overview lifecycle, metric tiles, two charts, definitions/details dialogs; do not also render the original BusinessOverviewV2 panel. `questions` always follows the charts on the same page, including overview loading/failure. Optional RAG/lakehouse callbacks expose controlled buttons, never raw links.

The cockpit uses ORIGINAL `createBusinessOverviewControllerV2`; `start`, `dispose`, `setApi`, `setOnOpenRecord`, `refresh(7|30|90)`, `selectMetric`, `page` and `open` retain their original implementations. The session component key is `[sessionKey, enterprise.id, enterprise.synthetic]`. No second API, validation, controller, identity or permission implementation was introduced.

## Presentation and truthfulness

Visual source: same-baseline `docs/ai-itrade/baseline/AI-iTrade-Brain.html`, CSS 1756–2049, layout 7260–7364 and `analysisView` at 7364; coordinator-provided actual prototype screenshot was inspected. Navy/cyan/violet tokens, grid/orbit hero, 4→2 metric columns, 1.87:1 chart cards, stacked mobile cards, and scoped native modal styles follow this source. Root padding is **0**, because the shared shell already supplies page padding. The existing ShellIcon is the only icon import.

- Chart 1: `各类业务处理记录` uses all eight original V2 totals with exact labels/counts, keyboard/hover readout and original metric detail actions. It never adds the overlapping eight definitions together or draws a daily trend.
- Chart 2: `业务记录构成` contains exactly marketing-tasks/trade-documents/campaign-drafts/lead-records, with original `metricLabelsV2` labels. Center says `记录条目合计`; four entity types use their own deduplication. Footer explicitly excludes unique customers, conversions and completed trades. Any null/unavailable constituent suppresses the entire total/percentages/donut segments. Ready zero remains a clickable zero; all-zero composition displays an empty state. BigInt retains an exact four-entity total.
- Server `asOf`, `[from,to)`, timezone, visibility, synthetic flag, definitions, timeField and dedupKey remain visible in the page/dialogs. Actual server pagination/open uses the original controller. Native dialog provides modal keyboard trapping, Escape and explicit trigger focus return; tables have bounded scrolling and wrap long IDs. CSS motion has no requests/timer loop, pauses on hidden pages and respects reduced motion.

## Evidence and checks

Actual producer input consumed read-only: `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/.artifacts/itrade-test/B25-producer-samples.json`, provided by the coordinator. `serverProduced: true`; original validated counts `30,24,37,6,25,37,4,3`; four-entity sum **107**. No sample response or credential is bundled in product source. Other edge cases use the ORIGINAL V2 component fixtures and are explicitly simulation only.

1. **PASS 7/7:** `B25_PRODUCER_SAMPLES='<coordinator artifact absolute path>' node --import ./apps/web/app/ai-itrade/_components/analysis-cockpit/native-loader.mjs --test apps/web/app/ai-itrade/_components/analysis-cockpit/charts.test.mjs`.
   Validates actual producer counts via original V2 validation, exact four-entity sum, every null constituent, ready/all-zero, a nonconstituent null, exact large sums, and original-controller refresh/denial clearing. Native type-stripping experimental warning only.
2. **PASS:** `node --check` for browser fixture and chart suite; `git diff --check` for the candidate.
3. **NOT_RUN (4 skipped):** real React SSR suite `node --test apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs`. Worker has no independently installed React/ReactDOM/ts-node. The suite covers actual producer SSR, one heading, question slot, server bounds, null/zero, literal rendering, actual producer details, denied/missing identity and remount keys.
4. **NOT_RUN (1 skipped):** `node --test apps/web/app/ai-itrade/_components/analysis-cockpit/browser.test.mjs`. Worker has no React/TypeScript/Next toolchain. This source suite uses real ReactDOM and native Orca Enter/Tab/Escape/focus-return checks, 1440/390 columns/overflow checks, actual CSS screenshots, detail opening/pagination, zero/null/failure/denial/session transitions. It is simulation only, never HTTP evidence.
5. **NOT_RUN:** target typecheck `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/analysis-cockpit/tsconfig.json`; target lint `pnpm exec eslint apps/web/app/ai-itrade/_components/analysis-cockpit --max-warnings=0`. TypeScript and ESLint are absent locally. The requested local Next guide path is also absent with node_modules; no Next API was introduced.
6. **NOT_RUN:** formal `verify:task`, full integration, actual rendered cockpit screenshots, live HTTP success/denial and owner acceptance. Coordinator exclusively owns these gates and shared dev resources. No access address was started by this Writer.

## Files and remaining coordinator work

Product: `types.ts`, `charts.ts`, `cockpit.tsx`, `cockpit.module.css`, `index.ts`. Target config: `tsconfig.json`. Test sources: `native-loader.mjs`, `sample.mjs`, `charts.test.mjs`, `ssr.test.mjs`, `browser-fixture.mjs`, `browser.test.mjs`. Record: `HANDOFF.md`. Transport patch is deliberately excluded from the patch itself.

After applying the precise patch, run the target checks with independently installed root dependencies and the existing producer artifact. Confirm actual integrated 1440/390 appearance and no overflow, keyboard details/definitions focus return, successful/denied real original routes, range changes, server detail pagination and exact safe record openings. Then update coordinator-owned records/queue/registry and run formal `verify:task`; do not count skipped tests as passing checks. No backend addition or migration is needed. Source changes remain uncommitted because formal gates were unavailable and the coordinator owns integration.
