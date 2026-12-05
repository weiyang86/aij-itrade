# B35 部署与验收交接

本批是B34基线`db24d08285462be4e281662c16978fc4bd1af0f9`之后的4张卡。最终`origin/dev`提交及回读以本批M提交后的Git记录/忽略交付回执为准。本机已真实生产编译并运行；本记录不代表服务器已更新。

## 服务器需要接续的内容

1. 按已有发布流程拉取最终dev并核对SHA，备份/核对自己的数据库目标，经原迁移owner应用新增020000、030000、040000、050000四个迁移。050000用于v1/v2 prompt与原Run精确绑定，不能省略。生成自己的Prisma client，重新构建API和Web；重启旧镜像不会得到新页面/服务。
2. 沿原AI配置/固定agent catalog/pin owner，追加`itrade-trade-recognition-v2`与`itrade-trade-analysis-v2`。固定指令和wire导出位于`model-execution/trade-model-v2.service.ts`和`trade-analysis-model-v2.service.ts`。使用服务器已有可用provider/model/密钥引用、价格和原预算，不覆盖v1 agent/pin、不复制本机记录ID或凭据。原可信输入policy继续与精确compiled pin核验；缺配置必须报错，不能用mock结果兜底。
3. 通过原Workspace角色管理，将`plugin.ai-itrade.campaign.publish`精确授予需要发布的企业角色，角色仍需原operate/context等授权。迁移只登记权限，不自动为所有账号授权。手工线索和交接使用原operate及责任/assign规则，交接不转移私有模型、知识或文件权限。
4. 使用服务器自己的域名/入口配置。客户在成果预览明确点击发布后，原CampaignPublication生成该服务器真实公开链接，公开表单复用原Lead owner。HTML下载是静态可部署成果，静态文件自身没有留资接口；需要留资时使用原活动公开链接。朋友圈/X/YouTube/B站是发布建议，不会代用户发帖。
5. SMTP继续沿B34原后台邮件配置/SecretRef/通知owner使用服务器真实凭据和可发信provider。本地example.test SMTP、合成账号、数据库、上传和`.env*`不用于生产，不将本机6次验收Run或预算复制进云端。

## 本地人工入口

- 客户登录：`http://127.0.0.1:4775/ai-itrade/login`；Admin：`http://127.0.0.1:4775/login`；就绪：`http://127.0.0.1:4776/api/ready`。使用已提供的原合成账号密码，未重置。
- 营销结果：`/ai-itrade/marketing?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=48b0e54a-579f-476b-ad12-998d1ca0e6aa`。看第2步对话简报、第3步实际页面/下载/有效公开链接、第4步渠道建议。
- 活动与线索：从侧栏打开，进入B35模块化工业设备同名活动，两条线索分别来自手工和公开表单，可跟进和导出CSV。任务交接进入同名任务，创建者/负责人均已恢复客户1，保留两次交接历史。
- 文档结果：`/ai-itrade/trade-documents?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75&recordId=a21065c5-de42-401b-902f-177ca38892dd`。2/3/4步有实际摘要字段、背景价值和风险，第5步最新报告有同源预览和Word下载。
- 实际公开样例：`http://127.0.0.1:4775/ai-itrade/public/campaigns/WUJtmpZVMFIAQGnM_MABZGFPuHoJdywJ`。仅本机地址，服务器不会自动具有该测试记录或slug。

当前模型预算67/68槽，原1元上限/未知预留不变，余1次。已有保存结果足够验收展示/下载/线索/交接；不要通过自动重试或重置预算制造成功。文字PDF限制沿B34为5MB/20页、60000 UTF-16及180000 UTF-8字节，不截断、不做扫描件OCR；模型仍受实际上下文与成本准入限制。配图为已保存AI文案的SVG海报排版，不声称已配置图片生成模型。

本批4张正式`verify:task`、完整类型/lint、真实生产构建、HTTP拒绝与回滚、22张真实页面和实际Word5页检查通过，详见[B35执行记录](../BATCH-20261205-B35.md)。负责人验收状态OWNER_CHECK_PENDING。
