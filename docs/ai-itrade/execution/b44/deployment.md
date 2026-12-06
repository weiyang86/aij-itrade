# B44 部署接续

本轮只提交推送业务仓dev并更新本机验收运行，未部署服务器。服务器使用最终推送SHA的完整API/Web产物，保持原独立数据库、上传目录、账号、权限、密钥引用和模型费用历史。不要复制本机测试数据库、测试口令、私有env或合成验收资料。

新版API启动前执行原迁移链，新增 `20261206040000_ai_itrade_analysis_decisions`，SHA256 `8d81281c94cc84aa523dc1024eb2c77319f59dc5fdc022400119eec466878aa3`。它只扩展原问题表的题型及严格prompt/agent配对，不新增表/列，不回填旧快照或改写历史。原隔离库75条迁移账本及十项真实PostgreSQL正反例全部回滚通过。

在原AI中心配置owner增加并发布固定agent `itrade-analysis-decision-v1`，prompt `itrade-analysis-decision/v1`；规范以 `ANALYSIS_DECISION_AGENT_SPEC`（`apps/api/src/plugins/ai-itrade/model-execution/analysis-decision-model.service.ts`）的完整instructions/inputFields为准。沿用已批准文本模型和provider，不创建另一套调用/计费owner。本机使用原 `itrade-trade-document-text`，保持原上下文和至少4096输出token配置；旧模型、费率、旧agent、额度、账期和预留不变。

沿原私有agent机制定向追加新agent的允许code和精确快照hash到 `AI_CENTER_PRIVATE_AGENT_CODES` / `AI_CENTER_PRIVATE_SNAPSHOT_HASHES`，保留其余值。hash由原 `privateAiSnapshotDigest` 对部署环境的agent/model/provider/skills生成，不照搬本机hash。配置PUT沿原版本CAS，不能覆盖并发Admin修改；重启读取配置。没有新通用后台页面或权限表，沿用原企业operate/view/export和workspace.ai.execute/read。

验收入口 `/ai-itrade/analysis`：当前授权企业7/30/90天统计、明确生成、保存报告预览/历史、同步同一原报告、Word下载。当前周期不同于历史时明确提示；浏览、换周期、读历史和下载不发新模型请求。空数据应明确未调用AI。匿名401、跨企业403、客户端自报快照400、旧五题路径不可读新报告；Word在权限/来源/审计通过后才返回二进制。手工线索和落地页线索沿原活动权限全部计数，零值不代表没有风险或成交。

本机Web `http://127.0.0.1:4775/ai-itrade/analysis`、API `http://127.0.0.1:4776/api/ready`，原账号密码。缓存 `.next-b44-acceptance`，产品输入digest `0793aaae5d5e738de3c793713baa056140523a5703822fc96adeeb059d7f11dd`。正式门禁和实际证据见[B44记录](../BATCH-20261206-B44.md)，最终Git/远端/运行身份在本机B44交付回执核对。服务器接收后仍需自身真实成功/拒绝和Word下载验收，本机通过不冒充服务器上线。
