# G19 后续实现规划

更新时间：2026-11-02（Asia/Shanghai）

规划基线：`dev` / `HEAD=origin/dev=d78cc404e78ad0dd90ebc8eebfc0bd2d502bea70` 是 NEXT-19B 开工时的历史基线。本文件最初记录候选范围；该批次后来获负责人授权并完成代码校验。工作区后续汇总提交/推送状态见下方执行对账和各卡执行记录。

## 当前执行对账（2026-11-02）

- NEXT-19B G19-05/AF-112、G19-06/AF-113、G19-07/AF-114 均为 `CODE_VERIFIED`；批次 `OWNER_CHECK_PENDING`。NEXT-19A 与 NEXT-19B 的统一负责人验收/接收均保持 `PENDING_UNIFIED_OWNER_CHECK`。
- AF-114 最终注册校验报告：`.artifacts/verification/AF-114/AF-114-final.json`；真实 DB/HTTP/离线 Provider 6/6，API/Web build、typecheck、lint、卡片 diff-check 均 exit 0。未做浏览器人工观察。后续工作区汇总提交 `82d93552e55d17b4eaee8576452fa13606eb9f77` 已推送并回读一致；不是三张卡的独立提交。
- 当前停止在 NEXT-19B；没有获批的后续 G19 卡。

## 已完成与当前状态

- **G19-00**：场景决策记录在 [G19-00](../execution/G19-00.md)。范围是企业知识问答、企业客户/终端用户、服务端认证 Workspace 隔离、DeepSeek 作为未来 Provider、`aij-ai-standard` 纳入范围。评测暂定 20 个合成样例，答案评分至少 90%、无依据问题拒答 100%、跨 Workspace 隔离 100%；10 元仅按首次评测累计上限的保守解释记录，生产预算周期未决定。
- **NEXT-19A / G19-01..04 / AF-108..111**：四卡均有真实注册校验、代码校验、标题提交和推送记录；`origin/dev` 已回读。AF-111 的 20 例合成评测为可回答 18/18、无依据拒答 2/2、跨 Workspace 引用泄漏 0。负责人统一验收仍为 `PENDING_UNIFIED_OWNER_CHECK`，不得由代码或 Git 状态推断已验收/接收。
- **NEXT-19B / G19-05..07 / AF-112..114**：三卡已按顺序完成代码校验；批次状态为 `OWNER_CHECK_PENDING`，负责人统一验收/接收仍为 `PENDING_UNIFIED_OWNER_CHECK`。证据见 [AF-112](../execution/AF-112.md)、[AF-113](../execution/AF-113.md)、[AF-114](../execution/AF-114.md)。没有后续 G19 批次授权；真实 DeepSeek/客户数据/付费接入及 Workspace 文件导入仍待负责人决策。

## 可复用 owner 与已存在能力

| 能力 | 当前唯一 owner / 证据 | 后续边界 |
| --- | --- | --- |
| 知识文档、检索、问题/答案 | `apps/api/src/plugins/aij-ai/**`；AF-108..111 | 不复制第二个 Knowledge Service 或问答结果表。 |
| Workspace、成员、认证与权限上下文 | `apps/api/src/client-workspaces/**`、`client-auth/**` | 只从服务端认证上下文取 Workspace；客户端不得自报租户身份。 |
| 持久任务、尝试、重试 | `apps/api/src/async-runtime/**` | 继续复用既有 `JobService`/`RuntimeRegistry`。 |
| Provider 凭据、Trace/Cost | SecretRef/SecretCenter、`AiExecutionTraceService` | 不将 secret 明文写入配置或日志；不建第二份成本账本。 |
| 客户端 Web API | `apps/web/app/components/client-api.mjs` 与既有 Workspace 页面 | 新页面只消费真实 API；按钮隐藏不能替代后端授权。 |
| 文件上传 | `apps/api/src/files/ClientFilesService` 与 `FileAsset` | 现有客户文件按成员归属且 `workspaceId=null`；不得直接当成 Workspace 知识源，需另行确定文件 owner/授权合同。 |

## NEXT-19B 已执行范围与验收摘要

编号冲突扫描在 2026-11-02 对当前队列分配表/历史、`taskExecutions`、`docs/execution`、验证注册表、提交标题和工作区可搜索文件执行后，映射为 AF-112、AF-113、AF-114；负责人随后明确授权该批。以下表格保留原范围与验收设计，不再表示候选或未授权。

| 顺序 | 候选卡 / AF | 估时 | 唯一 owner 与依赖 | 范围和可判定验收 |
| ---: | --- | ---: | --- | --- |
| 1 | **G19-05 / AF-112：知识文档更新、停用与审计 API（CODE_VERIFIED）** | 3–4h | API：`aij-ai`；复用 ClientWorkspace Guard/权限和 AuditLog。依赖 AF-108..111 `CODE_VERIFIED`；NEXT-19A 负责人验收继续待执行。 | 为同一 Workspace 文档提供受限更新、停用/恢复与分页状态查询；只允许管理权限。真实 PostgreSQL/HTTP 覆盖成功更新、无权限/匿名拒绝、跨 Workspace 不可枚举、并发旧版本冲突（若采用版本条件）、审计不含正文；停用后新检索/问答不得返回该文档或其引用。优先只用现有 `AiKnowledgeDocument` 字段，不预设 Schema 变更。 |
| 2 | **G19-06 / AF-113：客户 Workspace 知识库管理页（CODE_VERIFIED）** | 3–4h | Web 页面 owner：`apps/web/app/client/**`；只消费 AF-112 及 AF-108 API。依赖 AF-112 `CODE_VERIFIED`。 | 提供合成知识的创建/列表/编辑/停用/恢复操作；保持现有登录和 Workspace 选择语义。验证有效表单、加载/空状态、401/403、校验冲突与 API 失败反馈；运行受影响 Web 构建和真实 API 消费验证。页面不上传文件，不缓存跨 Workspace 内容。 |
| 3 | **G19-07 / AF-114：客户 Workspace 知识问答页（CODE_VERIFIED）** | 3–4h | Web 页面 owner：`apps/web/app/client/**`；问答能力继续归 `aij-ai`，认证继续归 ClientWorkspace。依赖 AF-110/111 `CODE_VERIFIED`；同一候选批按顺序执行。 | 使用真实 POST 提交与 GET 轮询；展示处理中、带引用答案、证据不足拒答、失败和重试提示。测试匿名/无权限拒绝、跨 Workspace 结果不可读、不得用请求体指定 Workspace；至少一个真实 HTTP/API consumer 路径，运行 Web build。只用测试专用离线 Provider 和合成知识。 |

**原估算：9–12 有效工程小时；每卡 3–4 小时。** NEXT-19B 已完成，三张卡均有真实注册校验和执行记录。卡片收尾时未作单卡提交；负责人随后授权汇总处理混合工作区，因此当前快照以一次汇总提交 `82d93552e55d17b4eaee8576452fa13606eb9f77` 推送。它不替代单卡提交，也不改变负责人验收状态。

## 未进入 NEXT-19B 的待决范围

1. **真实 DeepSeek Provider / live 评测**：AF-108..111 只有受测试门控的离线 Provider。开始外部请求前须由负责人确定输入/输出字段 allowlist、个人/敏感信息分类、脱敏与 Trace 规则、保留期、DeepSeek 数据处理授权、SecretRef 配置方式，以及 10 元预算周期/超额动作和 live 调用授权。未明确前不分配可执行 AF 卡、不连 Provider、不产生付费请求。
2. **Workspace 文件导入**：现有 `FileAsset` 上传把文件绑定到用户且 `workspaceId=null`。要将其作为知识源，先确定文件与 Workspace/知识文档的唯一归属、权限继承、删除和恢复语义、可解析格式及大小限制；否则不可直接复用或复制文件服务。
3. **发行**：纳入 `aij-ai-standard` 是产品范围决定，不是许可证、公开发布渠道或平台支持授权。

## NEXT-19B 历史启动 Prompt（已执行；不得重复启动）

```text
批准启动 NEXT-19B，仅执行 G19-05/AF-112、G19-06/AF-113、G19-07/AF-114，按本文件范围和依赖顺序逐卡执行。Codex 为唯一 Writer，不使用 Trea 复核。允许 NEXT-19A 负责人统一验收继续待执行并叠加开发，但不得标为已验收或已接收。

仅使用本库合成知识、隔离 test PostgreSQL、真实 loopback HTTP 和测试专用离线 Provider；不连接真实 DeepSeek、不发送真实客户数据、不产生付费请求、不引入文件上传。复用 aij-ai、ClientWorkspace、AsyncRuntime、SecretRef、AuditLog 和 AiExecutionTraceService 唯一 owner。

每卡开工先核对 dev/HEAD/origin/dev、工作区/普通索引、依赖、owner 和 AF 编号；保留全部继承差异。注册本卡真实测试文件、命令及前置条件，运行 verify:task、适用 lint/typecheck/Prisma/build，以及成功/拒绝路径。失败修复后完整重跑；每卡更新 docs/execution/AF-编号.md、CODING_QUEUE.json 和必要契约文档。记录命令退出码与断言，不推断负责人验收。

每卡不超过4有效工程小时，本批不超过3卡/12小时。通过后按仓库规则只提交可安全隔离的本卡差异，标题逐字使用队列任务名；本次 Prompt 不授权 push。若依赖/owner/安全边界不成立、超时或无法安全分离，保留成果并停止，不跳卡、不启动其他批次。
```

## 规划基线证据（记录于批次授权之前）

- 当前规划基线：`dev`，本地 HEAD 与 `origin/dev` 跟踪值为 `d78cc404e78ad0dd90ebc8eebfc0bd2d502bea70`；本机工作区保留约 1,914 条继承状态项。
- 普通 `.git/index` SHA-256：`31f3785d31ec6ff81c0b4785af2e8d33cc37a76880dc2f754419cb2a99caedb4`；本节点只读核对，未暂存、提交或推送。
- 冲突扫描未发现 AF-112..114、G19-05..07 的既有注册、执行记录、验证注册或提交标题。
- 上述记录描述规划阶段；NEXT-19B 后续执行结果以各卡执行报告为准。该批实际仅运行本库隔离 test PostgreSQL、loopback HTTP 和 test-only offline Provider；未调用真实 DeepSeek、客户数据或付费服务，未导入文件。

### 本节点核验结果

| 核验 | 结果 |
| --- | --- |
| 基线命令：`git branch --show-current`、HEAD/`origin/dev` 读取、`git status --short --untracked-files=all`、`.git/index` SHA、`git diff --check` | 全部 exit 0；开始状态 1,914 项，结束 1,915 项（本次新增本规划文件）；HEAD 与 `origin/dev` 均为上述 SHA；普通索引哈希不变。 |
| 编号扫描：工作区 `rg`、执行记录路径历史、Git 提交标题、HEAD 验证注册表 | 全部 exit 0；AF-112..114 和 G19-05..07 在登记前均无命中。 |
| `CODING_QUEUE.json` 解析与 Node 断言 | exit 0；确认候选映射/状态、NEXT-19A 负责人验收仍待执行、ownerAcceptanceRecords 哈希未变，候选没有伪建执行记录。 |
| 修改规划文档的本地 Markdown 引用检查 | exit 0；所有相对链接目标存在。 |
| `git diff --check`、`git diff --cached --check` | 均 exit 0；普通索引未修改。 |
| 业务测试、Prisma、数据库、HTTP、服务及 Provider 调用 | 未运行；本节点只做规划和队列状态整理。 |

一次仅供读取的临时队列摘要命令因假设 `formalTaskIdAssignments` 是数组而 exit 1；实际字段是对象。该命令未写文件；修正读取方式后，后续状态检查均 exit 0。
