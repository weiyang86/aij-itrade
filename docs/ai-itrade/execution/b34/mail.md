# IT-B34-A 邮箱注册与邮件配置完善

## 候选登记

- 卡片：IT-056-A；Task `task_8af004418e7b`；Dispatch `ctx_362d1df6600c`；Run `run_3fccc1bea104`。
- Writer：本机 Codex，独立完成，无子 Worker。终端 `term_88c6866f-9c73-415b-9f80-4c15dec25f88`。
- 注册 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b34-mail`，instance `380c4dba-1563-47aa-80eb-812be785a52d`。
- 分支 `weiyang86/b34-mail`；起始 SHA `79047f0a6950f9b750f564483292d62f31ff12ba`，初始工作区干净。候选提交标题固定为本文件标题；提交 SHA 随 worker_done 交回。
- 批次合同：根工作区 `docs/ai-itrade/execution/BATCH-20261205-B34.md`，只读核对。候选不是正式集成或负责人接收。

## 复用核对

Foundation 只读路径 `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`，固定已提交 SHA `0aad39473d87f825d5684a8a1e2b3056d3a003aa`。使用 `git show SHA:path` 与 `git ls-tree` 定向核对，没有使用原仓依赖、环境、进程或数据库，没有写入原仓。

| 精确来源路径 | 证据与决定 |
| --- | --- |
| `apps/api/src/client-auth/client-auth-notification.adapter.ts` | Foundation 仅 test/controlled；真实邮件仍 NOT_VERIFIED。业务基线已接入严格 local-smtp，因此接续业务版，保留其修复。 |
| `apps/api/src/plugins/aij-notification/client-auth-controlled.transport.ts` | Foundation 为加密 OTP 测试夹具，明确不发送真实消息；不将其当成真实 SMTP。 |
| `apps/api/src/configuration/external-services.catalog.ts`、`external-services.service.ts` | 原邮件草稿字段和 SecretRef 状态已有 owner；草稿明确 `runtimeEnabled: false`、`externalVerification: not_run`，不改成实际投递成功，不复制第二套通用外部服务后台。 |
| `apps/api/src/configuration/configuration-policy.ts`、`configuration.service.ts` | 复用业务仓现有 ScopedConfig、CAS、ConfigurationChange 和审计写入原语；新增操作函数只读取原行并回调原写入者，不另建持久层。 |
| `apps/api/src/secret-center/secret-ref.ts`、`secret-center.service.ts` | 复用原引用语法、项目/环境所有权、configuredTrusted 和 resolveTrustedForPlugin。凭据值只由原 owner 解析，不增加密钥存储。 |
| 业务基线 `apps/api/src/plugins/aij-notification/smtp/{smtp-policy.ts,smtp-notification-provider.ts,smtp-contract.ts}` | 已有本地 loopback/example.test 传输；原文件零修改，能力反馈直接复用 validateSyntheticMailbox。 |
| 业务基线 `apps/api/src/plugins/aij-notification/webhook-notification-policy.ts` | 定向复用 publicWebhookAddress 的保守公开地址校验，不另建私网判断。 |
| 业务基线 `apps/web/app/admin/plugins/ai-itrade/plugin-settings/settings-host.tsx` 与 `_components/plugin-settings/*` | 继续原 AdminShell、useAdmin.request、会话/CSRF、权限和 Ant Design 表单；不新建后台外壳。 |

实际缺口是可启用的真实 TLS SMTP、该配置的受保护业务入口、以及能区分测试模式与实际公网投递能力的注册反馈。新代码只补这些缺口。未全量迁入 Foundation 文件，不改变原许可或推定发布授权。

业务基线 SecretCenterService.rotate 的原 ConfigurationChange 不写 pluginCode，使用默认空串。本适配仅对原 `secret-center / secret_reference_rebound` 审计接受该形态，仍核对精确配置行、当前项目、configKey、版本、operator、resourceId 与审计状态；普通配置变更仍必须匹配 aij-notification。这样原密钥轮换可以继续工作，无需新增密钥 owner 或修改其历史记录，单测包含此兼容路径。

Next 改动前只读核对根工作区捆绑文档 `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`。界面延续既有蓝色、系统字体、双列紧凑表单与窄屏单列；邮件配置的特征是并列显示“已启用配置”和“公网投递未验证”，让配置与真实结果各有明确状态。

## 实际差异与合同

- 新增 `apps/api/src/plugins/aij-notification/smtp/configured-smtp{.policy.ts,-notification-provider.ts,.test.ts}` 与 `email-configuration.port.ts`。只为原 ClientAuth 提供固定验证/重置邮件，未登记通用 email outbox provider，也未改 RuntimeJob 重试策略。
- 新增 `apps/api/src/plugins/ai-itrade/email-settings/{contract.ts,owner.port.ts,configuration-operations.ts,service.ts,controller.ts,tsconfig.json,email-settings.test.ts}`。操作函数属于原 Configuration 事务的定向适配，所有写入仍经 writeScopedConfig；没有 SQL 写入、schema、迁移或新账本。
- 修改 `apps/api/src/client-auth/client-auth-notification.adapter.ts`、`client-auth.service.ts`，新增 `client-auth-mail.test.ts`。保留 disabled/test/local-smtp，增加显式 smtp 模式；每次读取原配置，每次解析原 SecretRef。验证请求所有身份路径返回同样的 `{ accepted: true, delivery: { mode, recipientSupported } }`。mode 只依运行模式/安全配置和请求邮箱语法计算，不反映身份、token 或实际投递结果；发送失败仍撤销原一次性 token，不重发。密码重置仍使用原流程与响应。
- 修改 `apps/web/app/components/client-workspaces.tsx`，新增 `client-account-auth-feedback.ts`。注册已受理而验证请求失败时保留两个阶段事实；验证请求后仍可继续重新请求。测试、不支持、不可用和未确认送达均有明确文案。
- 新增后台 `_components/plugin-settings/{email-contract.ts,email-settings.tsx,email-settings.test.mjs}`；原 `plugin-settings.module.css` 只补间距，原 `plugin-settings/settings-host.tsx` 装配邮件区。原 useAdmin.request 负责 cookie、CSRF 和统一响应；会话/权限 revision 变化后重挂载，丢弃迟到响应。409 保留输入并阻止盲存，需主动重新读取；保存响应版本或内容不一致不能显示成功。

邮件 Admin API：`GET/PUT /api/admin/plugins/ai-itrade/plugin-settings/email`，既有 `admin.config.manage`，ai-itrade 生命周期及原全局 Admin 授权/CSRF。PUT 为 `{ settings, expectedVersion, credentialRefs? }`；settings 精确六字段：enabled、host、port、tlsMode、from、clientOrigin。credentialRefs 只允许 username/password 的原引用；省略保留，null 清除；变更引用还要求 `admin.secret.manage`。不接收明文密码/用户名值、客户端 scope、projectId、环境或私有传输选项。响应只投影安全字段、凭据可用布尔值、CAS 版本及原审计关联，始终 externalVerification=not_run。

安全参数：465 隐式 TLS 或 587 强制 STARTTLS，证书校验、TLS>=1.2；域名必须为规范公开域名，所有 DNS 答案必须为允许的公开地址，固定解析后的 IP 并将 TLS servername 设为原主机。显式单发件/收件邮箱及 envelope，固定主题和文本、固定验证/重置路径、token 只放 URL fragment；客户 origin 只允许无用户信息/路径/查询/端口的 HTTPS origin。关闭日志、调试、连接池、URL/文件访问；连接/问候/socket 各 5 秒，总操作 15 秒。发送开始后超时/错误/不完整回执统一为 SMTP_OUTCOME_UNKNOWN_MANUAL_RECONCILIATION_REQUIRED，runtimeRetryable=false，不附带原错误或自动重放。秘密、服务商回执和 token 不写日志或响应。

## 总控最小集成补丁（本候选没有写入这些共享文件）

1. `apps/api/src/configuration/configuration-policy.ts` 增加三个 projectOnly/private 配置定义，pluginCode 均为 `aij-notification`：
   - notification.email.settings：type=string、sensitive=false；parseTypedConfig 调用 parseEmailSettings 并要求 canonical JSON。
   - notification.email.usernameRef、notification.email.passwordRef：type=secretRef、sensitive=true；parseTypedConfig 使用原 parseSecretRef。
   - `ConfigurationService.resolve/upsert` 的 protected key 列表同时加入这三个键，禁止通用配置 API 绕开受保护入口。不得将凭据放入 settings JSON。
2. `configuration.service.ts` 增加以下三个薄方法，以本候选 `configuration-operations.ts` 为实现，不复制持久化逻辑：
   - readITradeEmailSettings(request)：在原 portalAdmin 内构造 EmailConfigurationContext 并调用 readEmailSettingsConfiguration。
   - saveITradeEmailSettings(request, input)：先 parseSaveEmailSettings；在 portalAdmin 内调用 saveEmailSettingsConfiguration。它的 write 回调准确委托 `this.writeScopedConfig(tx, request.user!.id, key, { scope: "project", scopeId: context.projectId, configValue: value, valueType, expectedVersion, isPublic: false, status }, context.projectId, request.correlationId)`。三个行变更和 audit/change 行必须在同一事务，不捕获后提交部分结果。
   - readNotificationEmailConfiguration()：用原 read/context 得到受信当前项目，构造 canManageSecrets=false 的 context 并调用同名操作函数；只供服务器，不返回 HTTP。
   - context 为 `{ tx, projectId, identity: { projectId: runtime.getOrThrow("projectId"), environment: runtime.getOrThrow("environment"), namespace: runtime.getOrThrow("namespace"), repositoryRoot: runtime.getOrThrow("repositoryRoot") }, secrets: this.secrets, canManageSecrets }`。Admin canManageSecrets 从原 `permissions.resolveInTransaction(tx, actor).effectivePermissions.includes(SECRET_PERMISSION)` 得出，不信任 UI。
   - 进入/离开操作均断言 aij-notification enabled，原 portalAdmin 继续校验 ai-itrade、项目、权限与真实时钟会话；有非空 credentialRefs 时，操作前后均用原 authorizeInTransaction 再校验 SECRET_PERMISSION，最后保留 portalAdmin 的会话 await。Runtime 读取也校验当前项目与两个插件，不能读客户端 scope。原 SecretCenter 解析时会再次校验引用和通知插件绑定。
3. `apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts` 注册 EmailSettingsController、EmailSettingsService，并以现有 ModuleRef 懒取 ConfigurationService 模式绑定 EmailSettingsOwner 的 read/save 到上述方法。
4. `apps/api/src/client-auth/client-auth.module.ts` 注册 NotificationEmailConfigurationPort，沿用 ModuleRef 懒取 ConfigurationService，read 委托 readNotificationEmailConfiguration；这样不需要全局 module 或循环 imports。现有 adapter 的依赖为 optional，缺少绑定时如实返回 unavailable。
5. 既有插件配置页面路由/菜单和两个原权限均已存在，无需新增前端路由、通配路由或权限。后端新增精确 GET/PUT 由原 @Permissions/@PluginRoute 装配；如根验收的 API 目录需要登记，只登记上述两条方法/精确路径。没有新事件/Job 或 schema/迁移。不要把本传输接入当前五次重试的 email outbox 通道。
6. 总控按批次登记 verify:task 与真实 HTTP/页面验收。只有明确选择 `CLIENT_AUTH_NOTIFICATION_ADAPTER=smtp` 才消费真实配置；当前根 local-smtp 保持 example.test，不能为演示扩宽。候选不改根环境，不自动切换运行模式。

## 定向验证

环境准备均在本子工作区：`pnpm install --frozen-lockfile --ignore-scripts`（锁文件无差异）；`node scripts/prisma-schema.mjs generate`（原编译专用入口、端口 1、明确无数据库连接/环境文件加载）；仅构建 @aij/contracts、@aij/sdk、@aij/ui 的本地 package 产物以供测试，没有完整生产构建。

- API 单测：`pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/email-settings/email-settings.test.ts src/plugins/aij-notification/smtp/configured-smtp.test.ts src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts src/client-auth/client-auth-mail.test.ts`。
- Web 单测：`pnpm --filter @aij/web exec node --test app/admin/plugins/ai-itrade/_components/plugin-settings/email-settings.test.mjs app/admin/plugins/ai-itrade/_components/plugin-settings/plugin-settings.test.mjs app/components/client-account-auth.test.mjs`。
- 类型：API email-settings/tsconfig.json 与原 smtp/tsconfig.json；Web 原插件设置目标 tsconfig 以及 `pnpm --filter @aij/web exec tsc --noEmit --incremental false`。
- lint：只检查本次修改的 API/Web TS/TSX/MJS，`--max-warnings=0`；`git diff --check`。

测试覆盖配置 success/CAS/namespace/secret-permission/拒绝多余字段/缺原审计证据、运行时新鲜读与禁用、SMTP 公共目的地/TLS/固定信封/超时/不明回执不重试、既有本地 provider 全部拒绝路径、未知与已有账号及 SMTP 失败的响应等价和 token 撤销。配置事务和传输均为隔离 owner 单测端口，不冒充数据库、真实 SMTP 或 HTTP 验收。

初次类型检查因子工作区尚无 Prisma Client 失败，使用原 compilation-only generate 后通过。初次原注册 SSR 测试因本地 @aij/sdk 尚无 dist 失败，构建本地包后通过。上述准备没有改动被跟踪的 manifest/lockfile/schema。

最终结果：API 83 项、Web 18 项，共 101 项通过；上述目标类型、Web 全量类型、定向 lint 和 diff 检查通过。未运行的正式 verify:task 与真实 HTTP/页面留给总控集成卡，不标记正式 CODE_VERIFIED。

## 真实影响、限制与人工验收

没有数据库连接/写入、真实凭据、公网投递、付费调用、上传读取、根服务重启、远端 Git、push 或部署。未启动候选 URL。集成后仍使用原 `/admin/plugins/ai-itrade/plugin-settings`、`/client/register` 和 `/client/verify-email`；根 4775/4776 当前服务尚未包含本候选。

总控在隔离合成记录上验证：Admin 无会话 401、无配置权限 403、cookie 缺 CSRF/跨源拒绝、首次保存与回读、stale 409、无密钥权限不可更换引用、错误/跨项目/已停用引用 400、禁用和清除引用、并发权限/会话/插件撤销整事务回滚及原 audit/change 关联。UI 检查桌面/390px、字段标签/焦点、保存成功与失败、会话变更后的迟到响应拒绝和 409 需重读。

客户端先保持 local-smtp：QQ 的未知/已有邮箱均只返回相同能力反馈且不建 token；example.test 沿原测试收件箱闭环验证，重新申请使旧 token 失效。smtp 模式在没有可用引用时始终 unavailable；有合成注入传输时验证仅符合条件账号生成 hash、失败撤销、不自动重放和响应不枚举。真实公网投递缺凭据，明确 NOT_VERIFIED；实际服务商 TLS/认证/收件箱、SPF/DKIM/DMARC 与邮件可达性不能以本单测替代。

Writer 交接：STOP。本次实现与自查已完成，本记录随候选提交封口，随后只读回读 SHA 并以一次 worker_done 交付；后续依赖引用总控实际 I-* 集成 Task ID，不使用本候选 Task 冒充正式集成依赖。

## 总控正式接收

候选 `498019394715bfeda956d8fe8d3664c1bcfa3a24` 明确 STOP 且 clean 后接收。总控在原 ConfigurationService/策略与 ClientAuth module 完成上述薄装配；共享插件 runtime 登记由本批根集成负责。`pnpm run verify:task -- IT-056-A` 为 PASS，正式报告 `.artifacts/verification/IT-056-A/run-dDXJjx/report.json`。真实已编译 API 完成 28 次请求：原 Admin Cookie/CSRF、配置保存/回读、版本409、跨源/无权限/非法主机/引用拒绝、通用配置三键保护；原本地 SMTP 的合成注册、收件箱、一次性验证、登录和不自动加入 Workspace 闭环通过。未知邮箱能力反馈等价，QQ 类公网邮箱明确不能由 local-smtp 发送。十二张组合桌面/手机截图均由总控逐张查看，其中包含此注册页及邮件区，390 无横向溢出。

实际未配置公网 SMTP 凭据，`externalVerification=not_run` 与 NOT_VERIFIED 保持，未把本地 SMTP 冒充公网投递。正式组合证据依赖根集成 `task_b36700174c17` 与批次最终 head；本卡自查/提交不等于负责人接收，状态 CODE_VERIFIED / OWNER_CHECK_PENDING。首次 HTTP 工具误用通用 CSRF 头，原 Guard 正确拒绝403；改用项目既有 x-aij-csrf 后通过，没有修改产品 Guard。
