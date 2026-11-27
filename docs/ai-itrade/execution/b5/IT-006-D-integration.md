# IT-006-D 本地 SMTP 邮件验证与既有认证链真实闭环

Linear865-175，父112。Run run_ea85fb033593；候选task_3fc902006b90/ctx_03b4ec1becb0，注册worktree ITRADE-B5-SMTP，起始04ffa363；候选f699d043f2c524020256c7c371d24d7f3dc88c15仅smtp目录7文件597行，明确STOP后释放。总控I-175 task_c138442f936c串行接收。候选标题附带说明，总控正式本地卡片提交使用Linear原名。无push/部署。

## 改动与复用

通知owner新增注入标准nodemailer的SMTP transport；既有ClientAuthNotificationAdapter仅桥接local-smtp，SecretCenterModule复用唯一活动自有SecretRef读取。没有第二套身份、Token、会话、审计或投递账本。原/client/register、verify-email、forgot-password、reset-password和共用表单原样复用，未重做账号UI。NODE_ENV真实development或test，APP_ENV必须test、PROJECT_ID必须ai-itrade；SMTP127.0.0.1:4777、合成example.test、页面4775。生产/公网/头注入、凭据错误或接受不明均拒绝。

最小依赖固定nodemailer10.6.1、@types/nodemailer8.0.2、测试收件smtp-server3.21.7，根dev独占manifest/锁修改，原Node24/pnpm10/Next16.4.5保持。官方实现文档https://nodemailer.com/smtp、https://nodemailer.com/extras/smtp-server；未手写SMTP协议。收件服务仅绑定127.0.0.1，不含外发transport/中继，AUTH随机口令仅本项目忽略0600配置。原Foundation文件/环境/进程/数据库未动。

DB无schema/迁移。每次写入核对55440/ai_itrade_test实际身份、专用容器及卷；smtp-resources只登记一个固定env SecretRef元数据，不持久化密码、不赋权、不恢复停用记录，首次1/再次0。SecretRefPort每次读取活动metadata和私有env值。合成账号、真实接口签发的一次性令牌与收件内容仅忽略配置/独立收件目录；负例仅将本次真实签发并已收件Token的expires_at提前以验证400，未改账号激活或认证成功状态。

## 实际验证

- Writer71目标/局部strict/lint/diff-check PASS；目标包含超时、迟到凭据、错误SMTP响应脱敏、fragment、配置与合成域拒绝。替身port测试不当真实SMTP。
- 总控正式 `AIJ_VERIFY_WRITER=IT-006-D pnpm verify:task IT-006-D`：最终run-j8aadE PASS；71目标、完整API源码/测试类型、定向lint、幂等引用、真实SMTP AUTH/磁盘收件/错误口令/外部域拒绝，真实认证HTTP成功及拒绝。
- HTTP：真实注册pending登录401→实际SMTP收件→过期400→重发新Token/旧Token400→一次性验证200→重放400→密码登录/me200；真实reset收件/确认200、重放400、旧会话401、旧密码401、新密码/me200；匿名401、身份请求限流429、原AuditLog动作及关联ID。安全报告 `.artifacts/itrade-test/B5-auth-http.json`。
- 真实页面：原注册表单提交→实际邮件链接→原verify-email成功并移除fragment→原登录表单→真实客户昵称出现；通过。接收的邮件链接只存忽略0600导航文件，不把Token放入CLI参数/截图/日志。报告B5-auth-browser.json。
- 保留失败：首次服务沿用旧manager环境，202后未收件，明确FAIL；仅停止自有manager27879确认退出，从私有新配置重启manager51367后成功。首个registry门禁缺准确test-database-target ID执行前拒绝，修正后PASS。旧B4浏览器ID已不存在，重新创建专用页；一次驱动器使用错误“退出当前账号”文本等待超时，按实际“退出并切换账号”更正后页面通过，不伪造产品成功。

## 边界、地址与复现

http://127.0.0.1:4775/client/register、/client/verify-email、/client/login、/client/forgot-password、/client/reset-password。收件箱是本地私有磁盘，无公开收件Web页；本地SMTP不代表公网投递、SMS或完整112通过。手机号可信绑定、SMS渠道/模板/授权合成号码条件缺失，未外发/付费/Mock；112仍部分完成，113及业务前置不解锁。

在业务仓使用Node24：`node scripts/ai-itrade/test-smtp.mjs start`；`node scripts/ai-itrade/smtp-resources.mjs apply`；已有Web/API重启后读取配置。receiver-check实际探针与正式IT-006-D会写纯合成收件/账号/令牌/审计，不清空限流。`test-smtp.mjs status`核对运行，`test-smtp.mjs stop`仅在PID出生/cwd/命令归属核验后停止本项目SMTP，不删收件。Web/API沿用test-host.mjs start/stop。SMTP已运行时start拒绝重复启动。

本片段 CODE_VERIFIED，批次出口 OWNER_CHECK_PENDING；最终集成SHA及截图从B5批末清单回读，不用文档自引用SHA。未测公网投递、短信、完整112生命周期及完整业务验收。
