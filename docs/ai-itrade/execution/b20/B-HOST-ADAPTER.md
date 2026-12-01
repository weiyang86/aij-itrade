# IT-B20-B host adapter

Exports from `apps/web/app/ai-itrade/_components/knowledge-index/index.ts`:

```tsx
const knowledgeIndexApi = useMemo(
  () => createKnowledgeIndexApi(clientApi, fence, accessDenied),
  [fence, accessDenied],
);

<KnowledgeIndexPanel
  api={knowledgeIndexApi}
  enterprise={enterprise && { id: enterprise.id, name: enterprise.name }}
  sessionKey={context.host.sessionKey!}
  permissions={{
    view: enterprise.rights.view,
    operate: enterprise.rights.operate,
    manage: context.host.permissions.includes("workspace.knowledge.manage"),
    query: context.host.permissions.includes("workspace.knowledge.query"),
  }}
/>
```

This is an exact insertion example for the existing `BusinessWorkspaceHost` variables, not a patch to the shared host. Root owns placement in the existing knowledge page/source flow, imports, navigation and any registry. Supply the ORIGINAL real `sessionKey`, authorized enterprise and rights; never a fixed preview identity. Keep the original host fence activation/invalidation and access-denied callback. Root's current host already uses this pattern for `createPdfKnowledgeApi`.

Panel admission: view AND query. Source listing uses `purpose=manage` only when view/query/operate/manage are all true, otherwise `purpose=query`. Query-only actors keep shared source/search/detail access. Build additionally respects current visible index `capabilities.rebuild`; the server still authorizes every request. `api` is optional only to show an explicit unavailable state when root has not wired it. No upload, independent shell, navigation callback or download sink is introduced.

The SDK base is `/api`; adapter path is `/client/plugins/ai-itrade/knowledge-index` (one `/api` only). Exact API methods are `sources`, `indexes`, `build`, `read`, `chunks`, `search`, `source`; all GET methods use enterprise selector, no-store, the original signal/cookies/envelope. All lists retain the actual producer `items,total,page,pageSize`, with independent real server pagination at 20/page.

Root post-A handoff contract repairs consumed:

- `GET sources` item is `SelectableSourceSummary = SourceSummary & { latestIndexVersion: number | null }`, REQUIRED, explicit null. The server first authorizes the exact current source, then exposes latest attempt CAS metadata. Build uses this field directly, including after original source revision changes. Old private indexes correctly remain hidden; their absence never implies null CAS.
- Saved PDF page ranges require actual `parserVersion`. File ID/checksum are paired nullable, independently qualified; valid shared text/pages may have both null. No file qualification is inferred from shared source authorization. UI supports page/paragraph positions in this case, and creates no download action or URL.

The selector/version and build request snapshot lock while an uncertain request is retained. Retrying preserves requestKey, expectedIndexVersion and the original selector. `building` stays building; `failed` stays failed. A 409 preserves query/input and original binding; the explicit “重新核对来源与版本” action discards that uncertain binding and refreshes sources/current attempt metadata. If the exact source/version remains present, its selection is retained with fresh CAS metadata; changed/unavailable versions require selection again. A new explicit submission is always required; no automatic new write is sent. A successful/failed confirmed attempt updates local selectable CAS metadata; source/index reauthorization is always server owned.

Identity/enterprise/rights change remounts the protected connected panel, aborts work and clears private data/input. API object change clears pending results and reloads using the new adapter. Page hide/hidden document clears private state and requires explicit reload. Cancel-wait aborts the UI wait and preserves an unknown build binding. Late success/401/403 cannot restore old source data or invalidate a newer identity.

Root completed the minimal ORIGINAL `ClientRequestFailure` extension to expose bounded `x-correlation-id` as `correlationId`, while original `clientApi` still cancels error bodies. B's formatter consumes that original property; it never manufactures a CID or parses arbitrary bodies. Contract tests execute root's current original correlation helper, exception filter and SDK, requiring the actual CID to survive into the UI error object. Root owns CORS header exposure and real browser verification. B does not duplicate the SDK extension in this child.

Root native acceptance: 1440 and 390 widths; Tab/Shift+Tab/Enter; source radio labels; modal Escape/focus return; empty/loaded/failure/read-only states; build success/failed/building; stale CAS and uncertain retry; all four collection page2s; current-source update; shared publication withdrawal; null file qualification with actual PDF pages; session+enterprise switch during slow source response. Run these in the native host with actual HTTP/permissions after integration. Component-only tests are not native host/DB acceptance.
