# IT-B20-D original-workbench adapter

Only `apps/web/app/ai-itrade/_components/marketing-plan/**` is frontend-owned by D. Root owns the existing host, original plan-step slot, routing/menu, task types/persistence, permissions, registry, backend and live acceptance. No new page, shell, model chain or download implementation was added.

## Exact exports and props

```ts
import { MarketingPlanPanel, createMarketingPlanApi } from "../_components/marketing-plan";
import type { MarketingPlanApi, MarketingPlanPanelProps, PlanRights, PlanExport } from "../_components/marketing-plan";

type MarketingPlanPanelProps = {
  api: MarketingPlanApi | null;
  sessionKey: string;
  enterprise: (MarketingEnterprise & { canExport: boolean }) | null;
  task: SavedMarketingTask | null;
  rights: {
    canView: boolean;
    canOperate: boolean;
    canExport: boolean;
    canExecute: boolean;
    canReadRun: boolean;
  };
  sourceDirty: boolean;
  sourceBusy?: boolean;
  readOnly?: boolean;
};
```

`MarketingEnterprise` and `SavedMarketingTask` are the original business frontend types. There is no replacement task owner. Required rights are fail-closed, including execute and Run read; root maps original marketing view/operate/export and original AI execute/read grants. Server `capabilities.canRefresh/canEdit/canExport` further restrict each action; they never grant a missing host right. Viewing a saved version needs no model permission. Readonly users may independently export if both original export grants and current server capability allow it.

Memoize `createMarketingPlanApi(originalClientApi, sameOriginalSideEffectFence, synchronousOriginalJsonBlobSink, originalAccessDenied)` in the original Client host. Its `/client/...` prefix relies on the SDK base already ending in `/api`. `deliverExport` exists only when the real sink is supplied; without it, export is disabled. D consumes the unchanged original fence receipt immediately before the synchronous sink. Pass a low-level original guarded Blob/download sink after its fence check, not another callback that tries to consume the same receipt twice. Do not put an async gap or another permission fetch between this check and Blob delivery. The existing `SideEffectFence.deliver`/original Blob download path remains the download owner; D never creates object URLs, anchors, a second downloader or an export from editor text. The baseline has no separately exported function literally named `guardedBlob`; root supplies its original shared download primitive at this adapter boundary.

The adapter forwards AbortSignal and original SDK errors; the original success/error envelopes and server CID behavior remain unchanged. Cancellation and old-session 401/403 cannot call the current session's denial handler. A genuine current 401/403 uses the original denial callback. Current 401/403/defensive 404 clear no-longer-authorized derived content; network/validation failures, explicit cancel and 409 retain current selection/editor. No `.env`, credentials, storage or browser persistence is read by D.

## Precise placement in the original plan step

In `marketing-workbench/marketing-tasks-panel.tsx`, extend the existing root integration props with `plan?: {api: MarketingPlanApi | null; rights: PlanRights}`. Pass this through `MarketingTasksSession` and `MarketingTasksView`. Root then supplies the controlled panel as the original `MarketingWorkbench` **step 2 content slot**, replacing that step's unavailable `VersionContent` placeholder. Preserve the existing header, step navigation, task persistence and source task owner. Do not append a detached panel below copy generation, create a route, or add a menu entry. Root should also update the existing step-2 unavailable-service copy and old dummy version affordances to describe the now-connected plan service.

```tsx
<MarketingPlanPanel
  api={plan?.api ?? null}
  rights={plan?.rights ?? {
    canView: false, canOperate: false, canExport: false,
    canExecute: false, canReadRun: false,
  }}
  sessionKey={sessionKey ?? ""}
  enterprise={enterprise}
  task={task}
  sourceDirty={state.dirty}
  sourceBusy={!!state.pending || !!state.pendingSelection}
  readOnly={readOnly}
/>
```

Here `task` must be `state.task` scoped to the selected enterprise, the real saved task currently owned by the original task controller. Never synthesize a saved task from `state.draft`, `state.selectedRevision`, a restored historical editor or URL hints. `sourceDirty` includes changed input/step: save the task before generation/manual plan save. Replacing the actual saved task revision, identity/session, enterprise or rights unmounts the old interaction owner and clears local state. Keep `sessionKey` coupled to the actual member/session/revalidation generation; the key is only a UI fence, never server authorization.

`sourceCandidates` is part of `MarketingPlanApi`, using C's actual task-scoped `GET plans/sources` page. No separate knowledge permission or source-content owner is created. Selection preserves exact kind/document/revision/publication and rejects duplicate original documents. Refreshing/paging candidates does not silently upgrade a selected source version. C rechecks all source bindings and the total 10000 UTF-16 input bound; D does not have or estimate source bodies.

## Contract and validation

Wire types follow C's `marketing-plan/types.ts`, strict DTOs, production `serializer.ts` and `contract-sample.ts`, read-only from C. Prefix `/api/client/plugins/ai-itrade/marketing-tasks/:recordId/plans`; all pages are `{items,total,page,pageSize}` with pageSize 20. Manual save is **POST `:planId/versions` with `expectedRevision`**, not copy generation's PATCH/result contract. Version arrays are descending and contiguous. Export is JSON `{format:'ai-itrade-marketing-plan/v1',exportedAt,plan,version}` for the selected saved revision only.

Facts show immutable original quote, source version and UTF-16 `[start,end)` plus intersecting source pages when available. Only the fact's human wording is editable; source evidence is preserved. Other four sections are independently editable, at most three 300-unit strings each. Empty edits remain local, disable save, and are never posted as valid content. JSONB object-key order does not affect content equality. Save/export also compare immutable binding/version data, so a response for another source version cannot replace or download the selected saved version.

Load/history/source selection never submit, refresh an original Run, save, export or call a model. An ambiguous submit locks exact source selection and retries the same body/requestKey; no automatic retry or new paid request occurs. `queued/running`, failure and `outcomeUncertain` display actual producer values; refresh uses C's original-request reconciliation endpoint. Loaded old versions remain readonly and loading is never a save. Human review is explicitly not publication approval.

Root integration test command (uses the actual integrated local producer by default):

```sh
node --test apps/web/app/ai-itrade/_components/marketing-plan/contract.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/marketing-plan/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-plan --max-warnings=0
```

Root remains responsible for original native-page 1440/390 rendering, actual keyboard/focus behavior, real HTTP/CSRF/permission/CID rejection checks, source denial, one budgeted paid plan generation, immutable persisted save/history and a real guarded download. D's SSR/CSS/transport unit checks do not constitute those live checks.
