# IT-B17-E 文件项目映射与导入约束修复

- Linear865-260；Run `run_ea85fb033593`；Task `task_6accecc0488d`；Dispatch `ctx_22cfcb50c1e1`。
- 唯一 Writer：本 Worker；注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B17-PDF-SCOPE-FIX`；分支 `weiyang86/ITRADE-B17-PDF-SCOPE-FIX`；root `term_71652d4e-7835-4244-aaee-a872807d0213`。
- 开写前实际 HEAD `a2cbb79cc172ebff418e3ecdb208d4d79c7db9c6`，工作区 clean；Orca 注册 baseRef 为本地 `a2cbb79`，未采用 origin/dev。
- 交付状态：**CANDIDATE_READY / STOP**，仅未提交精确 patch，不声称 CODE_VERIFIED、数据库通过、正式 Done 或负责人接收；不作正式卡片提交，不 push/PR/merge。root 验证后正式提交标题须完整采用本文标题。

## 差异与来源

仅新增 `apps/api/src/plugins/ai-itrade/trade-pdf-import/project-scope-fix.sql` 和本文。SQL 只有一个 `CREATE OR REPLACE FUNCTION public.ai_itrade_trade_pdf_import_guard()`，供 root 追加新迁移；不改已执行的第 63 项 `20261201070000_ai_itrade_trade_pdf_import`。本次未触碰实际 schema/migrations、原 owner、registry、锁文件、样式、env 或数据库。

来源均固定为上述 HEAD 的业务仓原实现：

| 来源 | 精确证据 |
| --- | --- |
| `apps/api/src/plugin-runtime/plugin-runtime-access.service.ts:13-23` | 原 owner 构造 `config.projectId + "-" + config.environment`，查询 code 相等、active/nondeleted ProjectProfile 及 active/nondeleted OrganizationProfile，返回项目 UUID。 |
| `apps/api/src/files/client-files.service.ts:13-14,64-81,94-95` | FileAsset 项目保存配置键 `config.projectId`；个人 owner、workspace/plugin 为空；未转成业务 UUID。 |
| `apps/api/src/plugins/ai-itrade/business-files.ts:13-22` | 原业务文件适配仍以配置项目键、当前 member owner/uploader 读取原 FileAsset。 |
| `apps/api/prisma/migrations/20261019000000_initial/migration.sql:202-234,455,566` | 只读核实原表列：project_profile 的 id/code/environment/status/deleted_at/organization_id、organization_profile 状态列、code 唯一索引和原组织 FK；未读取或改写 Prisma schema。 |
| `apps/api/prisma/migrations/20261201070000_ai_itrade_trade_pdf_import/migration.sql:32-60` | 原函数错误地以 `f.project_id=NEW.project_id` 比较两类键；原函数、不可变触发器与清空拒绝触发器是本建议的唯一基线。 |

SQL 通过 `p.id=r.project_id`，且原 `r.project_id=NEW.project_id`，定位原业务项目；要求 `p.code=(f.project_id || '-' || p.environment)`。environment 来自该原项目行，不取客户端输入，不拆 code 后缀，不硬编码 ai-itrade，不接受 UUID/配置键双路兜底，不另建映射真值。项目与组织均须 active/nondeleted，与原 runtime owner 的状态资格一致。

保留原 INSERT-only 及异常码、record/enterprise/workspace/member/synthetic 范围、个人文件 owner/uploader、空 workspace/plugin、active/nondeleted、PDF MIME、1..5242880 字节与 checksum 检查。精确版本仍为 `v.record_id=d.record_id AND v.revision=NEW.source_revision`；documentType、非空字符串 text 与 6000 UTF-8 字节限制原样保留。所有原 FK、唯一幂等键、parser/page/checksum 等表级 CHECK 与原 trigger 均不改变；`CREATE OR REPLACE` 保持现有 trigger 对同一函数的绑定。未新增身份、授权、文件、审计或版本 owner。

## 静态自查与限制

| 检查 | 结果 |
| --- | --- |
| 原函数与建议函数逐行差异 | 仅 CREATE 改为 CREATE OR REPLACE、增加项目/组织原表 JOIN、替换错误项目相等条件并增加原 owner 的 active/nondeleted 资格；其余函数内容一致。 |
| 反向还原一致性检查（`python3 -c` / pathlib、difflib、re、subprocess） | exit 0 / PASS：撤去两条 JOIN、精确还原项目条件与 CREATE 关键字后，与原函数逐字相等；仅一个函数、无表/trigger/破坏性 DDL、无后缀拆分/映射兜底函数。此为源码一致性检查，不是数据库语义测试。 |
| `git status --porcelain --untracked-files=all` | exit 0；严格等于两个指定新增文件，没有继承差异或其他写入。 |
| 逐文件 `git diff --no-index --check /dev/null <path>` 及 Python 行尾检查 | PASS：两个新增文件均无空白错误，stdout/stderr 为空；diff 返回 1 仅表示新文件有差异。 |
| 离线 PostgreSQL parser | 本机 Python 无 pglast/pg_query；未安装依赖，未宣称原生 SQL 语法/执行通过。 |
| Git 基线读取 | HEAD/status/remote 均可读取；Git 报共享对象目录既有 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` non-monotonic index stderr，未修复或改写该共享文件；普通 diff 也会报告该 stderr，最终 patch 摘要以 Python 标准 unified diff 生成，避免混入 stderr。 |

SQL 文件 SHA-256：`48ecf8c0aa06026ea9b5a1a282bc6ea662c0ec728a965d789bd84d4a02b82387`；这是文件摘要，不是候选提交 SHA。两个文件的最终精确 patch 摘要交由 worker_done 报告；本分支 HEAD 保持起始 SHA。

**NOT_RUN**：SQL/数据库连接、migrate deploy/重复 deploy、真实上传/导入/重放/列表、HTTP、权限/会话撤权、事务回滚、模型、正式 `verify:task`、全仓 lint/type/build。仅 SQL 建议与文档，无 TypeScript 运行代码改动；没有访问 private/artifacts、凭据或 `.env`，没有启动服务，没有可声明已运行的访问地址。源码自查未发现本次允许范围之外需要新增修复的具体缺陷。

## root 接收与验收

root 在收到本 Writer 明确 STOP 后精确接收两个新增文件；独占追加新迁移并执行已核验隔离库目标保护，不改原 63 迁移。root 必须完成实际部署及重复部署、真实上传 PDF 后 preview/commit/重放/列表成功，并验证源准确版本与原文件仍为唯一真值。

拒绝矩阵至少包括：其他配置项目键文件、环境与 code 拼接不符的项目、inactive/deleted 项目或组织、跨 enterprise/workspace/member、异 uploader、非个人/带 workspace/plugin 的文件、inactive/deleted 文件、非 PDF、0/超 5MiB、checksum 不符、错误 sourceRevision/documentType、空/超 6000 字节版本正文；原 UPDATE/DELETE/TRUNCATE 不可变拒绝继续有效。HTTP 仍须以原认证/会话/权限/文件 owner 验证，SQL 通过不能代替这些原入口检查；仅合成 SQL 夹具不等于真实上传成功。

故障注入确认 metadata、原 trade 三表、原 FileAsset 与业务审计保持原同事务回滚；确认幂等重放不增加原记录或元数据。回滚演练由 root 控制：以新迁移保存本基线旧函数体及 `CREATE OR REPLACE` 恢复方案，不移除原表、FK、数据或 trigger；旧函数会恢复已知合法导入拒绝，不能把它称为功能修复。完成正式 verify、执行记录与队列后才由 root 提交完整正式标题；本候选不能解除真实集成依赖或自行标 Done。

Writer 交接：发送 worker_done 后 **STOP / released**，不再写入、不续跑、不修改正式队列；最终差异与文件摘要由 worker_done 附带，未编造候选 Git SHA。
