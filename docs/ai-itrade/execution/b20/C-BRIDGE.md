# C root integration contract

Baseline `447e79a77c5a81137f956e7e89059e0aa9668ce4`. Candidate only; root owns composition, migrations, event vocabulary, runtime and acceptance.

## Providers and original owners

Register `MarketingPlanController`, `MarketingPlanService`, `ITRADE_MARKETING_PLAN_STORE` = `new MarketingPlanRepository()`, `ITRADE_MARKETING_PLAN_SOURCES` and `ITRADE_MARKETING_PLAN_MODEL`. Reuse existing `ITRADE_BUSINESS_ACCESS`; do not create another permission, audit, task, knowledge or execution owner. No module registration is included in C.

`MarketingPlanSourcePort` is exported from `apps/api/src/plugins/ai-itrade/marketing-plan/ports.ts`:

```ts
type PlanSourceContext = BusinessScope & {
  claims: ClientClaims; correlationId?: string;
};
read(scope: PlanSourceContext, selector: SourceSelector): Promise<ResolvedPlanSource>;
list(scope: PlanSourceContext, page: number, pageSize: number): Promise<MarketingPlanSourcePage>;
capabilities(scope: BusinessScope): Promise<{
  canOperate: boolean; canExport: boolean; canExecute: boolean;
}>;
```

The service captures the REAL original `request.clientClaims` (sub/sessionId/tokenVersion), checks it against the original client, and passes that captured identity to every read/list. It rejects identity mutation across all awaits. The bridge must pass this exact actor to the original knowledge owner in the same `scope.tx`, never manufacture claims or impersonate the document author. Root maps its original owner context's `visibility: "own"` as required by that owner.

Private reads must use the current active exact owner version through `AiKnowledgeApplicationOwner.readAuthorizedVersion` and current original knowledge query/manage grants. Shared reads must use the exact live approved publication through `ITradeKnowledgeOwnerBridge.publishedVersion` and original publication callbacks. A task assignment grants no private knowledge. Shared validity must depend on the publication's bound version, independently of private draft timestamps. Root's original query-only source metadata extension is the list authority; C does not implement a substitute ACL. The port must acquire the original source/publication/lifecycle locks needed to keep its authorization valid until the transaction commits.

Return exact saved content, recomputed `contentSha256`, saved author and real optional file/checksum/parser metadata. Return actual saved PDF `{page,start,end}` ranges for that exact document/version from the existing import owner; use `pages: []` for plain text. Do not infer pages or download another member's file as the author. The service independently checks content digest, selector identity, bounded page ranges and total 10000 UTF-16 input units. Output nullable metadata is explicit null; selector `publicationId` is omitted for private and required for shared. Original knowledge CUIDs remain original source IDs; no UUID aliases. A plan selects each document at most once, so observation `sourceId` unambiguously equals original `documentId`.

`capabilities` reads original grants in the same transaction: `canOperate` = enterprise operate, `canExport` = enterprise export, `canExecute` = original AI execute AND read grants. No role inference. This final third flag corrects the early two-flag draft so a view cannot advertise refresh when AI grants have been revoked; the API's three capability output fields are unchanged. The returned flags are advisory; every actual action still passes the original gate and source owners.

## Runtime

```ts
submit(context: MarketingModelContext, input: {
  idempotencyKey: string; input: {taskJson: string; sourcesJson: string};
}): Promise<MarketingPlanModelResult>;
read(context: MarketingModelContext, runId: string,
     input: MarketingPlanModelInput): Promise<MarketingPlanModelResult>;
// Original result: runId, traceId?, status, promptVersion, text?, errorCode?.
```

Use the existing original fixed-agent model service with business agent `itrade-marketing-plan-v1`, Prompt `itrade-marketing-plan/v1`, exact `MARKETING_PLAN_INSTRUCTIONS`, input fields `taskJson/sourcesJson`, and original output cap <=1500 tokens (`prompt.ts`). Permit serialized input overhead: taskJson <=4000 units and sourcesJson <=24000 units cover the already checked total 10000 source units plus JSON escaping and three titles/IDs. Root should validate this projection and total source bound again in its adapter. Do not reuse the copy-generation agent/Prompt or impose that agent's smaller input bounds.

Model observations use `{text,sourceId,sourceRevision,quote,occurrence}` with required integer occurrence 1..20. The server counts exact overlapping occurrences and constructs persisted/API `{text,sourceId,sourceRevision,quote,start,end}`. No model offset calculation. Wrong source/revision, missing quote, invalid occurrence, extra/duplicate keys and out-of-bounds content cannot create a successful version. Manual and stored versions are separately revalidated by exact `content.slice(start,end) === quote`. This verifies structure and literal evidence, not semantic entailment of arbitrary paraphrases.

`submit` must preserve the ORIGINAL durable idempotency lookup/recovery, including timeout before a Run acknowledgement. C's durable request identity includes original project/enterprise/workspace/task/member/requestKey; its separate binding digest includes exact task revision/digest and every source identity/revision/publication/digest/metadata plus Prompt. Same key with different bindings is 409; same input sends exactly the same original model idempotency key. Once a Run is bound, refresh only calls original `read`. Map original `MODEL_OUTCOME_UNKNOWN` without resubmission: C keeps the business request running with `outcomeUncertain: true`, no successful result. Root's original read/reconcile/Run/Trace/budget remains authoritative. No C queue, provider call, SecretRef, usage ledger or cost owner exists.

Successful results require an original Run and Trace. Failed/invalid output stores only a safe failure code and original binding; no raw error/model payload is exposed. Permission/rate/expiry/conflict errors preserve HTTP status with redacted messages. Network I/O occurs after the prepare request+audit transaction commits. Every post-run binding/result write reauthorizes the exact task AND ALL sources under a new original gate transaction.

## Shared changes owned by root

Review/adapt `marketing-plan/schema-proposal.sql`; no SQL was executed by C. It contains real request/version tables, source/task bindings, original Run/Trace FKs, immutable binding/history triggers, contiguous CAS versions and a deferred head/history check. Sources remain metadata references, not a copied content authority. DB constraints and runtime checks require original successful Run/Trace for successful versions. Root alone adds Prisma models/migration and validates in its isolated test DB.

Extend the original fixed `marketing-task` events:

| Event suffix | Original action | HTTP |
| --- | --- | --- |
| plan-sources, plan-list, plan-read | view | GET |
| plan-submit, plan-refresh, plan-settle, plan-version-save | operate | POST |
| plan-export | export | GET |

Require original AI execute/read for plan-submit/refresh/settle, preserve original plugin lifecycle checks, and add POST audit-method recognition for those four POST events. Add any desired safe plan error codes to the existing exception filter allowlist; otherwise its original envelope maps them to `VERSION_CONFLICT`/`SCOPE_REQUIRED`/`HOST_UNAVAILABLE`, preserving status and CID. No custom exception envelope is introduced.

## D wire contract

Actual prefix `/api/client/plugins/ai-itrade/marketing-tasks/:recordId/plans`. All responses retain the original API success/error envelopes and CID. POSTs use original browser origin/CSRF checks; responses are private/no-store.

| Method and suffix | Body/query | Result inside original envelope |
| --- | --- | --- |
| GET `/sources` | enterpriseId, page, pageSize | MarketingPlanSourcePage |
| GET `/` | enterpriseId, page, pageSize | MarketingPlanPage |
| POST `/` | enterpriseId, expectedSourceRevision, sources, requestKey | MarketingPlanDetail |
| GET `/:planId` | enterpriseId | MarketingPlanDetail |
| POST `/:planId/refresh` | enterpriseId | MarketingPlanDetail |
| POST `/:planId/versions` | enterpriseId, expectedRevision, content | MarketingPlanDetail |
| GET `/:planId/versions/:revision/export` | enterpriseId | `{format,exportedAt,plan,version}` JSON attachment |

`types.ts` is the DTO authority. Lists use `{items,total,page,pageSize}`, detail uses `{plan,versions}` descending by revision; `planId`, `sourceRevision` (task revision), `sourceIsCurrent`, source bindings, status/resultRevision, Run/Trace/Prompt, nullable failure, outcomeUncertain, ISO dates and current `canRefresh/canEdit/canExport` capabilities are explicit. Production projections are exported in `serializer.ts`; actual serialized simulation fixtures and submit/save samples in `contract-sample.ts`. These files do not import runtime Nest code into the serializer. Plans remain independent from copy generation, campaign, publication, task step and approval.

Every list item, history, detail and export rechecks the original task and every bound source. A source denial fails the page/read/export without returning derived bytes. A changed current task leaves authorized historical plans readable with `sourceIsCurrent: false`; refresh/edit are 409. Export returns nothing to the controller until original success audit commits, then sets its download header. Root/D must use the existing guarded download, enterprise fence and stale/cancellation handling.
