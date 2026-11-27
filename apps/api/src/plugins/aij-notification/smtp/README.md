# IT-006-D 本地 SMTP 邮件组件候选

Run `run_ea85fb033593`；Task `task_3fc902006b90`；Dispatch `ctx_03b4ec1becb0`。
注册 worktree `ITRADE-B5-SMTP`，起始业务 SHA `04ffa363da91ed8240ae8be224f2c983f729a7a6`。
仅本目录为本 Writer 写入范围；候选不代表正式集成、真实 SMTP 或父 112 完成。

## 复用与导出

复用同一起始 SHA 的 `../notification-provider.ts` 合同，以及只读
`../../../client-auth/client-auth-notification.adapter.ts` 的输入结构。
`ClientAuthService` 继续独占令牌签发、哈希存储、有效期、撤销、一次性消费、身份和会话状态；
现有通知/RuntimeJob 与 SecretRef owner 不变。新增代码只补此前不存在的 SMTP 邮件 transport 边界和邮件内容。
没有新增投递账本、认证记录、配置 owner 或依赖/锁文件变更。

从 `./index` 导入：

- `LocalTestSmtpNotificationProvider` 实现 `NotificationProvider`，`channelType=email`、`requiresSecretRef=true`。
- `new LocalTestSmtpNotificationProvider(config, transportFactory, resolveAuth)`。
- `deliver(context: NotificationDeliveryContext): Promise<NotificationDeliveryReceipt>` 为既有通知合同入口。
- `deliverClientAuth(input: ClientAuthSmtpDelivery): Promise<NotificationDeliveryReceipt>` 为既有认证 adapter 的直接调用入口。
- `LocalTestSmtpConfig`、`SmtpTransportFactory`、`SmtpTransportPort`、`SmtpTransportOptions`、`SmtpMailMessage`、`SmtpAuthResolver` 等类型。
- `validateLocalTestSmtpConfig` 及三个固定错误码。

`ClientAuthSmtpDelivery` 与既有 adapter 输入结构相同：可选 purpose（`email_verification` / `password_reset`）、
memberId、email、token、expiresAt。省略 purpose 沿用既有邮箱验证含义。
成功回执仅含本地随机 `providerMessageId`，表示 SMTP 接受；不代表阅读，也不证明客户端已验证。

## 总控装配合同

可信启动代码从本项目实际运行配置构建以下对象，不接 HTTP DTO、不伪造环境值：

```ts
const provider = new LocalTestSmtpNotificationProvider({
  nodeEnv: actualNodeEnv, // test 或 development；现有 dev 启动器实际为 development
  appEnv: "test",        // 必须来自实际隔离 test 配置
  projectId: "ai-itrade",
  host: "127.0.0.1",
  port: 4777,
  from: "noreply@example.test",
  recipientDomain: "example.test",
  clientOrigin: "http://127.0.0.1:4775"
}, options => nodemailer.createTransport(options), async () => ({
  user: "ai-itrade-test",
  pass: await secretRefPort.resolveTrusted(configuredOwnedSmtpPasswordRef)
}));
```

Nodemailer 包及类型由总控加锁、装配，本目录不导入缺失依赖，不自行实现 SMTP 协议。
`SmtpTransportPort` 仅要求 `sendMail(message): Promise<unknown>`，可选 `close()`；传入真实 Nodemailer transporter。
工厂必须直接使用传入的安全选项，不添加 URL、service、proxy、外部默认收件人或调试 logger。
示例中的 SecretRef 变量表示总控从既有配置/SecretRef owner 获取的活动、自有引用，绝非新增环境密钥名。
每次发送重新调用 resolver；本组件不接受、存储或解析 SecretRef。

总控在 `ClientAuthNotificationAdapter` 中直接调用 `deliverClientAuth`，成功后返回既有 `accepted`，
失败继续遵循 `ClientAuthService` 的防枚举与令牌撤销路径。
不得为认证邮件把原始 token 放入持久化通知 outbox、RuntimeJob payload、审计、请求 URL、日志或响应。
此认证入口不要求外部通知插件启用；若另外接入通用 `deliver`，仍由既有 owner 校验项目/插件/配置与 SecretRef 活动归属。

## 配置与安全边界

只接受 `APP_ENV=test`、`PROJECT_ID=ai-itrade` 与 `NODE_ENV=test|development`；production、空/未知环境拒绝。
SMTP host 仅规范字面量 `127.0.0.1` / `::1`，不解析 DNS、不接受 localhost、映射地址、公网或 URL。
端口仅整数 1024–65535。clientOrigin 仅同类 loopback 的 http origin 加显式高位端口；路径、query、fragment、userinfo 拒绝。
发件人固定 `noreply@example.test`，收件域固定 `example.test`，每次只允许一个规范合成邮箱和显式 envelope。
配置多余字段直接拒绝，构造后保存冻结副本。SMTP AUTH 用户固定 `ai-itrade-test`，密码至少 16 字符、无控制字符。

明文 SMTP/禁用 STARTTLS 只为这一 loopback test 收件服务；此策略不能用于公网邮件或生产。
关闭连接池、logger、debug、文件读取、URL 读取；固定合成 EHLO，连接/问候/空闲超时 5 秒，总发送边界 10 秒。
标题拒绝控制字符和超长值，正文限制 UTF-8 64 KiB，不接受附件或调用方自定义头。
认证正文含用途、明确过期时间、一次性/重发失效提示与既有页面链接：
`/client/verify-email#token=...`、`/client/reset-password#token=...`。
token 只进入邮件正文；既有客户端读取 fragment 后清除。token 的实际一次性语义仍由认证服务保证。

SMTP/凭据/工厂异常转换成固定 `SMTP_TEST_DELIVERY_FAILED`，不附原始 cause、provider response 或 messageId。
必须恰好接受目标收件人且无拒绝/待定收件人才返回成功。任何发送结果不明均失败且 `runtimeRetryable=false`，不自动重试；
SMTP 没有 exactly-once 保证，本组件也不保存幂等状态。外层不得自行盲目重试，重发须走既有认证服务撤销旧 token 的新请求。

Nodemailer 选项依据其官方 [SMTP transport](https://nodemailer.com/smtp) 和
[Message configuration](https://nodemailer.com/message) 文档（2026-11-28 查阅）。

## 验证与未测

本 worktree 独立 `pnpm install --offline --frozen-lockfile`，未复制凭据或共享 node_modules。
首次 strict 因独立依赖尚未生成 Prisma 类型失败；执行仓库现有 `pnpm --filter @aij/api prisma:generate` 后恢复。
该脚本仅编译 schema 到本工作区 node_modules，清除环境凭据、使用不可连接的 127.0.0.1:1 占位地址，不加载环境文件、不连接数据库。
首轮 lint 报控制字符正则规则，已改为字符码检查并重跑。

```sh
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
TS_NODE_PROJECT=apps/api/src/plugins/aij-notification/smtp/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts
pnpm --filter @aij/api exec tsc -p src/plugins/aij-notification/smtp/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/aij-notification/smtp --max-warnings=0
git diff --check
```

目标测试使用注入 port 记录实际交给 sendMail 的内容，明确属于组件单元测试，不能作为实际 SMTP 收件证据。
最终上述目标测试 **71/71 PASS**、本目录 strict **PASS**、定向 lint **PASS**、暂存差异检查 **PASS**。
覆盖两类 fragment 内容、真实 NODE_ENV 组合、loopback/环境/合成域拒绝、头注入、凭据/响应隔离、关闭日志、未知接受、超时与晚到凭据不触发发送。
没有运行真实 SMTP、HTTP、页面、数据库、正式 `verify:task` 或重型构建；本目录不提供新的访问地址或运行服务。
总控需接依赖与 adapter/SecretRef 配置，在 4777 实际收件，验证注册→收件→fragment→一次性确认→登录，
及密码重置成功、旧密码/旧会话/重放/过期/重发/传输错误拒绝路径，并检查响应/日志无 token 或连接凭据。

只读 SMS 核验：同一起始 SHA 的 `notification-provider.ts` / `notification-management.dto.ts` 只有 sms 类型声明；
`notification-runtime.module.ts` 仅注册 webhook，`ClientAuthNotificationAdapter` 仅 disabled/test 内存模式，
ClientAuth DTO/Service 没有手机号验证码签发/验证与可信绑定入口。
本次派工未提供可授权的 SMS provider、账号/SecretRef、模板、合成或批准号码及调用预算，未读取其他项目秘密、未发 SMS、未 Mock 验证、未改认证状态。
这只说明当前源码与本次输入不满足 SMS 真实前置，不能推断外部账户不存在。
SMS 与完整账号生命周期仍未完成；此邮件片段不使父 112、113 或下游自动完成/解锁。

无 schema、DB、路由、页面、权限或全局日志配置变更；日志影响仅此 transport 不记录内容/凭据。
仅交本地候选提交，总控独占共享装配、正式门禁与真实验收。
Writer 状态：**STOP**，交付后不再写入；候选待总控正式集成，批次出口仍需负责人验收。
