# IT-B8-H 原贸易报告AI来源快照与历史兼容

- Writer H / Linear865-193 / Run `run_ea85fb033593` / Task `task_00ab431228e2` / Dispatch `ctx_b1146eebeeca`。
- 注册工作区 `ITRADE-B8-REPORT-AI-SOURCE`，起点 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`；来源 A 已 STOP 候选 `024b508` 的 recognition-output / service / schema-proposal。
- 复用原 TradeReports Service/Table/Controller、BusinessAccess、AuditLog 和原授权 JSON export。POST DTO、路径、权限、文件名不变；没有已接受 AI 来源仍创建 v1，绝不更新旧行。

## 冻结合同与 root 最小迁移建议

新快照 `formatVersion=2`，标题 `人工复核报告 / 含AI识别来源，未进行风险分析`；沿用原 enterprise/source/createdBy/createdAt，新增 recognition：`{id,runId,traceId,promptVersion,sourceRevision,reviewedRevision,appliesToSelectedRevision,suggestion,review}`。suggestion 严格投影 `{documentType,summary,fields:[{id,label,value,quote,occurrence,start,end}]}`；review 独立 `{documentType,summary,fields:[{id,label,value}]}`。选择当前 project/enterprise/record 下 `reviewedRevision<=请求sourceRevision` 的最近已接受来源，相等才为 applies=true；后续人工版本明确历史关联，未接受/解析失败不作为已复核来源。

原锁顺序 scoped_record → document 保留，事务内读取指定持久版本与来源；SQL 验证原识别 Run/Trace、原文版本和复核版本引用，不接收客户端 snapshot/识别 ID。v1 键顺序、标题、格式、文件名和序列化保持；v2 仅新快照使用，未知版本/非法来源失败。

root 串行新增迁移（Worker 未执行 SQL/DB），精确 SQL 仅保存在 [原报告 README](../../../../apps/api/src/plugins/ai-itrade/trade-reports/README.md)：原 CHECK 由仅允许 1 改为允许 1、2。

不修改唯一键 `(record_id,source_revision,format_version)`、不可变 trigger 或任何历史行；root 应核对实际 constraint 名称。真实 B7 已保存 v1 导出 hash 兼容由 root 复验，Worker 只做端口/SQL 替身和 React 目标验证。

实际前端状态文件是 `reports-model.ts`（无 reports-state.ts）；为避免越出给定文件列表，新增允许的 `reports-state.ts` 接续原状态实现（与原文件相比只增加 v1/v2 内容校验），Panel 与本次目标测试使用新入口。原 model 未修改且已无产品调用；原状态机的请求、等待/失败、401/403、generation、SideEffectFence 交付逻辑原样接续，未新建 API factory 或宿主装配。

## 实际 diff

| 文件（相对仓库） | 本次差异 |
| --- | --- |
| `apps/api/src/plugins/ai-itrade/trade-reports/{types.ts,trade-reports.service.ts}` | 原 owner 加 v2 联合类型、按存储版本投影、来源选择/归属校验与按版本幂等；v1 返回键顺序与 export 序列化保持 |
| 同目录 `recognition-source.ts`（新） | 从 A 的严格合同定向适配；模型原文 quote/occurrence/offset 与人工持久版本分别校验、固定白名单重建，不 spread 数据库对象 |
| 同目录 `trade-reports.test.ts` | 原 fixture 无 AI 返回空；按实际 formatVersion 分流；新增 v2/历史关联/最近来源/损坏最近来源/跨 scope/非法 JSON/双格式幂等及旧 v1 精确重构字节目标 |
| 同目录 `README.md` | 当前合同、来源校验边界与唯一 SQL 迁移建议 |
| `apps/web/app/ai-itrade/_components/trade-workbench/reports-types.ts` | v1/v2 快照与独立 suggestion/review 类型 |
| 同目录 `reports-state.ts`（新）、`reports-source.ts`（新） | 接续原状态机并在显示前校验格式/标题/来源；保留原等待、错误、失效和下载围栏行为 |
| 同目录 `trade-reports-panel.tsx` | 显示实际标题/版本、Run/Trace/Prompt/识别/复核版本、模型/人工差异和历史关联提示，React 安全文本、复用原局部样式 |
| 同目录 `trade-reports.test.mjs` | 接续原 v1 测试并新增 v2 来源、历史关联、非法响应、同源双格式和安全转义目标 |
| 本执行记录 | 本次合同、验证、边界与 STOP 交接 |

Controller、create DTO、原 API factory、原 TradeDocuments/recognition/model-execution、schema/migration/module/registry/锁/环境/公共路由/全局样式均未修改。无数据库或日志写入；只新增事务内 SELECT 与新报告原表 INSERT，保留原四个固定事件、原 Gate 与成功审计后交付字节的顺序。

## 验证结果

工作区独立执行 `pnpm install --offline --frozen-lockfile --ignore-scripts`；未共享 node_modules。新安装缺生成 Prisma Client 时首次 API strict 失败，随后只执行 `pnpm exec prisma generate --schema apps/api/prisma/schema.prisma` 生成本工作区客户端，不读取凭据或连接 DB；最初新增 API 用例误把 create 参数用于 list，18/19 失败，已修正为原 list 合同且未放宽 DTO。

| 命令 | 最终结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/trade-reports/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.test.ts` | PASS 20/20，SQL/事务/门禁端口替身 |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs` | PASS 18/18，异步 API 替身与 React SSR |
| `node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs` | PASS 49/49，含原文档/同身份未保存输入与下载围栏回归 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-reports/tsconfig.json` | PASS，原 API 局部 strict |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json` | PASS，原工作台局部 strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-reports apps/web/app/ai-itrade/_components/trade-workbench/reports-types.ts apps/web/app/ai-itrade/_components/trade-workbench/reports-state.ts apps/web/app/ai-itrade/_components/trade-workbench/reports-source.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-reports-panel.tsx apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs --max-warnings=0` | PASS，定向 lint |
| `git diff --check` | PASS |

本基线没有 IT-B8-H 的 `verify:task` 注册，Worker 禁写 registry；旧 B7 正式任务含 DB/HTTP，未冒用或运行。由 root 集成后登记并执行正式验证；本候选提交仅表示上述目标通过，不等于正式接收。Git 有继承的 AppleDouble `._pack-*.idx` non-monotonic index 告警，status/diff/提交读取可用；未触碰公共 Git pack。

## 未测、人工验收与下一依赖

未执行真实 DB、HTTP、模型、外发、1440/390 页面、重型构建或真实 B7 旧报告 hash 复验；没有启动访问地址。前端沿用现有样式，长 ID 与双端布局由 root 在真实页面复核。无本卡实现阻塞；当前状态为候选目标通过、正式验证与 OWNER_CHECK_PENDING。

root 集成顺序：A 的识别表/人工接受实现与已部署 44 迁移 → 本 README 建议的 report CHECK 最小放宽 → 本 H 候选 → 正式 `verify:task` 与 G 真实 HTTP。root 用原 B7 已存报告导出比对原 hash；新建文本识别并人工改值后保存复核版本，创建 v2 并核对 suggestion 保留模型值、review 保留人工值、Run/Trace/Prompt 对应原 owner；后续人工版本创建报告须标历史关联，旧人工版本仍 v1；同版本重复创建复用原 ID，列表/详情/export 不误读双格式。再验证跨企业/项目/认领、401/403、非法 payload 和审计失败零字节，以及报告/文档切换后的迟到下载拒绝。

## Writer 交接

正式本地提交标题：`IT-B8-H 原贸易报告AI来源快照与历史兼容`；候选 SHA 由最终 worker_done 给出，提交只含上述允许范围。**STOP：本候选提交后 H 停止写入，交 root 精确集成；不 push，不改正式队列/registry，不接续其他卡。**
