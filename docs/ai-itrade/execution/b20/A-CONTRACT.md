# IT-B20-A frozen adapter and HTTP contract

Baseline 447e79a77c5a81137f956e7e89059e0aa9668ce4. Writer task_fc31e73401cc / ctx_915af0bfd4f7, registered ITRADE-B20-A. Only A allowed paths are written.

Production prefix `/api/client/plugins/ai-itrade/knowledge-index` (original convention).
GET `sources?enterpriseId&page&pageSize&purpose=query|manage` (default query).
POST `builds` accepts `{enterpriseId,source:{kind,documentId,sourceRevision,publicationId:null|string},requestKey,expectedIndexVersion:null|positiveInteger}`.
GET `indexes?enterpriseId&page&pageSize`; GET `indexes/:id?enterpriseId`; GET `indexes/:id/chunks?enterpriseId&page&pageSize`; GET `search?enterpriseId&query&page&pageSize`; GET `indexes/:id/chunks/:chunkId?enterpriseId`.
All lists, including search, return `{items,total,page,pageSize}` inside original success envelope. Default 1/20, max pageSize100. Query <=500 UTF16 units. Build returns IndexDetail plus idempotentReplay; status may be building/ready/failed, inspect failureCode. IndexDetail includes capabilities `{query:true,rebuild:boolean}`. Explicit null optional source metadata. New index/chunk IDs UUID; ORIGINAL document/member/file IDs retain original owner identifiers (existing documents use CUID). Index version positive monotonic per document+kind+publication binding, across source revisions. expectedIndexVersion CAS compares latest attempt, null means no attempt exists. Request key scoped to actual member+enterprise; changed fingerprint 409.

Exact exported TS shapes: `knowledge-index/types.ts`. Root bridge signature: `KnowledgeIndexSourcePort` in `ports.ts`, using ORIGINAL aij-ai KnowledgeOwnerContext and existing BusinessAccessPort. assertAccess/query + list(query) MUST work for query-only members. list(manage)/read(manage) build rights; canManage returns current permission boolean. All use same c.tx; read must hold original source/publication locks through caller transaction. Source summary title is exact version title; contentDigest SHA256 UTF8 exact saved content. pages are actual saved PDF ranges only, [] for non-PDF; no borrowed-author download.

Root must extend fixed BusinessAccess/entry-audit vocabulary: enterprise-knowledge.index-sources(view), index-build(operate), index-list(view), index-read(view), index-chunks(view), index-search(view), index-source(view). Service writes index metadata/chunks inside those SAME transactions; BusinessAccess success audit failure must roll back all derived writes. No shared routes/module/permissions/schema edits by Worker.

Serializer + runnable service fixtures will be exported from `knowledge-index/contract-sample.ts` before handoff. `projection.ts` is used by actual production service. Root owns module wiring/migration/actual HTTP acceptance; Worker does not claim them.
