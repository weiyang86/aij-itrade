# 客户登录与会话认证（AF-025-A）

日期2026-10-20。仅客户登录与会话认证前置；**Trea待复核、人工待验**。父AF-025未完成，AF-025-B未指派。没有客户注册/找回/改密/logout/撤销/同意/Workspace接口，不能把数据库状态控制测试说成这些接口已交付。

## 1. 当前契约与owner

| 项 | 实际实现 |
| --- | --- |
| 组合宿主 | `CLIENT_AUTH_ENABLED=true`独立装配唯一ClientAuthModule，默认false；与`AUTH_ENABLED`无依赖，启用必须有目标保护DB及已应用本库迁移 |
| Controller / DTO | `POST /api/client/auth/login`收email/password，规范化邮箱、严格拒绝额外字段；bcrypt最多72字节；必须带与WEB_URL完全相同的Origin，Sec-Fetch-Site=cross-site拒绝。CORS不是此写请求检查 |
| 登录Service | bcrypt验证当前MemberUser；事务重查passwordHash/tokenVersion/active/未删除，再创建ClientAuthSession、lastLoginAt、签JWT与AuditLog，失败整体回滚；无通用默认密码 |
| 客户Guard | `GET /api/client/auth/me`只接收本项目唯一合法Cookie；强制签名/HS256/issuer/audience/client用途/项目/环境/iat/exp/必填sessionId/tokenVersion；每次查DB成员和会话归属、状态、未撤销/未删除、签发/过期时间，返回当前安全member字段 |
| Cookie | `COOKIE_PREFIX + _client_session`；host-only、不设Domain，HttpOnly、SameSite=Strict、Path=/api/client、Max-Age=604800；NODE_ENV=production增加Secure。JSON不返回Token，拒绝重复Cookie/旧产品Cookie/Bearer/query Token；没有localStorage消费 |
| issuer / audience | 客户issuer=`JWT_ISSUER + :client`；audience=`urn:aij:<projectId>:<APP_ENV>:client`；与管理员issuer/audience分开，Token还绑定projectId/environment。没有默认/原产品issuer |
| 凭据 | 独立服务端CLIENT_JWT_SECRET和CLIENT_AUTH_RATE_LIMIT_SECRET；启用时必须32+字符、非模板、与显式配置的管理员/其他用途及DB密码不同。未用单次令牌/通知key不要求配置；不得放进NEXT_PUBLIC |
| 持久化 | 复用本库唯一Prisma与AF-007五模型，不改Schema/两迁移；会话只存ID、归属、状态和时间，JWT不存数据库/日志。IP/设备保存namespace HMAC与固定摘要，不保存原始UA/IP；email只在Member和本人安全响应中使用 |
| 登录限流 | 既有ClientAuthRateBucket，事务advisory lock预留次数；同identity每15分钟5次、同直连socket IP每15分钟30次，第6/31次429；成功仅清identity计数，IP总量仍限制。Bucket只存HMAC；代理/IP策略留部署任务 |
| 审计 / 错误 | 既有AuditLog保存client-auth/login、login_failed、login_rate_limited、成员资源ID和关联ID，不存邮箱/凭据/完整Token。现有管理员审计投影只识别这些固定元数据，关联ID仍隐藏；安全错误与管理员共用唯一AuthErrorsModule，400/401/403/429/503及no-store不回显原错误 |

数据owner仍AIJ identity；审计存储/查询分别沿用既有core owner，无客户Workspace依赖、无SysUser身份转换、无业务Prompt或插件默认启用。设备摘要不是客户端设备绑定；Cookie是Bearer会话，过期和数据库状态仍由后端核验。生产Secure只是实际HTTP头序列化测试，不表示TLS、浏览器存储或生产部署已验收。

## 2. 校验与准备

在本库根目录使用Node24/pnpm10：

```bash
pnpm run verify:task -- AF-025-A
pnpm run lint && pnpm run typecheck
pnpm run verify:task -- AF-025-A --prepare-manual
```

普通verify要求3656空闲。已PREPARED时，先交回指定Writer运行下述精确stop，再verify/prepare；Trea只运行普通验证，不运行prepare。注册实际校验配置/执行器、Prisma编译/API构建、管理员HTTP/RBAC/审计回归、客户HTTP/DB与真实main；testDatabase=true、uniqueWriter=false。约束失败探针只在新自有合成库添加并finally移除，不修改源码或共享库。

父`AF-025`、未指派`AF-025-B`和未知任务仍非零，不用A的成功覆盖B。旧AF-013人工库是旧Schema快照，保护明确拒绝复用；本项不会改旧lease/密码或代迁移。管理员main控制在AF-025-A当前Schema新库实测，见[执行记录](../execution/AF-025-A.md)。

## 3. 实际人工入口与步骤

当前API PID70954、PPID1、birth `Tue Oct 20 08:30:25 2026`；本机Node执行本库`apps/api/dist/main.js`，CWD本库apps/api，只监听127.0.0.1:3656。Web3655未启动，没有客户登录页面。

- 登录：`http://localhost:3656/api/client/auth/login`；本人：`http://localhost:3656/api/client/auth/me`。
- 每次登录需要HTTP Header `Origin: http://localhost:3655`与`Content-Type: application/json`；全程使用同一localhost API主机及HTTP客户端Cookie jar。
- 两个合成客户邮箱：`af025a-member@example.test`、`af025a-other@example.test`；username分别af025a-member/af025a-other，角色仅customer，没有管理员授权。
- 初始密码只在本机忽略文件`/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation/.local-data/auth/test/aij_foundation_af025a_test_62703f682bf3baf0/client-accounts.json`，按email取对应password，由负责人在本机客户端填写。不要把文件、密码、完整Cookie/JWT或key发进报告/截图；已改密码时使用当前值，不用准备脚本重置。
- 本库合成验收库`aij_foundation_af025a_test_62703f682bf3baf0`，127.0.0.1:55433、24个public表（含迁移账本）。合成client keys在同目录client-keys.json；这些是本机验收材料，真实部署凭据由负责人安全配置，不复用。

步骤及预期（全部仍**人工待验**）：

1. GET health与ready：`/api/health`、`/api/ready`均200。没有Cookie的GET me应401/no-store，不能因提供memberId/workspaceId/permission变成授权成功。
2. POST login，JSON只有实际合成email/password。正确返回200与本人id/email/nickname；检查Set-Cookie的项目前缀、HttpOnly、SameSite=Strict、Path=/api/client/host-only；本地test不设Secure，响应JSON无accessToken/hash。
3. 同Cookie jar GET me应200并仅为该客户；另一独立Cookie jar登录另一客户，应得到另一id。不要把两个同名Cookie拼接发出；重复Cookie预期401。
4. 使用错误密码或不存在邮箱预期相同401/无Set-Cookie；错误/缺Origin或cross-site登录403，畸形DTO/多余字段400。每identity累计5次尝试后429，等待15分钟或用正常已有会话观察；不清库/重置限流规避验收。
5. 在本机工具中将有效Cookie的名字换成其他项目或旧产品名，GET me应401；只用Authorization Bearer或query Token也应401。错误audience/issuer/项目/时效/篡改由真实自动校验覆盖，不把生产key或完整JWT复制出本机。
6. 如需人工看审计，用控制管理员aij-admin经`/api/auth/login`取得管理员Bearer，再GET `/api/admin/logs?module=client-auth`；只看到固定客户动作/安全资源元数据，邮箱、原Cookie/凭据/原始关联ID不出现。管理员初始密码在本机忽略`.local-data/seed/test/aij_foundation_af025a_test_62703f682bf3baf0/initial-admin.json`；客户Cookie不能当管理员授权。

自动观察已验证login/me200、匿名/跨Cookie401、缺Origin403、管理员安全审计200和重复准备PID/凭据文件保持；它不是负责人人工结果。改密、同意、logout、撤销本项没有操作步骤或可用接口，等待AF-025-B指派。

## 4. 停止与保留

```bash
node scripts/verification/client-auth-manual.mjs stop
```

只由指定Writer运行。共享生命周期核对记录的PID、PPID（原父或init接管）、CWD、完整命令和birth，再向该PID发送SIGTERM，确认进程退出及该库应用池为0；不按端口kill，不启停DB容器，不删除数据库/卷/账号/凭据，不reset/drop/down -v。再次准备走已注册prepare，保留原账号和文件，不静默重置。真实地址/进程可能在后续交接后变化，以本机`.artifacts/af-025-a/manual.json`和实际归属为准。
