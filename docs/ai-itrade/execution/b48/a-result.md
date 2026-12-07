# IT-070-A — IT-B48 业务资料授权导出

状态：候选代码验证通过；本 Worker 交回后 STOP，等待 root 集成及真实验收，不代表负责人接收。

## 身份与边界

- Worktree：`/Users/lei/orca/workspaces/aij-itrade/b48-export`，分支 `weiyang86/b48-export`。
- Orca Workspace：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b48-export`。
- Task：`task_5d822a346685`；Dispatch：`ctx_0d2e9c62d3a2`；Run：`run_589b05caed99`。
- 精确起始及合同来源 SHA：`cf14729dc0edb2cc92d1c44d894f23d9841a1c48`，开工工作区干净。
- 候选提交标题逐字为 `IT-B48 业务资料授权导出`；实际候选 SHA 随唯一 `worker_done` 交接记录回报，可在该候选执行 `git rev-parse HEAD` 核对。本文件属于该提交，避免填写无法自引用的提交哈希。
- Dispatch 创建于 `2026-12-07 11:51:49 UTC`；本地实施与验证约 14 分钟，最终实耗随交接回报。
- 仅新增 `scripts/ai-itrade/migration/export.mjs`、`export.test.mjs` 与本文件；未改 format、registry、队列、锁文件、schema、应用或 Foundation。

## 实际实现

纯适配器 `exportBusiness({client,context,selection,sourceSha,onProgress})` 返回 source、五类 records、assets、completeness，由同一 format owner 的 `makeBundle` 在首个读请求前校验来源，并在返回前校验整个包。只使用 Node builtins 和本工作区已有依赖，无额外依赖。

source 完全取 root 提供的已认证 context；要求 view 与 export 同时为 true，synthetic 分类保留服务端值。每个请求仍由原 API 独立鉴权。固定 `/client/plugins/ai-itrade` 相对读路径，所有 ID 编码、查询经 URLSearchParams 编码，没有 SQL、调用者指定下载 URL 或新增端点。

| 范围 | 原 owner 读取与导出行为 |
| --- | --- |
| 营销当前 | 营销任务全分页；逐项调用 `marketing-tasks/:id/export`，不以 view 详情绕过 export 权限；保留 draft 和原步骤 |
| 营销历史 | tasks versions、plans 详情及每个已保存版本的原 export、marketing-generation 详情及每个版本的原 export、plan-generations 的原绑定详情；两套读取同一 result owner 时交叉核对 |
| 活动与线索 | 原 campaigns/leads 全分页后仅归档所选营销任务的对象；活动版本全分页；线索 changes 必须覆盖从 1 到当前 revision 的全部历史 |
| 贸易当前 | trade-documents 当前 draft、原步骤、sourceMode；文件模式经 `:id/file` 原导出授权下载并校验元数据/字节 |
| 贸易历史 | 文档版本、recognitions、analyses 与 reviews 分页/逐版本核对、reports 详情；可读 Word 下载为 archive 资产 |
| 企业知识 | 原 documents 含 active/inactive 全分页，原 versions 获取真实当前 revision 并核对标题/正文/状态/来源；选择历史时逐版本回读归档 |
| 行业资料 | 原 batches 全分页，逐批读取所有 rows，核对行数及状态计数，经 sources/:rowId 读取准确 SAVED_VERSION/校验和；invalid/duplicate/partial_failed 原状态保留在批次归档 |
| 综合分析 | analysis-decisions 全分页/详情；succeeded/empty 可下载原 Word，其余状态保留原 DTO，不刷新或生成结果 |

分页固定 20 项，逐页检查 page/pageSize/total、精确项数和唯一 ID。单集合最多 10000 项、最多 500 页；总输出最多 10000 条、5000 个资产；读请求最多 50000 次，累计原 DTO 及资产分别设 128MiB 防护，再遵守 format 的完整包/正文/文件限制。任何超限、缺页、重复或不连续版本整体拒绝，不返回部分结果。

每个被读取的原集合页、当前 export/详情、历史版本和绑定均保存内容摘要，结束前逐请求重新读取并核对完整 DTO；唯一忽略原 export 临时生成的顶层 exportedAt。版本/updatedAt、正文、集合或权限改变均拒绝。非原子跨接口快照，正常使用应停止源资料编辑后导出；最终复核后发生的新修改不属于已导出的快照。

所有业务正文/标题/源 ID/版本/失败状态及 null 值保留在可移植字段或 snapshot。归档使用带类别的稳定 sourceId，snapshot 保留原 sourceId 与明确 sourceNote。原 reader 无 revision 的不可变保存对象使用包内 sourceRevision=1 并在 completeness 注明；没有猜测模型结果。排除原账号 owner/actor/member 等身份元数据、Run/Trace/模型/成本/额度元数据及 capabilities/idempotencyKey；业务联系人、邮箱、电话、备注和正文保留。遇到秘密键拒绝，未记录凭据或响应正文，断言错误仅暴露安全错误码。onProgress 只包含 category/done/total。

文件使用 format.assetKey，按完整 sha256 + originalName + MIME 去重，不只按 hash 去重；校验 canonical base64、长度、hash、安全 basename 与原文件元数据，DOCX 要求原 Word MIME。文件下载或校验失败拒绝整个导出。

## 选择语义及原 reader 限制

- 显式 ID/batchId 不在原可见集合即拒绝；空数组明确不选择该类。includeHistory/includeFiles/includeDecisions 必须为布尔值。
- includeFiles=false 时不请求任何文件。文件型贸易文档仅保留 `trade-file-draft` 归档，不能创建缺少原文件的可恢复 trade 记录；原手工 draft、sourceMode、文件描述仍完整归档，completeness 注明此选择。
- 原 campaign client reader 只暴露可读草稿，本工具按原 reader 范围归档并明确注明；不读取数据库补充其他状态。
- 原 lead detail 固定 LIMIT 100；revision 超过返回历史窗口或出现缺口时拒绝，不能声称历史完整。
- 行业 invalid 行原 reader 只返回状态、摘要与错误码，完整保留其可读 DTO；不猜测未暴露的无效原输入。已保存版本失效、失权或不可读时原样拒绝。
- queued/running/failed/unknown/null 结果保留原状态、空结果及 sourceNote；不调用 refresh/generate/query、模型或 publish，不激活旧活动链接。

## 验证与修复

全部为本工作区注入 client 的目标测试；不是实际数据库或 HTTP 验收。

| 命令 | 结果 |
| --- | --- |
| `node --test scripts/ai-itrade/migration/export.test.mjs` | 21 项导出测试通过（最终与 format 联合运行） |
| `node --test scripts/ai-itrade/migration/format.test.mjs scripts/ai-itrade/migration/export.test.mjs` | 28/28 通过，含 makeBundle/validateBundle 与既有加密合同测试 |
| `node_modules/.bin/eslint scripts/ai-itrade/migration/export.mjs scripts/ai-itrade/migration/export.test.mjs --max-warnings=0` | 通过，无警告 |
| `git diff --check` / 提交前 staged 差异检查 | 通过 |

覆盖：跨 3 页全量及显式选择、显式缺失拒绝、view/export 双授权、原 marketing export 403、结束前权限撤销、混合企业/workspace/classification、正文不变 revision 的并发变动、集合变动、缺页/重复/超限、版本截断、文件字节/hash/name/MIME/长度/base64 失败、完整 key 去重、历史 failed/unknown/null/queued/running 归档、知识/行业源拒绝、禁止 AI/写请求和进度字段隐私。首轮有一处测试归档数量预期写为 15，实际完整图为 17；修正预期后通过。实现自查补充了 export 与 detail 版本交叉核对、错误诊断去除私人正文、原 DOCX MIME 检查。

## 影响与交接

无 DB/HTTP/browser 写入，无真实 HTTP 调用或数据库操作，无凭据读取/复制，无模型调用，无应用端口启动，无页面/路由/权限/schema/运行配置变更；没有真实访问地址可供本卡声称已运行。目标服务端在 root 真实导出时仍由原 GET/export owner 执行其正常授权与审计。

未执行正式 `verify:task`、受保护本机真实导出/导入、CLI 或云端验收：这些是 root 的 IT-070-M/集成范围。未运行生产 build，未 push。root 接收候选 SHA 后精确集成三文件，注册/执行正式门禁，再用真实登录与 enterprise-context 提供 client/context，完成真实成功/拒绝/变更及原文件核验；本 Worker 不接续数据库或发布节点。

本卡无实现阻塞，候选验证通过；真实权限、部署/插件装配和实时数据一致性仍以 root 本机验收为准。候选提交完成后 STOP 写入，唯一 Writer 交回 root。

## Root 接收差异

已接收明确 STOP 的候选 `c36dcc35fcd867180fc3651cfddca21e061dd9bb`，只集成授权三路径。正式 `pnpm verify:task IT-070-A` 通过，证据 `.artifacts/verification/IT-070-A/run-7ifxsI/report.json`。注册/队列由 root 串行更新，真实 HTTP/迁移实包仍归 IT-070-M；无应用或数据库修改。I-A 为 `task_9688d7d63d43`，正常推送后回读远端 SHA 才完成。

## 实包重跑反馈后的定向增量

本节是首候选之后的独立修复记录，不改写上述首轮证据。Root 报告首候选已集成、正式验证并 push，但真实导出首条营销时出现 `EXPORT_SOURCE_CHANGED`；本 Worker 没有将首轮注入 client 测试视为真实通过。

- 新 Task：`task_96a6eb9274c8`；Dispatch：`ctx_50a3a1a844c8`，创建于 `2026-12-07 12:17:05 UTC`。
- 原注册 worktree/分支不变，开工干净，实际本地基线与首候选 SHA 为 `c36dcc35fcd867180fc3651cfddca21e061dd9bb`。没有切换、重置或同步 root 的分支。
- 增量仍仅修改 export、export.test 与本文件，提交标题仍逐字为 `IT-B48 业务资料授权导出`。最终增量候选 SHA 和实际实耗通过本次唯一 worker_done 回报；本节随同该提交。

源码因果：`20261127120000_ai_itrade_enterprise_ownership/migration.sql` 中 scoped_record.created_at 为 `TIMESTAMP(3)`（无时区）；marketing-tasks.service 的 list 使用 `jsonb_agg` 读取该字段，再经 `new Date(string).toISOString()` 按 API Node 进程本地时区解析。原 export.task 通过直接查询得到 Prisma Date，再经同一 serializer 输出 UTC。task.updated_at 则由营销专属表的 TIMESTAMPTZ 提供。Root 实测同一记录只有 createdAt 表示不同，revision/draft/updatedAt 等相同。

本次只为营销任务顶层 createdAt 的初次跨 reader 比较增加专用兼容：两侧必须各自是有效 canonical ISO 时间，其余所有字段继续完全相等；不猜测 API 进程时区，不把 list 的本地解析时间重新换算成源真值。包内记录、snapshot 和 marketing-versions 公共时间都继续取原 export.task。若出现这种 reader 差异，completeness.notes 明确说明创建时间来源与 reader 表示限制。

原 get()/reads 内容摘要及最终复核循环没有修改。list 全部字段（包括原 createdAt）、export 全部字段（除原有临时 exportedAt）均按各自 reader 的第一次读值完整摘要后复读。任一 reader 的时间即使只变 1 毫秒，也不能用上述跨 reader 兼容通过末尾复核；revision、updatedAt、正文、归属和集合变化同样继续拒绝。

| 已定向核对的 summary → detail owner | 时间证据与处理 |
| --- | --- |
| 营销当前 | 唯一上述 jsonb_agg + scoped_record 无时区 createdAt 组合；仅此顶层字段采用 reader 独立真值 |
| 贸易当前 | list/read 均直接读取 Prisma Date 并用同一 dto.toISOString，保持全字段相等 |
| 营销 plans | list 先查询 ID 再逐项 store.read，detail 同一路径；保持全字段相等 |
| marketing-generation / plan-generations | jsonb list 与 detail 的 g.created_at/updated_at 为 TIMESTAMPTZ，JSON 带时区；保持全字段相等 |
| campaigns / leads | list 虽经 jsonb，但原迁移的 created/updated/consent_at 均带时区；保持全字段相等 |
| trade recognitions / analyses / reports | list 与详情直接读取 Date，经原 serializer；保持全字段相等 |
| enterprise knowledge / versions | list/read/version 均直接 Date，经原 owner.toISOString；保持全字段相等 |
| industry catalog | batch.created_at 为 timestamptz，原 list/detail 同一 summary；保持全字段相等 |
| analysis decisions | list 只聚合 ID，然后与 detail 同样逐项 row/read；保持全字段相等 |

验证：`node --test scripts/ai-itrade/migration/format.test.mjs scripts/ai-itrade/migration/export.test.mjs` 为 32/32（25 个导出测试、7 个 format 测试）；原窄 ESLint 无警告，差异检查通过。新增回归使用真实 SQL/Node reader 形状的 Asia/Shanghai zone-free 时间解析结果，证明 canonical 时间入包、完整 reader 均重新读取、营销其他字段拒绝、最终 list/export 时间/版本/正文变化拒绝，以及上述其他 owner 的 createdAt 差异仍严格拒绝。新增测试首轮暴露旧 fixture 的 tradeDraft 引用污染；改为每个 harness 独立 structuredClone 后全部通过，未修改产品 trade 行为。

Root 补充的真实取源证据仅记为 root 报告：48 条知识读取正常，旧行业 sources/:rowId 的 `404 FILE_UNAVAILABLE` 按合同拒绝正确；root 将显式选择最近 9 个三行业 batch 并记录选择限制。本次不跳过、不兜底旧行业源，也未扩大到其他 owner 逻辑。

本次同样无 live HTTP、DB、browser、模型调用、应用/format/权限/schema 修改或 push。只交增量候选；提交后 STOP 写入，由 root 精确集成并重跑受保护真实导出、导入与正式门禁。

Root 精确接收增量 `2f9f1c3f3ba1d0ea61e27e5a2110810ef566c4e7`，报告追加冲突按保留双方独立证据解决，未覆盖历史。正式 IT-070-A `run-aVeA0j` PASS（32/32）；正常原名提交，I-A 修复集成 `task_0fbbe3991176` 在推送/回读后完成，真实实包重跑另记 M。
## 线索原变更语义修正增量

本节覆盖此前记录中“线索变更必须包含 revision 1”以及“lead revision 超过 100 必然超窗”的错误判断；其他 owner 的版本校验语义不变。Root 报告已 commit/push 上次修复（集成 SHA 前缀 `d7f89b33`），此次真实含历史导出在 lead detail 误报 `EXPORT_HISTORY_INCOMPLETE`；另行完成的资料包、HTTP 40 项及断点恢复真实 PASS 属于 root 证据，本 Worker 没有执行这些真实操作。

- Task：`task_f915e5472606`；Dispatch：`ctx_6d96675f6215`，创建于 `2026-12-07 12:29:32 UTC`。
- 原注册 worktree/分支不变，开工干净，本地准确增量基线 `2f9f1c3f3ba1d0ea61e27e5a2110810ef566c4e7`。本次仅在原三路径内修改，候选以精确原名提交，实际 SHA 与实耗随本次唯一 worker_done 回报。

定向源码证据为原 `leads.service.ts`：createManual 只创建 lead（revision 1），不写 lead_change；update 才以 `expectedRevision + 1` 写入 change；detail 按 revision DESC 读取最近 100 条。原 reader 的完整变更序列因此应为 **2..currentRevision**，共 **currentRevision - 1** 条，不是 1..currentRevision。原 owner 未提供初始 revision 1 的不可变快照，工具不能补造旧 status/note 或把当前 lead 冒充初始快照。

实现增加仅用于线索的 `leadChangesComplete`：revision 1 接受空数组；revision 2 接受唯一 change 2；一般情形检查长度、唯一 revision 与每个 2..currentRevision 项，最多 100 条。revision 101 的 100 条完整变更允许；revision 102 及以上即使收到最近 100 条也明确拒绝，不放宽历史窗口。其他 owner 继续使用原 versionsComplete。归档 sourceNote 和包 completeness.notes 均明确只包含更新版本、原始初始快照未由原 reader 提供且没有重建。

原完整 DTO 摘要、原 lead summary/detail 比较及末尾复读完全保留。缺口、重复、非法 revision 1、未来 revision、窗口截断，以及末尾 detail.change 正文/时间/revision、lead 正文/revision 和 list 变化仍拒绝。测试 fixture 同步到原 owner 形状：revision 2 只包含 change 2；超窗案例从错误的 revision 101 改为 revision 102。

验证命令：`node --test scripts/ai-itrade/migration/format.test.mjs scripts/ai-itrade/migration/export.test.mjs`，35/35（28 个 export、7 个 format）；`node_modules/.bin/eslint scripts/ai-itrade/migration/export.mjs scripts/ai-itrade/migration/export.test.mjs --max-warnings=0` 无警告，`git diff --check` 与提交前 staged 检查通过。新增三组原形状/100 边界/拒绝及末尾变化回归，首轮即通过，无隐藏失败。

无 App、format、registry、schema、DB、live HTTP、browser、模型或运行配置改动，未 push。提交后 STOP 写入，root 接收增量候选并重跑默认含历史的真实导出与正式门禁；没有把缺失历史降级为完整成功。

Root 接收 STOP 增量 `8074a35fb496874a4d1d0ef6b331c2f668055673`，追加报告冲突继续保留双方证据；IT-070-A 正式 `run-H4esIa` PASS（35/35）。I-A 线索合同集成为 `task_cbaddad99342`，按原名正常提交推送并回读后完成；实际含历史导出结果归 M，未改原业务 owner。
