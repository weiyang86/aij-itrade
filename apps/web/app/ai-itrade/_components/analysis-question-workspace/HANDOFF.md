# IT-B25-B candidate handoff

Writer: `task_c7efa8e75519` / `ctx_4ad5ebef5410`, terminal `term_f3bb97ec-e0a0-4827-9647-f2ed06212a37`.
Worktree: `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B25-B`, branch `weiyang86/ITRADE-B25-B`.
Starting source: `68394003d9c2b1bb80c60738ed594dae59bbd760`; B24 integrated dependency `task_f3b96e663c46` is CODE_VERIFIED / owner pending.

## Delta and reuse

Only the new `apps/web/app/ai-itrade/_components/analysis-question-workspace/` directory is written. Export `AnalysisQuestionWorkspace` from `index.ts`; props are exactly `BusinessQuestionsProps & { onOpenSource?: (row: OverviewRecord) => void; onOpenRag?: () => void; onOpenLakehouse?: () => void }`.

`workspace.tsx` imports the ORIGINAL `createBusinessQuestionsController`, original question dictionary, labels, status labels and time formatter. It uses the original useSyncExternalStore/start/dispose/setApi/setOnExport lifecycle and the identical identity/enterprise/synthetic/all-permission/export-sink-presence reset key. No controller, validator, authorization, idempotency, API, budget, Run/Trace or export implementation is copied or replaced. Original shared `ShellIcon` is the only icon implementation.

Prototype source: `docs/ai-itrade/baseline/AI-iTrade-Brain.html` CSS 1756–2049 and questionView 7325–7363, plus question base geometry 647–660. The new scoped CSS preserves the dark section heading, narrow question bank, cyan selection, wide answer panel and two-column observations/checks. It keeps the original exact five IDs/titles instead of the prototype's invented geographic questions and replaces the prototype's fabricated current preview with an honest empty state. There is no H1 or outer tab.

The native history dialog contains the actual list, refresh, original open and pagination operations. Closing it preserves controller state; Escape is native, close restores trigger focus, and its scroll is contained. A saved record displays its own exact title, question ID, record ID, Run and Trace. A different selected preset is explicitly distinguished. Unknown/queued/running/failed/empty and readonly states remain truthful. Saved quantities, definitions, range/asOf/visibility/synthetic flag, references and all parent record IDs remain inspectable.

Source clicks pass the exact original source row to the trusted host callback. Missing navigation callbacks disable their controls. Export calls only `controller.exportVersion()`; the original controller passes the exact API object to the host sink without cloning. Missing sink/export rights have explanatory text. All controls retain original predicates. Starting and opening/closing history never submit, refresh a Run or create a paid request.

`producer-sample.json` is an exact copy of the coordinator-provided pure-synthetic original-API sample at `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/.artifacts/itrade-test/B25-producer-samples.json`. It is test-only, serverProduced true, applicationSourceSha matches baseline, history total is six, detail is an actual failed Q3 with null answer and original source snapshot, and newModelRequests is zero. Successful-answer fixtures are explicitly labelled unit doubles, not real HTTP/model evidence.

## Validation

- PASS: `node --test apps/web/app/ai-itrade/_components/analysis-question-workspace/workspace.test.mjs apps/web/app/ai-itrade/_components/analysis-question-workspace/ssr.test.mjs` — seven passed, zero failed, one skipped. Native Node tests exercise the ORIGINAL controller with the real producer history/detail, no automatic paid/export/refresh operation, binding retention for unknown/CAS, same Run protection, exact export object identity, readonly and stale identity denial. The component source boundary and responsive containment are also checked.
- NOT_RUN: React SSR case (explicit skip), because this worktree has no independent `ts-node`, React or React DOM dependencies. The included SSR case covers actual producer null/history/detail, escaped text, exact presets, readonly/missing sink, identity keys, successful unit answer columns, actual submit/retry/refresh/export handlers and exact original source-row callback.
- NOT_RUN: target TypeScript. Attempted `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/analysis-question-workspace/tsconfig.json` returned `Command "tsc" not found`.
- NOT_RUN: target lint. Attempted `pnpm exec eslint apps/web/app/ai-itrade/_components/analysis-question-workspace --max-warnings=0` returned `Command "eslint" not found`.
- PASS: `node --check` for the two test files and native loader; whitespace check for all payload files.
- Next's installed docs are unavailable here because `apps/web/node_modules/next/dist/docs` does not exist. No Next routing/framework API is introduced. No dependencies installed or borrowed.
- NOT_RUN: native browser, HTTP, full build and formal `verify:task`; coordinator explicitly owns these after STOP. No fake CODE_VERIFIED claim or formal registry update is made.

## Integration and acceptance

Root A should import this component into its persistent same-page questions slot and supply the existing fenced BusinessQuestionsApi, enterprise/sessionKey/rights, execution/Run-read flags, exact export sink and trusted current-enterprise navigation callbacks. No host edits are included here. Root should run the target type/lint/SSR tests using its own dependencies, then the formal checks and native page/HTTP verification. Open the existing successful history answer for success UI and JSON export; do not start a new model request merely for visual acceptance. At 390 px verify panel text/IDs stay contained, history scrolls, Tab reaches controls, Escape closes, and focus returns to history trigger. Verify a historical Q3 shown while Q1 is selected says it belongs to Q3; verify denied identity shows no former private details.

Database/API/schema/permission definitions/audit/log behavior: unchanged; the component delegates only to their existing owners. No server, model, database or install command ran. No running URL is claimed. No remote change, credential, environment, shell/route/registry/config/manifest/lockfile or Foundation file was modified.

No candidate commit: formal applicable gates could not run in this dependency-free registered worker; root owns final verification, integration and task commit. Payload file list is `FILELIST.txt`, payload hashes are `SHA256SUMS`; transport files `B25-B.patch` and `B25-B.patch.sha256` are excluded from both the payload list and patch.

**STOP — Writer has stopped all implementation writes after preparing this handoff and transport. Root may receive and integrate the precise patch. Owner acceptance remains pending.**
