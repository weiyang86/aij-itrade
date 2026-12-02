# IT-B22-M 客户版本装配预算恢复与部署准备

Task task_0d3e06a84b97，root在原dev唯一Writer。基线b864da488df9103c6d5baf00625db55fe1eeaded；B21 task_c489d2da80ec CODE_VERIFIED与负责人待接收保留。08:38:32 CST开工，本地上限14:38:32，客户服务器18:00截止。默认四卡/12有效工程小时；A/B并行、A释放后C滚动，三Writer现均STOP/exited/released，未占用其他项目终端。

## 实际装配

- 后端授权导航结果分组为营销/贸易/概览/知识，保留原授权项和回调对象，孤立子项保持可访问；没有新增角色推断。当前企业控件可展开，所有原范围和身份fence保留。
- 原营销四步注入真实活动owner；当前保存任务限定活动来源选择，独立审核/发布/线索列表仍按真实当前企业范围，界面准确说明。选定草稿准确ID带入原审核，不自动批准或发布。
- 原贸易PDF入口打开已有受控页面，不复制上传、解析或模型owner。全局section默认装饰仅排除AI-iTrade shell内业务区，Foundation及其他外壳不变；产品标题与首次运行登录配置正确。
- 新增显式AIJ_PUBLIC_ORIGIN受控生产HTTPS合同，仅ai-itrade/project/production/一层可信代理可用。原loopback监听、CSRF/Origin/cookie验证保持；浏览器生产API为同源/api。未设置该变量时原项目/测试行为保持，56配置回归通过。
- 本地最终验收运行编译API+生产编译Web，API仍为原隔离TEST环境。原合成SMTP禁止production的保护曾真实拒绝启动；未禁用或放宽保护，定向测试宿主改用原TEST API配置。此模式不是生产环境或服务器验收。

## 已执行门禁与真实业务

正式IT-019-D、IT-025-D、IT-014-E、IT-049-A通过；M run-n7H8Sy包括原导航/活动/生产域名定向检查、完整API与Web类型、全部B22差异lint、实际构建/原生/预算证据。Worker依赖不可用、早期脚本兼容、冷读及弹窗时序失败日志保留，没有反填成功。原生冷读拥塞通过原业务面板首次访问挂载解决，连接池仍4。

本地API和Web生产编译成功，Web最终09:51:23 CST结束；应用输入摘要86d57364f7130ec2cb1ee6286cd587e4fe01b8608140b0daf06683395981664f。之后只修改交付工具与记录；最终服务必须在干净提交后核对该摘要和runtime.sourceSha。Linux目标完整构建、同HEAD截图与最终服务结论以忽略B22-final.json/B22-release.json为准，无PASS不声明已完成。

真实原生生成Run d2510638-e62f-4657-a1fb-1a24b33b100b / Trace ab98f10b-a89e-46e5-ae62-24ebabedfa08：622输入、97输出tokens，实际供应商1尝试成功settled。方案v5→文案v1→人工v2，旧v1保持，重登读回、JSON导出成功；活动草稿保存并待独立审核。贸易PDFv3五步骤读取、知识准确历史引用/PDF第1、2页/UTF-16 [0,163)及真实词项检索通过。当前匿名401、跨企业403和拒绝无数据已真实核对。未变撤权、停用、自审、审计回滚、七天清理等复用B6～B21有效证据，不重复全套付费验收。未新增知识付费调用。

## 模型与环境

原预算受控读取实际48/48后仅调整请求cap到68；原累计1元硬限、同run_key、历史、unknown及未结预留不变。当前49/68，本批1次，内部新增0.002020元；累计含预留0.134782元，原未结预留0.028384元，供应商金额未报告。验收最多4次，现场新生成仍需原owner准入，不能把剩余请求槽写成费用或模型成功保证。Worker零凭据/DB/模型。唯一可写本地数据库127.0.0.1:55440/ai_itrade_test，所有SQL经过原目标保护；本批无schema/迁移、无增权、无恢复停用数据。

自有服务：node scripts/ai-itrade/test-host.mjs start --production（编译产物、本地TEST API），stop使用同脚本动作；本脚本没有status子命令，状态核对忽略runtime.json及实际/api/ready；先READY再原生操作。Web4775/API4776，SMTP4777及55440测试库为既有自有服务，不停止其他项目。完整复现仍须本机原私有配置和原隔离数据，不把秘密/测试库作为客户包发送。

## 部署交接和未完成边界

ops/ai-itrade-release提供白名单干净HEAD构建上下文、SHA256校验、Node24/pnpm10 Linux Docker多阶段构建、仅编译应用运行层、生产私有env模板、原生Linux host网络Compose、同源Nginx片段及完整运行/ready/停止/回滚说明。最终包不含私有env、测试库、上传数据、Git、Darwin依赖或应用源码目录；私有源码构建上下文只给部署负责人。原Node镜像DockerHub读取超时，使用本机已缓存官方镜像定向验证Linux arm64工具链成功，不冒充未知服务器架构。

用户自行部署，本机没有SSH/服务器写入或生产数据库操作。服务器具体CPU架构、应用是首次空库还是现有升级尚待回复。首次空库不能使用本地/test seed，需要正式项目/身份/企业映射/最小RBAC/插件/模型/SecretRef/Agent/Prompt/价格/预算初始化；生产邮件owner亦须另行配置，SMTP4777不能外发。远程SERVER_ACCEPTANCE_PENDING，不能将本机READY、构建或截图写成客户已可访问。详见[部署说明](../../../../ops/ai-itrade-release/README.md)。

产品化收口不新增完整业务模块计数。维持B21工程估计约74%（72%～76%）作为未重新全范围评估的参考；当时实际parentId去重叶卡119/150=79.33%，不是本轮实时率。Linear免费Issue额度已阻塞新卡创建，不删除旧卡或重复尝试，不改完整父卡blockedBy/负责人接收。最终仅在实际范围门禁与干净服务证据完成后将本Task记CODE_VERIFIED/OWNER_CHECK_PENDING；不push、不部署、不自动续批。
