# IT-B21-C root adapter handoff

Source `e459d468457a0556fc4336b1405230d57bf96b1b`; Orca Task `task_ad6ac09029d7`, Dispatch `ctx_911ea1016118`; single Writer in registered `ITRADE-B21-C`. Original parent 865-120 remains open; no Linear issue created because the root reported the workspace free issue limit. Independent slice only.

## Frozen original-owner binding

Bind `ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER` to `EnterpriseAuditExportOwner` in `owner.port.ts`, register `EnterpriseAuditExportService`, and call `directory(request, kind, {})` / `export(request, kind, query)` from root-owned static handlers. No default provider or route is installed by this slice.

`run` delegates root's original `ITradeAdminBusinessAccess.runBusinessAuditExport`, choosing `BUSINESS_AUDIT_KINDS[selection.kind].permission` and fixed action `audit-export`. Original SysUser current session, original audit query permission, business audit view, **new `plugin.ai-itrade.business-audit.export`**, chosen kind functional permission, and explicit enterprise read grant are required together, before and after the callback in the same original transaction. Original successful export audit and final current-session revalidation must commit before `run` resolves. Preserve original rejection audit truth; no second audit writer is supplied here. Preserve 409/422 from the callback rather than converting overflow to generic 503.

`listInTransaction` delegates unchanged original `AuditQueryService.listEnterpriseInTransaction(scope, kind, query)`. The service uses its original 50-row maximum over at most ten pages inside the same original repeatable-read transaction. The first exact count above 500 rejects with 409 before subsequent pages or export success audit. Count change, incomplete page or duplicate IDs fail closed. This needs no SQL or projection changes. Keep platform `AuditQueryService.list/detail` with `workspaceId: null` unchanged.

`directory` must use the same export policy, selected single functional permission and original enterprise grant, including empty results. Return the original `{projectId,enterprises}`; this service adds `kind` after original directory serialization. An ordinary audit read directory alone is not an export capability.

## Root routes and output

Proposed GET suffixes on `/api/admin/plugins/ai-itrade/business-audit`: `/<kind>/export-directory` and `/<kind>/export`. Register four explicit static handlers for each suffix before the original `/<kind>/:id` detail handlers. Apply original Admin JWT/authorization, plugin guards and rejection descriptor, with class requirements audit query + business audit view + export and each handler's one original kind permission. No authenticated-admin bypass or dynamic unannotated handler.

Export query accepts only `enterpriseId,from,to,resourceId?,correlationId?,status?`. Both dates are mandatory, timezone explicit, normalized ISO, start inclusive/end exclusive, maximum 90 days. No pagination or workspace/project/actor selectors. IDs and vocabulary reuse the original DTO.

Return the original success envelope containing `{filename,contentType,csv,total,scope:{enterpriseId,kind,from,to}}`. `contentType` is metadata `text/csv;charset=utf-8`; the HTTP response remains the original JSON envelope. Do not set a CSV header, write body bytes or start a stream inside the owner callback. The original global envelope runs only after awaiting service completion. Root's original guarded download sink creates the CSV download after that response. Eight fixed CSV cells are `id,createdAt,module,action,status,actorId,resourceId,correlationId`; absent allowed actor/CID is an empty CSV cell. No free-text projection, object links, JSON summary, contact, prompts or export history table. `leadCsv` remains the existing formula/CRLF/quote/BOM implementation.

## Root host attachment

Import the controlled `EnterpriseAuditExportToolbar`, `createEnterpriseAuditExportApi`, and `exportQueryFromAuditQuery` from the UI directory. Supply the original **Admin** request transport, same current-identity `SideEffectFence`, original guarded download sink and original denial callback to the factory. The transport type is the original SDK `ClientApi`; do not use a ClientMember workspace context.

The original audit view/store owns all filters. Pass `kind` and `exportQueryFromAuditQuery(state.query)` from the same applied query; show/reject unapplied edits through the original host policy. The export toolbar has no independent selectors or directory picker. Load `api.directory(kind)` for the current identity and kind; pass `directory:null` while untrusted, stale or failed. Require original audit view/functional authority AND new export authority for `canExport`. Missing directory, enterprise absent from that directory, null query, missing callback or pending state disables the button.

Host `onExport` must call `api.export(kind, sameQuery, signal)` on **every click**, then `api.deliver(value)` immediately while the original identity/kind/query generation remains current. Abort/invalidate on identity, enterprise, kind, query or permission change and discard the old directory. Never cache a CSV for a later download. The API uses no-store and original one-use fence receipts, blocks aborted/old responses, and invalidates current 401/403 without letting an old identity's late denial invalidate a newer one. Host controls `pending,error,notice`; `exportFailure` provides safe bounded messages, including narrowing filters after 409/422.

## Verification and remaining root work

The candidate contains production serializer samples in `contract-samples.json`, generated through original row projection, new CSV serializer, original global envelope and original exception filter. Samples and unit owner doubles are synthetic and are not DB/HTTP/real-authorization evidence. API target tests cover all four kinds, exact zero/500/501, filters, original CSV escaping, scope rejection, audit/commit failure, incomplete/duplicate results and producer bytes. UI tests consume only those producer bytes through the original SDK and check controlled buttons, exact filters, invalid response rejection, no-store, one-use receipts and identity/abort rejection.

Worker performed no credentials, database or provider call; no owner/host/route/permission/registry/dependency source file was modified. Independent offline dependencies and local generated ignored Prisma/contracts build outputs were prepared only to run checks. Root still owns static route/permission registration, original auth/export transaction/rejection audit implementation, guarded host integration, real current-session/permission/grant success and rejection checks, original audit persistence failure checks, `verify:task`, execution/queue updates and any approved card commit. No running product URL or completed parent is claimed.

Local results, 2026-12-02 CST:

- `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/enterprise-audit-export/enterprise-audit-export.test.ts` — 14/14 passed.
- `node --test apps/web/app/ai-itrade/_components/enterprise-audit-export/contract.test.mjs` — 8/8 passed, actual backend producer samples through original SDK and actual toolbar rendering.
- `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/enterprise-business-audit/enterprise-business-audit.test.ts` — original 13/13 passed, including unchanged platform-null scope and existing twelve static guard contracts.
- `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/enterprise-audit-export/tsconfig.json --noEmit` — passed.
- `pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/enterprise-audit-export/tsconfig.json --noEmit` — passed.
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-audit-export apps/web/app/ai-itrade/_components/enterprise-audit-export --max-warnings=0` — passed.
- `pnpm --filter @aij/api exec ts-node src/plugins/ai-itrade/enterprise-audit-export/generate-contract-samples.ts` — production samples generated; test verifies exact byte-equivalent JSON structure.
- Orca browser loaded the actual SSR toolbar via `browser-fixture.mjs`; at 390×844, document width was 390, four button states were enabled/disabled/enabled/disabled, one overflow alert was present, and screenshot inspection showed no overlap or horizontal clipping. This fixture explicitly labels synthetic data and has no live export endpoint; its temporary server and browser tab were closed after inspection. Screenshot: `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/d489adef-4dca-44de-9c91-4ee59214abc0-screenshot.png` (temporary, not a product artifact).

Initial local checks lacked generated Prisma/contracts outputs; compilation-only `prisma:generate` (sanitized port-1 dummy environment, no `.env` read or DB connection) and the existing contracts package build resolved that prerequisite. No dependency manifest/lockfile changed. Full repository typecheck/build and real HTTP/permission/transaction tests were not run by this Worker; root retains those suitable integration checks. Writer is STOP after the exact patch handoff; there is no Worker candidate commit because the root owns formal registry/queue verification and integration.
