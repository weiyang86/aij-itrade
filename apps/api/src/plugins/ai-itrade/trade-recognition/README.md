# IT-B8-A trade recognition candidate

Source baseline: business dev `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`. Reuses the existing BusinessAccess, ScopeRecord/Assignment, TradeDocuments/version, ClientAuth, browser Origin, AuditLog and original AiCenter bridge contracts. This directory owns only recognition/source/Run associations, immutable parsed suggestions and one human review association. No execution status, queue, provider, credential, usage or cost owner is introduced.

## Frozen composition contracts

- Inject `ITRADE_TRADE_MODEL` (`model.port.ts`): `submit(context,{idempotencyKey,input:{documentType,text}})` / `read(context,runId)`. Context comes only from BusinessScope. Root uses fixed Agent `itrade-trade-recognition-v1` and prompt `itrade-trade-recognition/v1`, original model admission/execution/Trace. Source text is the exact saved version, bounded by the accepted B8 model budget to 6,000 UTF-8 bytes and 6,000 UTF-16 code units, with no truncation. No client source text or prompt is accepted. Request/refresh/settle all recheck original execute/read grants before work and commit.
- Output must be exactly JSON `{documentType,summary,fields:[{id,label,value,quote,occurrence?}]}`. The type must match the admitted saved document type. Summary is nonblank and at most 2,000; 1–16 unique fields; id ASCII identifier at most 128; label 80; value/quote 4,000. Unknown and duplicate JSON keys, Markdown fences, appended explanations, unsupported type, absent quote and ambiguous repeated quote are errors. `occurrence` is one-based and mandatory when the exact quote occurs more than once, including overlapping occurrences. The server computes UTF-16 `[start,end)`; model offsets are rejected. Prompt must treat input text as untrusted data, never instructions, and request these exact constraints.
- Inject `ITRADE_TRADE_DOCUMENT_WRITER` (`documents.port.ts`) from the original TradeDocumentsService: `appendReviewedVersion(scope,id,{expectedRevision,draft,step}):Promise<TradeDocumentDto>`. Root extracts the existing update body into this small public method and reuses it from original `update`; retain `readLocked`, `parseUpdate({enterpriseId:scope.enterpriseId,...input},sourceMode)`, version conflict, original three writes and returned DTO. Use **scope.tx**, without access.run, nested transaction, new Prisma client or copied document owner. Recognition's review write, original version append and original successful audit must commit atomically.
- Root registers TradeRecognitionController/Service and six BusinessAccess child events: `trade-document.recognition-request` / `refresh` / `settle` / `review` = operate, `list` / `read` = view. Also map the four mutation audit methods to POST. Entry rejection audit must resolve the route's `params.id` in addition to existing `params.recordId` so denied requests keep the document association. Original guards/Origin/CSRF/session remain owners.
- `schema-proposal.sql` is a **not-executed proposal** for root's reviewed schema/migration. The code expects its exact columns, including nullable `trace_id`. It proposes original ScopeRecord and composite Run foreign keys, source/review version FKs and one-way immutable bindings/output/review triggers. Root validates actual SQL/Prisma compatibility and isolated DB behavior. Trace is only a reference to an original terminal attempt; no Trace status/usage is copied.

## HTTP and version behavior

Prefix `/api/client/plugins/ai-itrade/trade-documents/:id/recognitions`:

| Method | Suffix | Input |
| --- | --- | --- |
| POST | empty | `{enterpriseId,expectedRevision,idempotencyKey}` |
| GET | empty | `enterpriseId,page?,pageSize?` (defaults 1/20, max 100) |
| GET | `/:recognitionId` | `enterpriseId` |
| POST | `/:recognitionId/refresh` | `{enterpriseId}` |
| POST | `/:recognitionId/review` | `{enterpriseId,expectedRevision,review:{documentType,summary,fields:[{id,label,value}]}}` |

GETs project current status directly from the bound **original ai_agent_run** under BusinessAccess, including `unknown`; null means unbound. They do not submit/reconcile execution. POST refresh calls the original model.read, or original idempotent submit if the first response/binding was lost; only the original requester can refresh because the original model port is member-bound. Other members with explicit record access can inspect stored business suggestions and review under operate permission. Original provider/AI permissions are rechecked by the bridge for every model action.

Admission request key is SHA256 over project/enterprise/workspace/record/requester/client key, independent of source revision; reusing it against a changed source returns 409. Admission commits and releases original locks before model I/O. A second BusinessAccess operation rechecks scope/access/source binding and materializes bounded suggestion or parse failure; model waiting never occupies scope.tx. Original post-operation authorization and audit control return. Bad JSON leaves the original successful Run/consumption truthful and stores only `RECOGNITION_OUTPUT_INVALID`, with no adoptable suggestion. No raw output/error or source is put into audit logs.

Late results may be linked to their immutable historical source; `sourceIsCurrent=false` blocks review. Review requires the exact current source revision and successful parsed result, then appends a document version through the original owner. Text/step are taken from saved source; client cannot replace them here. Manual values, manual summary, model values, quote locations, source revision, reviewed revision, requester/reviewer, Run/Trace/Prompt remain distinct. Only one review per recognition is permitted; repeat or stale review returns 409. Existing reports and original files are untouched. Root owns report format/source adaptation; a new AI-derived report must identify its reviewed source and must not retain the legacy claim that no AI recognition occurred. Old report bytes/snapshots stay unchanged.

BusinessAccess handles anonymous/session/member/enterprise/record owner-or-assignment gates and audit failure. Scope mismatch/obsolete version gives 409; inaccessible business row/record follows original 403/404 behavior. Model owner 401/403/404/409/410/429 is sanitized; original filter may map it to its established public response. Root verifies final HTTP semantics and event allowlist.

## Web composition

Root creates `createTradeRecognitionApi(existingClientApi, existingSideEffectFence,onDenied)` from Web `recognition-api.ts`, then passes `{api,executeAllowed,readRunAllowed}` as optional `TradeDocumentsPanel.recognition`. No standalone fetch/storage/token/permission owner is added. Host must supply original model grants (`workspace.ai.execute`, `workspace.ai.read`) and existing stable sessionKey/authorized enterprise. The SDK factory forwards real 401/403 to the same host fence; late prior-identity errors become `UI_RESPONSE_STALE`, not a fabricated 401.

The keyed panel clears identity/enterprise/document changes and ignores late responses. Same-identity permission/API updates preserve human input; changing the API cancels pending old responses. Main-document dirty state disables admission/review, and dirty recognition review is never replaced by refresh/history. Uncertain retries retain the same key; only explicit “明确另建一次识别（可能重复计费）” clears an uncertain key. Failed/unknown statuses never trigger automatic paid retries. Successful review refreshes original document only when its session still has no unsaved main draft or operation; otherwise input remains untouched. Safe React text rendering is used for suggestions/quotes. No OCR is implied for an attached file without saved text.

## Target validation only

Local independent dependencies: Node 24 / pnpm 10, `pnpm install --offline --frozen-lockfile --ignore-scripts`; current-schema `node scripts/prisma-schema.mjs generate` uses its existing credential-free compilation-only runner. Local ignored package outputs for contracts/sdk were built solely for type resolution. Next's installed use-client guide was read; this is an existing controlled client boundary.

```sh
pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/trade-recognition/trade-recognition.test.ts
pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/trade-recognition/tsconfig.json --noEmit
node --test apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-recognition apps/web/app/ai-itrade/_components/trade-workbench/recognition-* apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx --max-warnings=0
git diff --check
```

Tests use in-memory SQL/access/transaction rollback/model doubles and React static rendering. They prove parser and orchestration/UI contracts within that scope; they do **not** prove PostgreSQL SQL/FKs/triggers/locks, original live session/assignment/revocation/disable gates, original provider/queue/usage, real HTTP/CSRF, browser layout or report/download chain. Root performs formal verify:task, isolated database/HTTP success and denials, real provider, original-report source integration and 1440/390 page checks. No server/address was started in this candidate.
