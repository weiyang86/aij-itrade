# IT-B20-B final candidate validation

2026-12-02 local child candidate; no native host/HTTP/DB acceptance is implied.

| Check | Result | Evidence |
| --- | --- | --- |
| Actual root producer + current original SDK → runtime decoder/state | PASS, 22 tests | `API_PRODUCER_ROOT='/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade' node --test apps/web/app/ai-itrade/_components/knowledge-index/contract.test.mjs` |
| Targeted strict TypeScript | PASS | `pnpm exec tsc -p apps/web/app/ai-itrade/_components/knowledge-index/tsconfig.json --noEmit` |
| Authored source lint | PASS, zero warnings | `pnpm exec eslint apps/web/app/ai-itrade/_components/knowledge-index/*.{ts,tsx,mjs,cjs} --max-warnings=0` |
| Component-only browser | PASS, 11 tests including parent | `API_PRODUCER_ROOT='/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade' node --test apps/web/app/ai-itrade/_components/knowledge-index/browser.test.mjs` |
| Patch applicability/whitespace | PASS at delivery | `git apply --check --cached --whitespace=error-all docs/ai-itrade/execution/b20/B-CANDIDATE.patch`; `git diff --check` |
| Formal registry task / full build / real HTTP / native host browser / persistence / paid model / owner acceptance | NOT_RUN | Root-owned, not worker scope |

Contract tests execute production DTO/service/projection from root's integrated A and consume actual serialized payloads; no frontend-only wire fixture substitutes for it. They also execute root's original correlation helper and actual exception filter, pass that real error/CID envelope and header through root's current original SDK, and require original status/code/CID to survive. Root's new SDK cancels arbitrary error bodies as before. Dates/IDs/nulls/states/pagination and exact source bindings are validated at runtime.

All four collections request true page2 from their API method; pagination expansion beyond the original small synthetic corpus is explicitly fault-injected. Query/manager authorization, transaction writes and real database behavior remain root acceptance. The actual producer memory fixture verifies source revision 1 → 2 uses `latestIndexVersion=1` after old index hiding, stable request replay/CAS, query-only shared behavior, original page/paragraph intersections, and preservation of whitespace-only chunks.

Component-only browser used actual producer serialization for a long-title/128-character original ID PDF source with real saved page ranges and null file qualification. Transport was synthetic; actual React/Ant Design, component CSS, original host fence and ephemeral controller were exercised. It passed 1440/390 reflow without horizontal overflow, native input Enter/Tab/Shift+Tab, literal UTF-16 highlight offsets, PDF page2 exact text, Escape/focus return, read-only build disable, failed-load clearing, API replacement recovery, and identity+enterprise change while a source request was unresolved.

Observed/inspected local evidence, ignored and excluded from patch:

- `apps/web/app/ai-itrade/_components/knowledge-index/.artifacts/component-0tlRKv/results.json`
- `apps/web/app/ai-itrade/_components/knowledge-index/.artifacts/component-0tlRKv/1440-loaded.png`
- `apps/web/app/ai-itrade/_components/knowledge-index/.artifacts/component-0tlRKv/390-loaded.png`
- `apps/web/app/ai-itrade/_components/knowledge-index/.artifacts/component-0tlRKv/390-source.png`

Initial failures are recorded in B-HANDOFF. Browser focus verification waits for the semantic dialog to close, then checks `document.activeElement`; background WebViews do not satisfy CSS `:focus` unless their OS window has focus. No custom Escape handler or third-party source patch was introduced. Component browser tabs were closed after tests. Non-failing warnings: ts-node's deprecated `fs.Stats` call and Ant Design's SSR portal warning when rendering modal state to static markup in unit tests; the real component portal browser tests pass.

Root must still wire the original knowledge host/navigation and formal registry, run the decoder tests in the integrated tree (default producerRoot then uses that tree), verify actual CORS CID and real success/refusal paths, and complete the B20 owner-check-pending batch exit. Worker never claimed standalone module, server, database or owner completion.
