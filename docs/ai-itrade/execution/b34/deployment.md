# B34 部署交接

本批修复邮箱注册/插件邮件设置、营销步骤2/3/4展示与同请求结果同步、贸易PDF容量/布局及文档归档删除。仅本地验收环境已运行，服务器部署未执行。部署以本批最终 `origin/dev` HEAD 为准，拉取后重新构建 API 与 Web，不能只重启旧容器。

新增迁移 `20261205010000_ai_itrade_trade_pdf_text_limits` 只替换原贸易PDF映射插入长度校验，保留所有身份、作用域、原文件、不可变映射保护；没有新表或数据复制。服务器按现有 [发布流程](../../../../ops/ai-itrade-release/README.md) 核对目标后应用原Prisma迁移。此迁移已在独立本地测试库通过，未在公司云库执行。

后台原路径 `/admin/plugins/ai-itrade/plugin-settings` 新增“注册与密码邮件”。普通配置权限为原 `admin.config.manage`，更换用户名/密码引用还需原 `admin.secret.manage`；密钥值只由原密钥中心解析。配置包含 SMTP 主机、465 TLS或587 STARTTLS、发件邮箱、客户HTTPS origin与两个SecretRef。必须同时由运行环境显式选择 `CLIENT_AUTH_NOTIFICATION_ADAPTER=smtp`；保留local-smtp时仍只能发送example.test本地测试邮件。当前未提供真实SMTP凭据，公网QQ等收件箱可达性为NOT_VERIFIED，保存配置不能代替真实发送验证。

人工验收：登录客户营销任务，查看方案重点并进入内容预览，确认原卡住文案已显示结果；发布入口按文案/活动业务名称操作，仍执行独立审核及明确发布。贸易文字PDF上传后提取核对，支持最多60000个UTF16单位和180000字节、5MB/20页文字PDF，超限整份拒绝；模型识别仍受原模型context和预算限制。贸易文档列表删除有确认，采用归档并保留历史及原文件，可重新上传/导入新记录。

本地验收入口为 `http://127.0.0.1:4775/ai-itrade/login`，后台 `/login`，API `http://127.0.0.1:4776/api/ready`。原测试账号/密码保持，只供本地隔离测试。禁止将本地测试库、测试凭据、日志或上传目录作为部署包或生产初始化资料。
