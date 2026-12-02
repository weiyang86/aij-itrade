# IT-B23-B RAG知识检索与数据湖仓门户

Portal composition over the original knowledge owners at `844e37664f6b07e97098935a62abb9c4f9120227`. No new routes, menu registration, host, API, authentication, import/repair logic, model execution or storage.

## Frozen exports

Import `RagKnowledgePortal`, `LakehouseWorkspace` and their props from `./index`. The signatures are in `types.ts` and match the dispatch.

`RagKnowledgePortal` takes authorized `enterprise`, opaque `sessionKey`, and the original `questionView`, `catalogView`, `indexView`. Root supplies the actual `IndexedKnowledgeQuestionsPanel` for question/history/citations, the original catalog/enterprise-knowledge tree for documents, and `KnowledgeIndexPanel` for lexical search/indexing. The three tabs are 知识问答 / 资料目录 / 分块索引. Only the initial question owner mounts immediately; other owners mount on first visit and stay mounted when hidden. Switching tabs does not submit a question, recreate the owner, or refresh it. New paid generation stays an explicit action in the original question child.

`LakehouseWorkspace` takes the original `IndustryCatalogApi`, `KnowledgeIndexApi`, permissions and original owner slots. APIs should have stable host-owned identities. It requests catalog `list(enterpriseId, page, {}, signal)` only for `view && manage` and index `indexes(enterpriseId, page, 20, signal)` only for `view && query`. A refresh runs at most these two list reads in sequence. Detail is an explicit original `detail` read for a currently loaded batch ID. No directory, source body, search, build, import or correction API is called by this workbench.

Root supplies an actual `IndustryCatalogPanel` as `catalogView` (with its original enable gate and original `onCorrectionRow` wiring). The catalog tab opens this owner, including the existing import form, list and source reader. Selected batch/row identifiers are shown above it; the original catalog still controls its own batch selection.

For the direct failed-row shortcut, pass `correctionsView` as a **direct original element** with its normal `rowId` prop, e.g. `<CatalogCorrectionsPanel {...originalProps} rowId={rootSelectedRowId} />`. The portal clones only that selector to the clicked, server-returned invalid row; the component, API, identity, permissions, enable gate, CAS, editable input and retry behavior remain original. A changed root `rowId` takes precedence over the shortcut. A generic/fragment slot remains renderable but cannot receive a row selector; in that case the shortcut opens the original catalog for root's established correction flow. No correction capability is invented when the slot is absent.

Root's `onOpenRag`, `onOpenLakehouse` and `onOpenIndex(indexId)` must open the actual owners. In particular root must honor the index ID or explicitly leave the callback absent. Portal actions are navigation only.

## Scope and lifecycle

- Change `sessionKey` on trusted identity/session/role/access changes. It is a lifecycle key, never a token. An enterprise/session key change unmounts all retained slots. Lakehouse also keys on the four permission flags.
- Null enterprise, empty session or denied view mounts no original child. Late reads are aborted/discarded. 401/403 clears metadata and unmounts the slots; original host fence/denial handling remains authoritative. Ordinary read failures preserve previously loaded metadata and mounted child inputs.
- Pagehide/document hiding clears private metadata and closes the retained slot tree until explicit reload. Original children retain their own privacy behavior.
- Parent should mount one active portal for a route, rather than mounting both portals hidden with duplicate original owner trees. Retention is local to each portal, not a second owner registry.
- Server `total`, `page`, `pageSize` remain exact. Row sums explicitly describe only this loaded batch page. Original import status is historical; repaired progress is re-read in the correction owner.
- The lineage joins only private `documentId + sourceRevision + contentDigest` against each saved row's `documentId + revision + checksum`. Shared publication bindings are never inferred. An absent match means no match on this index page. It does not imply the source has never been indexed.
- The diagram is the bounded loaded data lifecycle. It makes no claim about vector/embedding retrieval, warehouse tables, global quality rates or affected-business counts.

## Sources and checks

Targeted design source: `docs/ai-itrade/baseline/AI-iTrade-Brain.html` `ragView` (7555) and `lakeView` (7875), including existing blue hero/console rules around 2245/2402. Inherited typography, navy `#101f36`, border `#27435e`, cyan `#91e8ff`, ink `#122a46`, muted `#526882` and white data panels retain the baseline direction. The actual version-reference graph is the main visual element; CSS collapses it to a vertical layout below 640px. No fonts, packages or image assets are added.

Original types/APIs and validators are imported from `industry-catalog`, `knowledge-index` and `catalog-corrections`. The `enterprise-knowledge` and `indexed-knowledge-questions` public contracts were also checked. Original index state (`building/ready/failed`), nulls, saved revisions, digest, page contracts and bounded error/CID fields are reused rather than redefined.

Run dependency-free controller/lineage checks with Node 24:

```sh
node --experimental-strip-types --test apps/web/app/ai-itrade/_components/knowledge-portal/knowledge-portal.test.mjs
```

Optionally set `B23_PRODUCER_SAMPLE` to the coordinator's captured JSON with `sourceSha`, `serverProduced` and `catalog` to validate the real catalog serializer sample too. Without it that one source-evidence check is explicitly skipped. Lifecycle tests use controlled synthetic responses only; they are not HTTP/product evidence.

With this worktree's own dependencies available, also run `portal-render.test.mjs`, targeted `tsc -p .../tsconfig.json`, ESLint and root's real integration/page checks. The render test resolves only local dependencies and explicitly skips when absent. No source repository or parent-worktree dependency fallback is allowed.
