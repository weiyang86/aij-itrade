# IT-B16-M Admin访问复核与客户端审核中心集成验收

Linear865-252；Task task_40bebe06c411；Run run_ea85fb033593。实际开工2026-11-30 23:31:01 CST，硬截止2026-12-01 05:31:01。起点99d5997ad5c3b5b9e982abb84627c84ef18df5ca；产品代码冻结e0c5402bdb1ec8d416b680b24a4feded7ae1a084，之后仅本批验证工具/登记/交接。最终运行SHA、干净状态和同HEAD截图以忽略`.artifacts/itrade-test/B16-final.json` PASS为准，无PASS不声明最终环境收口。出口OWNER_CHECK_PENDING，保留B15负责人待接收；无push、部署或自动续批。

## 两个完整独立模块

| 模块 | 真实地址 | 可操作范围 |
| --- | --- | --- |
| Admin企业只读访问独立复核 | http://127.0.0.1:4775/admin/plugins/ai-itrade/admin-access-review | 原SysUser登录→当前明确manage范围企业→目标SysUser→只读申请→另一有权且非目标/申请人的SysUser批准/退回→原grant实际生效→目标原企业台账可读→刷新/重登。原即时撤权后拒绝，旧申请/批准不能恢复已撤销历史。 |
| 客户端营销/知识业务审核中心 | http://127.0.0.1:4775/ai-itrade/reviews | 原ClientMember会话→当前企业→两类独立分页列表→准确保存版本→原owner独立批准/退回→原业务页面重读同一决定→刷新/重登。批准不等于发布，不增加第二套申请、决定或审计。 |

主入口仍为http://127.0.0.1:4775/ai-itrade及http://127.0.0.1:4775/admin/plugins/ai-itrade。使用本项目合成账号和企业。没有菜单/功能权限的身份不会自动看到入口。Admin grant只增加企业范围，不赠送功能、操作、审核、导出或文件权限。

## 派工、提交与来源

本机只有两空席，实际A/C→STOP释放→B/D滚动；不是四位同时开发。四个注册worktree、Task/Dispatch、起点及允许路径见[批次](../BATCH-20261130-B16.md)与[合同](CONTRACT.md)。四Writer和后续A只读复核均明确STOP、exited/released，五份资源回执及最终worker-list保存在忽略产物目录。只读复核task_1edf7042fd72/ctx_db083b4c2138未发现可复现P0/P1，不冒充独立人员或负责人验收。

| 卡 / 正式名称 | 本地精确提交 | 正式verify:task |
| --- | --- | --- |
| 865-247 IT-B16-A Admin企业访问授权申请与独立复核服务 | ed97e1a | IT-008-L/run-AHuJJq PASS |
| 865-248 IT-B16-C 客户端营销与知识业务审核中心 | 9b6c907 | IT-030-A/run-X8JyMF PASS |
| 865-250 IT-B16-B Admin企业访问授权复核页面 | 90b909e | IT-008-M/run-uQDOBG PASS |
| 865-249 IT-B16-D 访问复核与业务审核中心契约验收工具 | 84806d0 | IT-004-Q/run-Fc7wmi PASS |
| 865-251 IT-B16-M1 原grant与审核门禁公共装配 | 4268024 | IT-008-N/run-LgIF3p PASS |
| 865-253 IT-B16-E 宿主实测缺陷修复 | e0c5402 | IT-008-O/run-eV8O0v PASS |
| 865-252 IT-B16-M Admin访问复核与客户端审核中心集成验收 | 本记录所在提交，实际SHA见final.json | IT-004-R/run-iEGMR8 PASS；最终环境另封口 |

7/8实现片，未用最后缺陷片扩功能。A/C/B目标44/24/28检查；原真实namespace补测后A45；D消费实际生产serializer→原SDK→前端适配，64项合同及10项执行安全。M1原owner/时钟/路由58项、五语导航5项、完整API源码/测试类型、完整Web类型、实际config-only宿主启动；E原grant8项/完整API类型/定向lint。M只复用有效门禁并断言apps/packages从e0c5402未变，没有重跑重型构建或付费套件。

Foundation224a2d3735ca20579b1fe2603bfb228b07a51c16的原grant四文件定向复用，保留来源hash；旧AdminShell、列表/表单、真实认证/CSRF、RBAC、Workspace成员、grant与AuditLog仍唯一owner。新增审核只保存申请/版本/决定元数据。原直接新增、扩权和恢复入口统一拒绝REVIEW_REQUIRED，原CAS即时撤销保持；唯一内部事务能力才可写已复核read。原最终会话批量时钟重检在审计后，避免审计内过期留下grant。原Foundation文件、环境、库及进程零修改。

## 真实验收与失败保留

- `B16-D-live-core.json`客户端marketing/knowledge两组PASS：原准确版本、批准/退回/重放、独立权限和拒绝。首轮Admin传输前置失败保留，不能将该文件整体FAIL写成PASS。
- `B16-D-admin-core.json`仅显式选择admin-core PASS：授权前拒绝→申请/退回→批准→原read grant→原台账200且canExport=false→原CAS撤销→台账404→旧批准409、直接恢复403、新历史申请409。文件整体INCOMPLETE及其余NOT_RUN保持，独立root矩阵覆盖其必要缺项。
- `B16-owner-http.json`8组/48请求PASS：目标身份状态/token漂移，申请人角色/权限/session漂移，原900秒自然到期，限定CID审计内会话时钟失效原子回滚，两真实决定并发仅一201/一409；原grant及插件成功审计故障503全部回滚；两原客户端决定审计故障、原query/review权限及成员失效重检；知识私有V2不覆盖准确V1，停用来源历史拒绝；原CID拒绝审计和历史模型记录/预留不变。18项临时变更精确清理。
- `B16-authority-http.json`2组/19请求PASS：新合成申请人原manage grant永久撤销后批准/退回均404；原账号owner停用本批新目标后旧会话401，本次自有状态经原owner启用后旧会话仍401，未恢复原会话/grant。两个主maintainer保持可操作；不重复执行恢复已撤销测试身份。
- `B16-regression-http.json`4组/25请求PASS：原邮箱会话/企业、营销/贸易/五问/知识/文件/消息、六/八指标、原资讯/共享/PDF保存答案、Admin原台账SQL数量及模型元数据、原配置、匿名/跨身份/跨企业拒绝。定向回归不冒充全部历史UAT。
- 原生Admin真实浏览器申请ec7d5041-ef67-4db7-a800-7ed1778c79f2→独立profile中另一SysUser批准→原nativeTarget read active→原台账200无导出；重新原登录后准确批准历史恢复。390长详情可滚动、Escape关闭后回原按钮，桌面1440/390最终逐张目视。
- 原生客户端营销57da8805-8bbe-4424-bfca-1f862de9767c键盘Tab/Enter批准、知识b7574754-16cb-45af-b89a-67e15c7a8562由另一原有最小知识审核身份退回且publication=null；原业务API读同一决定。真实退出清私有内容→重登两结果恢复，企业A切B服务端空列表且旧A记录消失，再切A恢复。未向任一身份补齐全部审核权。

实际原生观察在B16-native-actions.json、两个native-readback.json；最终同运行SHA的四图路径、真实CSS视口、PNG宽及hash在B16-screenshots-final.json。曾误用响应式切换前ref而返回stale_ref，按新snapshot恢复；曾截图早于Modal动画结束，未当视觉通过，等待实际dialog稳定后重拍。代码实测曾发现详情继承全局dl100px列和原直接拒绝缺特定失败审计，E修正并复验。初始工具语法错误未进入DB/HTTP执行，保留失败，不降低断言、清限流或增权制造通过。

## 隔离、模型与未完成范围

Node24.21.0/pnpm10.0.0/Next16.4.5保持。仅127.0.0.1:55440/ai_itrade_test，原目标guard逐次核验实际数据库、连接身份、专属容器/卷；新增metadata迁移及重复deploy均62项。未reset、复制真实库或恢复历史停用/撤权。凭据在本机忽略配置，不复制Worker、Git、截图或Linear。

B16原owner实读新增模型Run/Trace/请求/Token/计提均0，原39/44槽、used+reserved0.112208元、未结预留0.028384元、1元硬限不变，保留unknown；供应商账单未报告。无新依赖/embedding/图像/短信/外发费用。

父114/113/138/136等完整范围/blockedBy保留。仅SysUser企业read grant审核，不是全部RBAC变更；客户端中心仍ClientMember原审核，不是Admin跨身份三类审核；合成不同账号测试不证明真实人员独立复核或负责人接收。SMS、向量、OCR、三平台真实账号、生产性能/部署/正式UAT仍未完成。原申请会话到期导致申请过期是原安全合同，使用者需重新登录后发起新申请。

按冻结产品范围，工程完成度粗估约67%（65–69%，非负责人验收/生产完成率）；去重叶卡关闭率另由Linear实际parentId全量快照计算，不以提交/工具卡数量提高产品百分比。

## 复现与停止

本仓Node24/锁定pnpm。DB检查`node scripts/ai-itrade/test-database.mjs check`；需要时原`up`，仅审定迁移用`migrate`。状态核验容器ai-itrade-test-postgres/卷ai-itrade-test-postgres-data；停止前核验归属，再`docker stop ai-itrade-test-postgres`，不删卷。

Web/API `node scripts/ai-itrade/test-host.mjs start`，随后`curl http://127.0.0.1:4776/api/ready`须实际READY，浏览器打开授权页面。运行状态见忽略runtime.json的manager/源码SHA及4775/4776监听；只用`node scripts/ai-itrade/test-host.mjs stop`停止本项目已核验manager。SMTP `node scripts/ai-itrade/test-smtp.mjs start|status|stop`，仅127.0.0.1:4777合成收件。

最终从干净提交启动，四图目视后运行`node scripts/ai-itrade/b16-final-check.mjs --execute`生成B16-final.json；只有PASS才将M记CODE_VERIFIED并按独立范围回写Done。保留服务，提前完成即收口，不自动扩大下一批。
