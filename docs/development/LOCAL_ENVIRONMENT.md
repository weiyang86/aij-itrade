# 独立开发环境约定

F01 已实现 API/Web 环境加载、端口和进程启动，实际运行于 3655/3656。没有创建真实 .env、Compose、数据库或容器；55432/55433 和数据库/身份配置仍由后续对应任务接入。F00 预检保留为历史证据，当前验证见文末 F01 记录。

## 1. 端口与数据库

| 资源 | AIJ 新库约定 | 原库证据 / 隔离要求 |
| --- | --- | --- |
| Web | `http://localhost:3655`（F01 已运行） | 新启动器已消费并校验 WEB_PORT=3655，绑定 127.0.0.1；原库 scripts 不改 |
| API | `http://localhost:3656/api`（F01 已运行） | 新启动器与 API 共用 API_PORT/WEB_URL/NEXT_PUBLIC_API_URL 校验；原库默认 3556 不改 |
| 开发 PostgreSQL | `127.0.0.1:55432`，DB/User `aij_foundation_dev` | 原 compose 默认 host 15435、DB qingqi_ai、container qingqi-consultant-postgres；真实环境覆盖值未读取 |
| 集成测试 PostgreSQL | `127.0.0.1:55433`，DB/User `aij_foundation_test` | 独立实例/数据库/账户/卷；不得 fallback 到开发或原库 DATABASE_URL |
| Compose project | `aij-foundation-dev`；测试另用 `aij-foundation-test` | 不复用 qingqi 容器名/项目名/volume；不要设置冲突的固定 container_name |
| 数据卷（目标） | `aij-foundation-dev_postgres_data`；测试 `aij-foundation-test_postgres_data` | 由各自 project 和 volume 定义生成；不声明 external 旧卷，不挂载原工程 data |
| 文件数据（目标） | 新库 `.local-data/storage` | 源 Storage adapter 实际目录需适配；不读取/复用旧 uploads |

2026-10-12 本机 `lsof -nP -iTCP:<port> -sTCP:LISTEN` 对上述四端口均无监听结果。此结论是当时预检，不是长期保留；下一启动前复检。没有读取原 `.env`，没有连接原 PostgreSQL，原环境实际 host/user/db 值未验证。

后续 Compose 的 PostgreSQL host 端口仅绑定 `127.0.0.1`。宿主运行 API 时用 `127.0.0.1:55432`；若 API 容器化，其容器内连接应使用新 Compose 网络的 `postgres:5432`，不能直接套宿主 URL。数据库密码由本地生成；模板占位符不应进入运行配置。

## 2. 配置与身份隔离

使用本库重新编写的 [.env.example](../../.env.example)，不能复制原库环境文件。F01 启动不需要创建 .env，默认使用本库的 3655/3656、loopback URL、TRUST_PROXY_HOPS=0 和空插件集合。若本地自行创建根 .env，Node parseEnv 只解析其数据，进程环境覆盖同名值；启动器和 API 只读取本库根文件，不 source shell，不按 cwd 寻找其他工程环境。

开发数据库密码、管理员初始密码和四类 JWT/认证 Secret 均为空，在后续启用数据库/认证任务时本地生成，不共享原值。对应能力启用后必须拒绝空值/模板值，不能使用源 auth 默认 secret。F01 没有这些模块，不能把其未消费的变量视为已经验证安全或配置完毕。

`WEB_PORT` 在 F01 已接入，API_PORT/WEB_URL/NEXT_PUBLIC_API_URL/TRUST_PROXY_HOPS 也已共同校验；旧端口、外部/带凭据 URL 和非法 proxy hops 均拒绝。JWT_ISSUER、Cookie 名、ADMIN_TOKEN_STORAGE_KEY 与存储能力仍待身份/组织/前端/文件任务实现。源 storage.adapter 已读取 LOCAL_STORAGE_ROOT，但相对路径基于 cwd；附件任务须统一到新库 `.local-data/storage`。F01 不提前解析数据库连接或使用 JWT/文件配置。

| 关切 | 源库实际值 | 新库要求 |
| --- | --- | --- |
| JWT issuer | `qingqi-api`，admin/client audience 分开 | `aij-foundation-api`，admin/client audience 继续分开，独立 Secret，拒绝跨产品及跨身份 Token |
| 客户会话 Cookie | `qingqi_client_session` | `aij_foundation_client_session`；开发按 HTTP 配置，生产 HttpOnly/Secure/SameSite 规则不削弱 |
| Workspace Cookie | `qingqi_workspace_context` | `aij_foundation_workspace_context`，服务端重验 membership/version；不接受原库上下文 |
| 管理端 localStorage | `accessToken` | `aij_foundation_admin_access_token`；不沿用旧键 |
| API fallback | 多数 3556，AiSidecar 仍有 3101 | 统一 3656/api，禁止页面悄悄访问原库 |
| 恢复/验证链接 | 认证机制生成链接，具体 URL 配置需定向核对 | 只指向新库 Web；安全 token 不记日志、不进入清单和数据 dump |

localhost 的 Cookie 不按端口隔离；原库和新库并行运行时不能仅靠换端口。若未来选择不同本地域名，也需重新验证 CORS、Cookie 和认证回调。

## 3. 数据库执行门禁（后续任务）

1. 创建新库自己的 Compose 配置与合成测试 fixture；用明确 project/连接参数运行。独立库的 initial migration 由目标 Schema 生成，不复制 89 份源迁移或旧 `_prisma_migrations`。
2. 执行 migrate/seed 前校验 URL 的 host、port、db、user 与 AIJ 环境白名单一致，遮蔽密码展示确认结果；测试拒绝误用原库和开发库连接。
3. 先跑目标 Schema Validate/Generate，再对新库空数据库执行审定 migration；重复 Seed 两次证明幂等。不执行 reset/drop 来处理共享环境。
4. Seed 只写最小 Sys 管理员、角色、权限、菜单、字典、AIJ 项目组织和可选系统插件 fixture。首次管理员密码来自新环境；不写轻企客户、CompanyProfile、诊断、订单、真实商户、业务 Prompt 或业务模板。
5. 原库无迁移、无 seed、无连接替换；后续原产品包消费改造单独立项。

F01 已有真实 pnpm dev/build/test/lint/typecheck；数据库 db:up/migration/seed 脚本仍不存在，不以打印信息代替执行。F02 接入后再补数据库实际操作步骤。

## 4. 独立启动验收

新 Web/API 的页面、网络请求、健康检查必须确实来自新目录；可只读检查端口/PID/CWD，不能停止旧工程进程。新数据库中只存在白名单模型与合成 seed，拒绝业务表和跨库凭据。新库停止后原产品进程仍存在；本任务不得为验证而启动/停止原库。若原库没有运行，由负责人按原流程验收其可启动性，F00 不作推定。

本地禁止复用旧 .env、证书、支付/AI/provider key、数据库备份、客户文件、日志、队列和任务数据；这些内容也不能提交到新库。

## 5. F01 实际运行与人工验收

本机 Node 24.21.0 / pnpm 10.0.0；ExFAT 文件系统，`.npmrc` 使用 `node-linker=hoisted`、`package-import-method=copy`，新库安装真实文件副本，公共 pnpm 缓存不是原应用源码/构建依赖。初次安装发生 worker uv_cwd 错误及 registry 超时；随后 frozen-lockfile 安装成功。pnpm 提示 @nestjs/core、sharp、unrs-resolver 的 postinstall 未执行；F01 实际 lint、build 和运行通过，后续启用新特性若需要 native/postinstall，单独核对后处理，不概括为全部依赖功能已验收。

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

`pnpm dev:api` / `pnpm dev:web` 分别启动；dev 首次正常，随后长驻 watch 出现外置盘 ENOENT/EACCES 并退出，持续运行未通过，原因未定位。当前改用构建后的 pnpm start:api/start:web，两个 HTTP 和实时 health 渲染已实测；当前 Web PID 74878、API PID 74851，属于本地构建产物运行，没有生产部署。PID 下次必须复核。占用端口时启动器退出，不停止现有服务；重复启动的拒绝路径已实测。修复磁盘、系统权限、移动工程不在本项范围，watch 缺口交由负责人检查后再指定处理。

人工步骤：打开 `http://localhost:3655`，确认工程入口显示“已连接 AIJ API”；打开 `http://localhost:3656/api/health`，核对 success=true、service=aij-foundation-api、scope=process、enabledPlugins=[]、database=not-configured。登录与后台系统页面当前不存在。只读检查 55432/55433 应无本次数据库监听，原 Docker PG 15435 的 PID 78510 与启动前一致，本次未连接它。

API 与 Web 实际 HTTP 200，Web 服务端 HTML 包含实时 health 已验证。浏览器工具因管理员安全策略核验不可用而拒绝打开 localhost，未完成视觉/浏览器交互验收，也未绕过限制；该项留给 Trea/负责人手工检查。
