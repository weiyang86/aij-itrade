# IT-B35-B 活动线索与任务交接 · 候选执行记录

- Task `task_a7ef08bf733a` / Dispatch `ctx_ee10642c9b98` / Writer `term_726e82df-6205-4a28-a8af-2270a794f929`。
- 注册子 Worktree `/Users/lei/orca/workspaces/aij-itrade/b35-activities`，分支 `weiyang86/b35-activities`，起始 `db24d08285462be4e281662c16978fc4bd1af0f9`，起始工作区干净。2026-12-05 11:27 开始，约 12:05 收口（Asia/Shanghai），未接近 3 小时预算，无需拆卡。
- 状态：候选目标检查通过，根集成与真实验收待执行；不是正式 CODE_VERIFIED 或负责人接收。候选本地 SHA 在 STOP 与 worker_done 中回报。冻结根批次文件未写入；子基线未含该文件。

## 实际差异与复用

1. `CampaignsService` 增加同事务成功结果 ensure，复用原 Campaign/Version/Generation/ResultVersion/ScopedRecord；按同一 task/generation/resultRevision 返回已有活动，保留人工版本。新增明确 POST for-generation 支持旧成功结果；GET/list/preview 不写活动。初始内容来自已存成功结果，无模型调用或本地生成替身。
2. 原 `CampaignPublicationService/Controller` 增加 direct POST，固定 `reviewId=null,publicationMode=direct`，保持真实 publicSlug、不可变 source snapshot、当前版本检查、CAS、幂等请求、撤回、原公开访问与表单。旧 reviewed publish/read/withdraw 测试继续通过。公开访问只对 direct 分支检查发布者当前 publish+operate，不创建审核或伪造审核人；旧 reviewed 分支保留原审核条件。私有响应增加不可变源元组供根精确回填链接，匿名响应 allowlist 不变。
3. 原 `LeadsService/Controller` 增加手工录入，source=manual、publication/consent/consentAt=null、录入人为当前成员；公开提交 source=landing-form，保留真实 consent、原限流与去重。原 Lead 查询支持按 Campaign 筛选，继续原 ScopedRecord 当前 owner/assignment ACL；导出与跟进 CAS/Change/AuditLog 不替换。CSV 追加来源与录入人，保留公式中和。
4. 原 MarketingCollaboration 的 Controller/Service 承载 task handover；原 ScopedRecord 创建人保持，MarketingTask 责任字段使用独立 CAS，不变更内容 revision。目标限定当前有效、同企业同 workspace、已具 context.read+operate 的原成员；只向原 RecordAssignment 添加接任者并保留旧有效分派，原 AuditLog 保存及读取交接历史，无新权限账本。
5. Web 复用原 Shell、蓝色样式、ClientApi、CSRF/CID、SideEffectFence；活动列表进入单活动线索操作，来源 badge、手工表单与真实成员名，发布页只在明确 POST 成功后提供原 publicSlug 链接。客户流程移除审核步骤；旧审核 owner 仍保留。交接页分开显示创建人与当前负责人，选择成员后明确确认；409/未知结果保留选择并要求刷新。页面切换保留已打开内容编辑器，旧会话晚到响应被丢弃。

未修改根 Gate、主运行时、module、SDK、权限目录、导航 registry、schema、迁移、队列、锁文件或原 Foundation；没有另建客户库、活动/任务账本、通用后台或审核真值。全部来源是起始业务 SHA 已迁入的实现，具体接口/源路径与根装配点见 `B35-INTEGRATION.md`。SQL 只保存于本业务目录 `b35-additive-proposal.sql`，未执行。

## 验证命令与结果

本子 Worktree 使用独立本地 `pnpm install --frozen-lockfile --ignore-scripts`，无 node_modules/上传目录共享。运行 `node scripts/prisma-schema.mjs generate`，该仓库脚本仅编译 schema、使用端口 1 的占位 URL且不读 .env，不连接 DB。只编译本地 contracts/sdk/ui 包以生成其类型，不运行应用全量 build。

API 67/67 通过，0 skip：

```sh
pnpm --filter @aij/api exec node --test -r ts-node/register \
  src/plugins/ai-itrade/campaigns/campaigns.test.ts \
  src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts \
  src/plugins/ai-itrade/leads/leads.test.ts \
  src/plugins/ai-itrade/marketing-collaboration/collaboration.test.ts \
  src/plugins/ai-itrade/marketing-collaboration/task-handover.test.ts \
  src/plugins/ai-itrade/campaign-public-access.test.ts
```

Web 75/75 通过，0 skip（最终样式/loaded 状态收口后再跑新增工作流 7/7）：

```sh
node --test \
  apps/web/app/ai-itrade/_components/campaign-workbench/b35-workflows.test.mjs \
  apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs \
  apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs \
  apps/web/app/ai-itrade/_components/leads/leads.test.mjs \
  apps/web/app/ai-itrade/_components/marketing-collaboration/collaboration.test.mjs \
  apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs
```

API campaigns/campaign-publication/leads/marketing-collaboration 四个目录各自 tsconfig 的 `pnpm exec tsc -p <目录>/tsconfig.json --noEmit` 通过；Web campaign-workbench/campaign-publication/leads/marketing-collaboration 四个目录同样通过。完整 Web 类型探测只有共享 `communication-center/panel.tsx:78:481` 的 nullable publicationId consumer 待根适配，未跨范围修改或把完整门禁报为通过。

上述八个业务目录及本卡 `campaign-public-access.service/test`、`marketing-publication-stage.tsx`、`marketing-collaboration-host.tsx` 定向 `pnpm exec eslint … --max-warnings=0` 通过。`git diff --check` 通过。测试包含：direct/legacy 真值分支、原 session/tenant/parent 拒绝、CAS/并发冲突、原事务审计失败不返回成功、幂等回放不复活已撤回链接、手工来源不伪造公开授权、公开去重/限流与原导出防公式注入、责任与原创建人/私有结果隔离、真实 target grants SQL 和旧响应围栏。以上均为源代码/Controller/事务 port fixture 测试，不是数据库或真实 HTTP 成功证据。

`pnpm verify:task IT-057-B` 实际执行，退出 2：`Unknown task: IT-057-B`；本卡未获共享 registry 写权限，未虚构正式通过。证据目录 `.artifacts/verification/IT-057-B/run-DRO6H6`。根须登记后执行正式门禁。

## 静态 UI 检查

用本卡真实 React View + 原 CSS，在 `/tmp/itrade-b35-*-preview.html` 渲染明确标示“仅合成数据静态布局检查 · 无真实 API 会话”的桌面与 390px 静态视图，通过 Orca 自有浏览器检查。查看了发布预览、手工线索详情、交接确认；修正交接按钮为原蓝色主操作与正常尺寸。交接移动端 `innerWidth=scrollWidth=390`，无横向溢出。测试标签和主操作名称包含真实业务含义，普通流程不要求填写 UUID。该浏览器页已关闭，未启动 Web/API 服务。

静态截图临时路径（不提交图片或构建产物）：

- 发布桌面：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/87fea797-a4c0-40d7-a37a-6990555da745-screenshot.png`。
- 发布移动：同目录 `831dd9b9-ef07-4b37-ac49-f073fa87f304-screenshot.png`。
- 线索桌面：同目录 `8edb6dbc-ac95-4073-86a2-775f096ad171-screenshot.png`。
- 最终交接桌面/移动：同目录 `6505d38b-6aad-4fb2-9c2e-48758be79c1e-screenshot.png`、`25ece2d0-2863-46f7-b7e0-b5e4e61c6ab9-screenshot.png`。

## 限制、根依赖与人工验收

未读数据库、真实环境/密钥/上传或用户数据；未调用付费模型；未启动/停止根服务；未全量 build、push、deploy；没有报告运行中的产品地址。根需接收候选后串行完成 `B35-INTEGRATION.md` 中 Gate/EntryAudit/HTTP 映射、原成功结算挂点、原 module/class 注入、publish 权限目录与宿主布尔值、nullable Lead 父映射及通信 consumer、精确 SQL/Prisma、导航命名和正式 verify:task。

根完成装配后的真实人工/HTTP 验收顺序：

1. 用隔离合成企业已有成功结果显式 POST for-generation，重复调用与重放成功结算不重复活动；人工编辑活动后再次 ensure 不覆盖已编辑版本；GET 活动列表不写任何记录。
2. 在 A 预览核对原已保存 source tuple，经明确操作进入实际 Campaign 保存版本并直接发布；确认库中 direct/review=null、真实 slug 页面和表单可用。旧 reviewed 发布仍按真实批准快照工作；预览不产生 slug。缺 publish、operate、session、原父范围或跨企业均拒绝；改源/版本、撤回后旧链接失效。
3. 在选定活动手工录入与公开表单各收一条合成线索，验证手工 publication/consent/time=null、真实录入成员和 source badge；公开 consent/rate-limit/dedup 不变；只能查选中活动当前 ACL 范围。测试跟进旧版本 409、CSV 原 export 权和审计故障回滚。
4. 创建人或当前负责人（无 assign 也可，仍有 operate）选择同企业已有必要 grants 的成员确认交接，检查创建人/内容 revision/Run owner 不变、责任 CAS+RecordAssignment+AuditLog 同事务；并发交接只有一条成功。跨企业、失活/未验证、缺 operate 的目标、非负责人无 assign、过期 CAS、审计失败均拒绝且不留部分责任更新。旧创建人继续可见，已有有效分派保留。

Writer 将在候选提交后报告 STOP，交接后不再继续写本卡。root 的正式接收、负责人 OWNER_CHECK_PENDING 出口与发布节点由总控负责。

## 根正式接收

候选`63f27b0f40fa8f936afdcfc04c8347cac9d51297`明确STOP并回读clean后精确接收。原Gate/入口审计、nullable Lead父链、assign可信授权、原成功结果ensure挂点、Prisma及030000/040000迁移、Admin/通信wire和宿主完成最小适配。真实运行发现原advisory lock的queryRaw无法反序列化void，改为executeRaw并修正目标测试，从原成功文案Run结算恢复，没有新付费请求。正式`pnpm verify:task IT-057-B`已在根登记并PASS（`.artifacts/verification/IT-057-B/run-y6j2Ll`），候选阶段Unknown task的失败记录保留。真实direct发布/重放/撤回/新版本、公开与手工线索/跟进CSV、双向交接和无grant/跨范围/审计503回滚，以及实际1440/390页面通过。最终组合类型/lint/生产构建和M通过，范围、精确源码摘要、Git推送及部署限制见`docs/ai-itrade/execution/BATCH-20261205-B35.md`。CODE_VERIFIED / OWNER_CHECK_PENDING。
