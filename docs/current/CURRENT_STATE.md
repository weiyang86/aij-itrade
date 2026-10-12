# 当前状态与 F01 交接

日期：2026-10-12（Asia/Shanghai）。当前任务：**F01 后端装配与工程骨架**，实现、构建与构建产物运行验证完成；dev watch 稳定性、浏览器视觉验收仍有缺口，带限制交给 Trea 和负责人检查。F02 尚未开始。

下方第 1–5 节保留 F00 的历史核对与交接证据；当前执行与 Git/运行状态以第 6 节 F01 记录为准。负责人本次确认 F00 已验收并交接，Codex 按现有路线只完成 F01，没有重建路线或执行全库扫描。

## 1. 写入前 Git 核对

| 检查 | 新库 aij-foundation | 只读来源 qingqi-ai-consultant |
| --- | --- | --- |
| 路径 | `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation` | `/Users/lei/Documents/余总合作/轻启AI/qingqi-ai-consultant` |
| 当前分支 | main | dev |
| HEAD | `00f0ae9e466d6c17e8fca680a59bdc95a3a02c95`（Initial commit） | `cd8d006ffd3f2830dd0bdb4e62d0288e059dd9eb` |
| origin | `git@github.com:weiyang86/aij-foundation.git` | `git@github.com:weiyang86/qingqi-ai-consultant.git` |
| upstream | 无 | `git@github.com:weiyang86/qingqi-ai.git` |
| 本地跟踪状态 | main 跟踪 origin/main；本地与跟踪 HEAD 一致；无 dev | dev 跟踪 origin/dev；本地与跟踪 HEAD 一致 |
| 初始未提交修改 | 无受跟踪文件修改；有 `._.git`、`._.gitignore`、`._README.md` 未跟踪 | `git status --short` 无输出，干净 |
| 其他分支 | 本地只有 main；origin/HEAD→main | 本地 main `87aef08` 相对本地 origin/main 落后 62；其他旧分支与另一 worktree 仅记录，不操作 |

没有 fetch/pull，也没有核对网络最新引用；上述为本地实际状态。既有修改/分支不删除、不切换、不隐藏。本次未创建 dev；负责人检查 F00 后决定其建立与接收方式。下一代码任务不得直接在 main 进行。

新库存在 Git 警告：`error: non-monotonic index .git/objects/pack/._pack-3be25b306583b4d070d11ff48565d4d47188f2db.idx`。该旁文件首字节 `0005160700020000` 符合 AppleDouble 元数据格式；HEAD/status/remote 仍可读取，但 F00 没有证明 pack 整体健康，也没有删除/移动 `.git` 中任何文件。`.gitignore` 的 `._*` 只过滤工作区噪声，不能修复 `.git/objects` 中的此问题。负责人在后续 Git 节点前检查此元数据与仓库完整性；本任务保留现场。

## 2. F00 实际完成

- 新写 AGENTS / README / PROJECT_BRIEF，明确独立产品、main/dev、One Issue / One Writer、负责人 Git 节点与 Trea 交接。
- 当前架构记录真实耦合、目标边界与数据 owner；迁出清单按 M01–M25 定义来源、依赖、owner、目标、方式、验收。
- 定向读取后端 AppModule/PluginRuntime、Admin/AI、Auth/ClientAuth、Workspace/Context、后台系统入口和页面、Prisma Schema/Seed/migrations、9 个底座/系统包及分发脚本。
- 生成 834 文件的元数据清单、224 模型 owner 清单（96 候选、128 保留/待核对）、89 份历史 SQL 迁移参考及 Git/完整性快照；没有复制源实现内容。
- 拆出半天至一天任务：先核心真实启动，再通用运行时/组织，再实际包与系统插件；每项独立验收后停止写入。
- 重新编写无真实凭据 `.env.example`；约定独立开发/测试库及四端口、Token/Cookie/存储隔离；扩充 `.gitignore` 防止环境/运行产物和 macOS 元数据误入。
- 新增 `scripts/f00-source-audit.py`，只读来源，只有源 HEAD/全部受跟踪内容/index/工作区与 F00 基线一致时，才重建本库 `docs/generated/` 的元数据。

## 3. 已验证与未验证

| 验证 | 结果 / 限制 |
| --- | --- |
| 两仓库 branch/HEAD/remote/status | 写入前已读；来源 status 干净，target 无应用改动；详细快照见 F00_AUDIT |
| 源仓库保留 | 1,014 个受跟踪文件 SHA-256 聚合摘要、Git index SHA-256、HEAD、分支和未跟踪状态与 F00 初始基线一致；本次未写源文件 |
| 静态清单覆盖 | 834 文件、224 model、89 migration.sql；各行具备迁出字段；字面量相对 import 指向源路径可解析；不证明 runtime/DI 闭合 |
| 本机端口 | lsof 对 3655/3656/55432/55433 无监听；审计 loopback TCP probe 也不可连接；只代表当时预检 |
| 文档/模板/工具 | 相对文档链接、CSV 字段/路径/hash/模型覆盖、Python 语法、git diff whitespace、环境/运行数据禁入范围已本地核对 |
| 应用 lint/build/tests | 不适用：新库没有 package.json、应用源码或依赖；没有借原库通过结果伪称新库可运行 |
| Prisma / migration / seed | 未执行；新库尚无 Schema/数据库；未连接或更改原库数据库 |
| Web/API / 容器 / 包 | 未启动、未创建、未 pack/publish；预定地址当前没有本任务服务 |
| Git 提交/推送/发布 | 未 git add/commit/push/merge/tag；未改 remote、分支或远端 Issue/PR |

源摘要算法：按原始 UTF-8 路径排序，对每个 `git ls-files -z` 文件合入 `path + NUL + SHA256(content)` 后再求 SHA-256。F00 初始受跟踪内容摘要为 `628140f4b8ae85ccd69be2429431d89b3a6b3091d45b752be99df87ac1a1b955`，index 摘要为 `af313d5da18ca523d856d3cf16881043d379ff505d3d7cfb34bbcb5cb3e07d59`。忽略的 node_modules、真实环境与运行目录没有复制或操作；哈希验证只覆盖受跟踪内容/index 与工作区状态，不声称审计了全部忽略数据。

## 4. 本地验证命令

在新库执行只读来源审计（会更新**新库** generated 元数据，Review 期间须先获得 Writer 交接）：

```bash
python3 scripts/f00-source-audit.py --source '/Users/lei/Documents/余总合作/轻启AI/qingqi-ai-consultant'
git --no-optional-locks diff --check
git --no-optional-locks status --short --branch
git --no-optional-locks diff --stat
```

语法验证使用 Python `ast.parse`，不生成 __pycache__。交付核对另以 CSV 解析检查全部 source path/hash、必填列、唯一行和 Schema 模型全集；用 Markdown 链接解析检查本地文档可达；用 `git check-ignore --no-index` 核对真实 env/运行数据忽略、example 与 migration 定义可保留。各结果属于 F00 文档/审计质量验证，不是应用测试。

## 5. 未实现、检查与交接

尚未实现：dev 分支、可运行工程/接口/页面/Schema/Seed/数据库/容器、代码/包迁入、任何正式投递/支付/AI 接入、完整包依赖与发布许可核定、原产品改用新包。目标路径是计划；不能把清单或环境模板当作已迁入代码。

本次数据库/接口/页面/权限/运行日志变更均为无；只有文档与审计工具。预定 Web `http://localhost:3655`、API `http://localhost:3656/api` **尚未运行**。

人工检查顺序：

1. Trea 只读检查 F00 diff、README 导航、架构与清单，重点核对 Admin/AI/Workspace/Schema/Seed 混合边界与包的真实实现缺口。
2. 负责人核对两产品职责、数据 owner、独立端口/库、许可证来源、dev 准备与 Git 元数据问题。
3. 负责人决定 F00 的暂存/提交/推送节点与 dev；需要修订时重新指定一个 Writer，不能让 Trea 和 Codex 并写。
4. 下一候选仅 F01；在 F00 接收和 Writer/分支准备完成前，不启动下一任务，不改原库。

**交接状态：F00 本地未暂存、未提交；Codex 完成验证后停止写入，Writer 交还负责人。Trea 和负责人检查后再决定下一步。**

## 6. F01 后端装配与工程骨架

### 6.1 前置与写入基线

- 任务来自原 ROADMAP 第一项，前置为 F00 检查完成与负责人准备 dev；本次用户明确确认验收、交接并授权进入实际迁出，开始时确实为 dev。
- 实际 HEAD 为 `00f0ae9e466d6c17e8fca680a59bdc95a3a02c95`，origin 仍为 `git@github.com:weiyang86/aij-foundation.git`；status 仍有 F00 的 .gitignore/README 修改与其余文档/脚本未跟踪，与“已提交”表述不同。本次保留这些已验收内容，没有代做 F00 Git 节点或把 HEAD 写成不存在的提交。
- Writer 由用户本次指派为 Codex。已查看的 Codex 聊天中只有本聊天在此目录活动；Git index/HEAD/dev 锁不存在，进程检查未发现 Trae 主进程。此检查不是持续监控，Trea/人工修正仍须在本次停止写入后交接。
- 原库路径从 README/清单读取，仍为 `/Users/lei/Documents/余总合作/轻启AI/qingqi-ai-consultant`；来源 dev HEAD 和本项选定的 15 个文件 hash 与 F00 清单一致，index/status 未变。只定向读取 M01/M04/M11 所需来源及两个通用响应/关联 ID interceptor，没有重扫 834 文件清单或 Prisma 模型。
- 新库 AppleDouble pack index 警告仍存在；未操作 .git 中该文件，未 reset/clean/stash/fetch/改 remote/切分支。

### 6.2 实际修改与边界

| 范围 | 实际实现 |
| --- | --- |
| 根工程 | private package、pnpm workspace/新锁文件、Node 24/pnpm 10 engines、必要 lint/typecheck/test/build/dev scripts、ExFAT 的 hoisted/copy .npmrc |
| API 工程 | private @aij/api、严格 TS/Nest 配置，正确 dist/main.js；只装配 Config、空 PluginRuntime 和 Health；不装配 Prisma/Auth/Admin/Runtime/AI/业务 |
| 后端入口 | /api、CORS、ValidationPipe、rawBody、关联 ID、统一成功响应，服务标识 aij-foundation-api；health scope=process、database=not-configured |
| 插件边界 | 编译 allowlist 确实为空；未知/未迁入 Module 拒绝；ENABLED_PLUGINS 非空时真实启动器拒绝启动，不将 descriptor 当作已迁入功能 |
| 环境与进程 | Node parseEnv 只读新库根 .env，进程环境优先；3655/3656 与 loopback URL/proxy 校验；占用端口时失败退出，不停止其他服务 |
| Web 工程 | private @aij/web、Next/React/TS 配置、最小动态工程入口；每次请求实时读取新 API health；API 不可用时显示不可用，不合成成功状态 |
| 目标测试 | 7 项配置/隔离/启动保护 + 2 项真实 Nest 装配/HTTP 测试；没有数据库 fixture、mock 成功输出或原业务测试脚本 |
| 文档 | 仅更新 README、当前架构/路线状态/本状态、本地环境、来源记录；AGENTS、F00 清单/审计快照/CSV/原审计脚本保留 |

模型/Seed/数据库变化：无。新增 API 只有 GET `/api/health`；新增 Web 路由只有 `/` 工程入口。没有登录、权限点、业务写接口或操作日志能力迁入；CorrelationInterceptor 提供请求关联 ID，不能把它称为业务审计已经完成。没有复制源环境文件、node_modules、.git、运行记录或上传字节。

### 6.3 实际验证结果

| 命令 / 检查 | 结果 |
| --- | --- |
| `CI=true pnpm install --frozen-lockfile --network-concurrency=4 --child-concurrency=1 --reporter=append-only` | 成功安装自己的 3 个 workspace 项目/锁文件；使用公共 pnpm 缓存复制到新库，无原目录链接；此前 worker uv_cwd/registry 超时已记录，最终安装 exit 0 |
| `pnpm lint` | exit 0，0 warnings；CommonJS helper 的 require 仅在 .cjs 范围允许，API/Web TS 规则保留 |
| `pnpm typecheck` | API（含 test 配置）与 Web 都通过 |
| `pnpm test` | 7 个环境/启动保护测试 + 2 个 API 测试，共 9 通过、0 失败；真实 Nest listen/fetch/CORS/correlation/未迁路由 404；测试临时进程已关闭，无数据库连接 |
| `pnpm build` | Nest build 和 Next.js 16.2.6 webpack production build 成功；Next 根路由为动态渲染；不使用打印 contract passed 的 starter |
| `pnpm dev` | 首次 Web/API 启动、Nest watch 编译与 HTTP 成功；后续在外置盘出现 scandir/tsconfig ENOENT、mkdir EACCES 并退出，dev 持续运行未通过；重新读取源码文件正常，原因未定位，不归结为源码已经丢失 |
| HTTP 验收 | `/api/health` HTTP 200 与真实 AIJ 标识；Web `/` HTTP 200，服务端 HTML 包含“已连接 AIJ API”和新 API 地址 |
| 占用端口保护 | 在 API 已运行时再次调用真实 API launcher，exit 非 0 且报告 port 3656 occupied；现有 API 未停止 |
| 原库保护 | 选定源文件 hash、源 dev/HEAD、index SHA-256、干净 status 保留；原 PG 15435 Docker listener PID 78510 与新库启动前一致，只读检查、未连接/重启 |
| 本项未使用的数据库端口 | 55432/55433 无监听；未创建新库数据库或容器 |
| 浏览器视觉验收 | 未完成：CUA 无法核验管理员安全策略，拒绝打开 localhost；未绕过限制。实际 HTTP 和服务端渲染验证与视觉验收分开记录 |
| `pnpm start:api` / `pnpm start:web` | 从本库 dist/.next 构建产物实际启动；两个 HTTP 200，Web 实时读取新 API 成功；当前保留这两个本地进程，不称为生产部署 |

pnpm 有 @nestjs/core、sharp、unrs-resolver postinstall 被忽略的提示；当前实际安装、lint/build/运行通过，仅说明本次使用的功能可用，不替未来 native/图像等特性背书。

### 6.4 访问地址、人工验收与下一依赖

首次 dev PID 70443/70452 已随 watch 失败退出。当前保留本库构建产物进程：Web PID **74878**（pnpm start:web）、API PID **74851**（pnpm start:api）。PID 仅本次快照，负责人操作前需复核目录和进程归属。当前访问：

- Web：`http://localhost:3655`
- API process health：`http://localhost:3656/api/health`

人工验收：

1. 打开 Web，确认页面属于 AIJ，显示“已连接 AIJ API”、实时检查时间和空插件；不显示轻企导航、登录或虚构管理功能。
2. 直接打开 health，确认 success=true、service=aij-foundation-api、scope=process、database=not-configured、enabledPlugins=[]。浏览器视觉检查由 Trea/负责人完成。
3. 查阅 F01 来源表、原有 F00 文件保留情况和新锁文件；复核新目录实际安装与无业务 Module/Prisma 依赖。
4. 按需在新库运行 lint/typecheck/test/build。当前构建产物占用端口，不能同时起 dev；停止只操作本库启动的进程，不按端口杀原工程。复核外置盘/长驻 watch 的读取权限或文件系统状态，dev 稳定性未关闭，不能作为通过项。
5. 检查 F00 Git 状态差异与仍在的 AppleDouble metadata 问题，由负责人决定接收 F01 与 Git 节点，Codex 不自行修复或提交。

未完成验收：dev watch 持续运行、浏览器视觉检查。没有修复磁盘、改变系统权限或移动工程。未实现：F02 数据库/Schema/migration、F03 Auth/Seed、后续 Admin/配置/Secret/运行时/组织/后台壳/系统页/实包。下一候选为 **F02 核心数据库基线**，需要 F01 Review/接收（含上述缺口处理）、负责人指定 Writer 与新库开发/测试凭据准备；本次没有开始 F02。

**F01 完成后停止写入，Writer 交还负责人；本地未暂存、未提交、未推送、未发布，交由 Trea 和负责人检查。**
