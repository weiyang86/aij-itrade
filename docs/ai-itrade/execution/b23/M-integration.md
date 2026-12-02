# IT-B23-M 客户门户五板块装配与真实验收

B23 起点为干净本地 dev `844e37664f6b07e97098935a62abb9c4f9120227`，实际开工 2026-12-02 10:43:14 CST，本地截止 14:30，保留客户 18:00 服务器期限。B22 `task_0d3e06a84b97` 的 CODE_VERIFIED 与 OWNER_CHECK_PENDING 保持。M Task `task_7772b1240345`；无 push、服务器操作或续批。

## 实际交付与操作

本地 Web `http://127.0.0.1:4775`、API `http://127.0.0.1:4776/api`，为编译后的生产 Web + 原隔离 TEST API，不能称为生产数据库或服务器验收。客户端使用原邮箱登录页；现有纯合成账号口令仅按用户请求在最终私聊提供，不存 Git、截图或 Linear。

|实际入口|已接功能及操作|准确边界|
|---|---|---|
|`/ai-itrade`|经营工作台，7/30/90 天八项真实处理量，选择指标/最近记录类型打开同 asOf 原明细|不填收入、ROI、成交量或风险待办假数|
|`/ai-itrade/analysis`|经营概览、五个预设业务问数、原本人历史与原模型入口|旧 V1 快照/Prompt 不改；本批不重复付费运行五问|
|`/ai-itrade/rag`|知识问答/资料目录/分块索引；选择准确来源，主动提问，读取原答案、历史、引用及 PDF 页码|分块词项检索；需要原资料词项命中，不是向量或跨语言语义检索|
|`/ai-itrade/lakehouse`|本人导入批次、真实逐行结果、原知识准确版本、持久索引引用及原失败行修正|数据治理工作台，不是新建物理数仓；本页统计与服务端总数区分|
|`/ai-itrade/communication`|原访客询盘三栏收件箱、必要联系人信息、沟通草稿/跟进历史、原营销任务回链|备注保存不代表外发；WhatsApp/邮件未配置，按钮关闭|

所有路由保留当前 `enterpriseId`，刷新和重登重新走原会话、目录、成员、企业与记录权限。后台仅在原可信企业 context 成功后，通过 `AI_ITRADE_PORTAL_WORKSPACES_ENABLED=true` 提供菜单投影；菜单不产生 grant 或操作/审核/导出/模型权限。旧设置的显示白名单仍有效。未授权来源和文件继续原 owner 独立重检。

## Writer 接收与精确改动

实际开工只有两席：A/B 并行，A STOP/exited/released 后 C 补位，B 释放后安排 R 只读复核；没有声称四实现 Worker 同时运行。所有开发 worktree 从上述本地 SHA 由 Orca 注册。A/B/C/R 均有明确 STOP、succeeded、exited、released 回执；没有控制 Worker 终端或关闭其他项目。

- A `task_4fdeaec69dd5` / `ctx_1a54ebe59843` / ITRADE-B23-A：仅 operating-workspace、analysis-decision。patch SHA256 `4d3db5b8e5509dafdf7b81cc78babbf253725e3a23d50a1b31e48395b4572b15`。
- B `task_bd5613451443` / `ctx_55df9ed79df4` / ITRADE-B23-B：仅 knowledge-portal。patch `4a47bd11a812ca0273c60a2a8a86015943da9201a96ff26c057a1c3c6db2a676`。
- C `task_4e7e4f399d42` / `ctx_2173c145857c` / ITRADE-B23-C：仅 cross-border-communication。patch `4787905fd48e99c4a1c0a56b4ae69a57faebc7fe20bba489392ab150b76c8389`。
- R `task_0b4aa27ecbc6` / `ctx_741318552e78` / ITRADE-B23-R：只读报告 [R-review.md](R-review.md)，不是负责人或真实人员独立验收。

Worker 没有独立依赖时只交精确 patch，没有伪造类型/lint/SSR 通过。总控在确认 STOP 后逐个接收，并使用本仓独立依赖执行正式门禁。A/B/C 原交接见各 candidate 文档，保留其当时 NOT_RUN，不反填 Worker 当时已验收。

逐卡本地提交：A `07df4a7b0ae4349128f385014a42e1200b70f562`、B `65e6584637a06639f35ddde9edfa746582528348`、C `216ab0579e04bb545beb2e0373b5f4a6689e6b0e`。M最终提交为其后当前干净HEAD，以runtime/B23-final记录读回。

M 独占公共 host、导航、受校验企业 URL、新路由、原问答错误提示、验证 registry、原测试宿主 selectable dist、私有功能开关、生产 env 模板与证据。无业务表/迁移、DB 直写、依赖/锁文件升级、Foundation 修改或新授权。唯一业务修改是通过原 LeadApi 对合成线索保存一条人工跟进。

## 复核修正和限制

R1：实际原修正行选择器初次进入即打开修正页签；根选择变化清除本地旧行快捷选择，未通过 remount 整个门户兜底。已用真实失败行 `8c33a9a9-56b7-4615-963a-aba99be84fbb` 原接口和页面核验。

R2：同身份后台收起时保留已访问原 owner 树的位置，以 hidden/inert 隔离；拒绝、身份或企业变化仍卸载。原目录/修正 owner 本身的 blur/visibility 隐私清除保持，不承诺后台切换保留其敏感输入。同页 RAG 页签切换实际保留问题输入。

R3：原索引 owner 没有可靠 indexId 深链合同，本批没有假装精确定位该索引。湖仓列出真实索引标识、版本和摘要；由“知识检索”进入原分块索引页签继续核验。精确索引深链仍是可用性后续项。

真实页面发现词项不足的提问会被原策略拒绝，未消耗模型槽；未改低原 minimumMatchedTerms/coverage。增加准确提示，说明原文相关词项及跨语言限制。真正验收问题为 `Contract warranty?`，没有用手工答案冒充模型结果。

## 正式质量与真实证据

正式 task registry：A IT-022-K、B IT-014-F、C IT-028-A、M IT-049-B，标题逐字使用 Orca 正式名称。正式 verify:task、局部 strict、完整 API/Web 类型、精确定向 lint、实际 API/Web 构建通过，详见忽略 `.artifacts/verification/` 与 B23 日志。

真实 HTTP 27 项：当前五门户授权菜单、八项同 asOf 指标分别与可访问明细 total 一致；五组匿名 401、跨企业 403/404；原线索详情及问答历史可读。八项实读为 30/24/37/6/25/37/4/3；不将这些合成记录解释为实际经营成果。原普通用户/分派/撤销和历史安全门禁未修改，复用 B12～B22 证据；没有再次停用/增权制造通过。

原生页面：五入口真实首次加载，dashboard 明细，analysis 预设问数页签，RAG 保存答案/准确 PDF 引用/Escape 焦点返回/页签输入保留，湖仓真实批次与修正深链，沟通跟进保存/刷新及真实源任务跳转。console 无条目。跟进原 revision 2→3，状态保持 contacted；旧 revision PATCH 409、数据不变；原审计 `cmx5knvop001mnfdmihi5tmk0`、CID `6cff89e0-182c-424a-99a0-a1d955b472e0` 与同一原持久记录一致。

本批真实模型 1 次：问题 `cmx5klx3b0013nfdml8e2zosb`，Run `bfe4eb80-f91a-45a1-b44b-6822fb7cb805`，Trace `55ed58b4-7deb-4887-a3bd-009f130a4550`，282 input /75 output tokens，原模型 succeeded/settled，已保存回答“合同保修期为十年”。引用原文 UTF-16 51–71；真实分块 0–163，PDF 第 1、2 页，准确源 v1/索引 v5。

预算原 49/68→50/68；新增内部计提 0.001164 元；累计含预留 0.135946 元，历史未结预留 0.028384 元保持。供应商账单未报告，未把内部计提冒充实账。不提 cap、不清 unknown/预留、不改账本。其余页面/历史/导出复用旧 Run，预留客户新生成余量。

最终截图必须来自干净已提交 HEAD，runtime.sourceSha 同步，1440/390 CSS 视口读回、PNG 逐张目视和重登回读。最终精确 SHA、截图路径/物理宽及实际完成时间以 `.artifacts/itrade-test/B23-final.json`、`B23-screens.json` 为准，不以本记录自己的提交 SHA 自引用。

## 环境、交付和未测

原本机隔离 DB `127.0.0.1:55440/ai_itrade_test`、本项目 SMTP4777、Web4775/API4776 保持。没有新的服务或迁移。启动前需已验证的原 TEST 配置；从业务仓执行：

```sh
env AIJ_NEXT_DIST_DIR=.next-b23-customer node scripts/ai-itrade/test-host.mjs start --production
curl -fsS http://127.0.0.1:4776/api/ready
node scripts/ai-itrade/test-host.mjs stop
```

stop 仅原管理 PID/出生时间/cwd 校验通过才停止自有 Web/API，不停止 SMTP、DB 或其他项目。原 DB/SMTP 状态及停止方法沿用 B22 和原隔离环境记录，不另启第二库。

部署负责人使用 [部署说明](../../../../ops/ai-itrade-release/README.md)，从最终干净 HEAD 重新生成私有 sealed context。B22 Linux ARM 镜像构建/生产 preflight 是有效工具链证据，不能冒充含 B23 新 UI 的镜像或服务器验收。生产首次空库初始化与升级合同不同；未取得实际架构/初始化交接前不运行服务器或生产迁移，不把本地账号和测试库复制到生产。

外部三平台/实时沟通、向量 embedding、物理数据湖仓、聚合风险/收入指标及服务器验收未完成，保持原正式父卡范围/blockedBy/状态。Linear 新卡创建已知配额限制沿用；回写项目实证，不新增重复卡或关闭父卡。实读169卡、19 parentId父节点、150叶卡，119已完成，叶卡关闭率79.33%；工程完成度沿用约74%的冻结范围估计，不因门户数量虚增。

出口 OWNER_CHECK_PENDING，负责人验收/客户服务器验收仍待完成；不 push、不部署、不自动续批。

最终目视修正：首轮6ada747截图显示窄屏展开组子项被挤成竖排、湖仓主按钮色彩受宿主级联覆盖；未将该截图集标PASS。M在全部Writer已STOP后修正窄屏图标轨（保留原aria-label/title及键盘焦点提示）及主按钮特异性，重建、重新提交并从最终干净HEAD重拍；旧图归档为目视失败候选，最终SHA以B23-final.json为准。
