# AI-iTrade 执行队列

Run `run_ea85fb033593`；业务仓 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`；负责人授权本地开发、候选提交、dev串行集成与Linear实证回写，无push/发布。

本地起点 `4fbb1d4630f7d3fba88772ef407a99d43c718f1f`；业务origin未配置，Foundation remote只读。旧Foundation主仓规则按本轮指令定向覆盖，原仓只读。

| 工单 | 状态 | Writer / 候选 Task | 集成 Task | 证据 |
| --- | --- | --- | --- | --- |
| 865-107 IT-001 | AUDIT_VERIFIED | ITRADE-IT001 / task_7c4e72388d67；STOP；候选39287d0 | task_ea1058b0cfa3 | IT-001-integration.md；正式门禁PASS，非完整AT-10 |
| 865-108 IT-003 | BASELINE_VERIFIED | ITRADE-IT003 / task_4d57bdd68030；STOP；候选c0cb28c | task_2d9db36ab0d5 | IT-003-integration.md；正式门禁PASS |
| 865-109 IT-002 | CODE_VERIFIED | 原候选bf77743已STOP；总控接续8be9d24解阻 | task_65f3e6d3ecb8 | IT-002-integration.md；正式门禁PASS；真实HTTP33项、PG9项、目标保护4项；live7项全部PASS |
| 865-110 IT-004 | CODE_VERIFIED | 总控，起点dea100c | task_a28f4e97d71e | IT-004-integration.md；正式门禁与两端浏览器合成账号登录通过 |
| 865-122 | CODE_VERIFIED | ITRADE-IT010-S1 / task_d0366692284e / ctx_c1ac20275759；候选60a64d5 STOP | task_07d7d062d78c | IT-010-S1-integration.md；正式11项/类型/四档浏览器与键盘通过 |
| 865-123 | CODE_VERIFIED | ITRADE-IT038-S1 / task_e776c3ad3519 / ctx_b339eee4ddf1；候选2fcd015 STOP | task_eba8a3f6d270 | IT-038-S1-integration.md；正式17项/类型/浏览器与预览权限检查通过 |
| 865-124 | CODE_VERIFIED | ITRADE-IT005-S1 / task_bf94222d65f3 / ctx_26982b1a93d1；候选1c61895 STOP | task_76159d2ed382 | IT-005-S1-integration.md；正式291项/API类型通过；真实企业适配留128 |
| 865-125 | CODE_VERIFIED | ITRADE-IT045-S1 / task_4119899d7231 / ctx_d983b3d26e5d；候选3e66901 STOP | task_b2a94e8a37e3 | IT-045-S1-integration.md；正式18项/类型/四档浏览器交互通过；真实手机号留129 |

批次出口为OWNER_CHECK_PENDING；Linear Done仅代表本卡实际交付范围验证完成，不代签负责人接收或政府/合同整体验收。

2026-11-27本批候选已在4775/4776运行：Admin `/admin/plugins/ai-itrade`、客户端 `/ai-itrade`，均仅为未配置状态。Next/eslint-config-next16.4.5、Node24.22.3、pnpm10.0.0。严格live检查INCOMPLETE，数据库节点受AGENTS禁令且授权问题尚待答复；109不Done，110及122～125按原前置保留等待。

以上为上一轮历史。当前批次已获独立本地测试库授权，origin 实际已配置 `https://github.com/weiyang86/aij-itrade.git`，无 push 授权。已创建受目标保护的 `127.0.0.1:55440/ai_itrade_test`，37 项迁移和种子重复执行通过。真实认证和授权菜单成功，两个匿名 context 均 401，ready 200；109 已完成运行验收。持续访问端口仍为 Web4775/API4776。详情及命令见 IT-002-integration.md 新批补充。UI 还原与业务接口完整验收不能由宿主通过代替。

本批109/110/122/123/124/125已完成各自授权范围，全部候选Writer STOP并释放；总控逐个正式门禁和本地dev集成，未push。两端原型测试预览 `/ai-itrade/preview`、`/admin/plugins/ai-itrade/preview`，登录交互预览 `/ai-itrade/login/preview` 均为test专用并标明；受保护两端预览先验证真实会话/范围，其他业务菜单不冒充已接通。组件后IT004再跑19项通过。批次停止续写，OWNER_CHECK_PENDING；126～129及父卡完整业务联调保留待办与真实前置，详见 BATCH-20261127-B2.md。

## B3 授权批次（2026-11-27晚）

负责人明确接续原Run，截止2026-11-28 00:00 Asia/Shanghai；23:00不新开大任务，23:15冻结扩展，最多8个≤2有效工程小时实现片段，总有效预算12～16小时含总控验收。主线111/128→112→113，115/126/127/129及117/118/121必要片段按实际前置和剩余时间。允许仅本项目隔离test库最小新增迁移/幂等种子，总控审查并独占执行；无push或部署授权。

| 工单/片段 | 实际状态 | Task / Dispatch / Workspace | 起点与边界 |
| --- | --- | --- | --- |
| 111 父卡 | CODE_VERIFIED（企业归属/只读工作台完整范围） | 总控task_5158ce088805；IT-005-E/run-ZahVkA | 按父卡逐项核对通过；原生popup键盘留OWNER人工项；112独立前置继续 |
| 128 企业domain/真实接入 | CODE_VERIFIED，真实HTTP及页面证据已接收 | task_2dd9885e4e52 / ctx_943ab63e6ce6；完整集成task_116d36b95c77；API阶段task_c439b3af3519 | 候选c221108 STOP；正式173项/API类型/47真实HTTP、164页面通过 |
| 163 归属/种子S2 | CODE_VERIFIED | task_72b0e045911c / ctx_90f65d29cb63；集成task_f45173b0ae41 | 候选1a6ce33 STOP；55项目标+11项PG通过，seed重复0新增 |
| 164 企业工作台S3 | CODE_VERIFIED，原生select弹出菜单键盘留OWNER人工复核 | task_dd10f37cf281 / ctx_6995c4e2468b；集成task_9c8a437089a5 | 候选99a580f STOP；正式36+4项/strict/Web类型/四档页面/真实切企与迟到清空通过 |
| 165 存储/约束S4 | CODE_VERIFIED | task_f34e57fb23e5 / 总控原dev | 924a78d；C1.1合同、4表/38迁移、9PG约束及repository；IT-005-A正式PASS |
| 112 只读预检 | AUDIT_COMPLETE，零diff STOP / RELEASED；父卡Backlog | task_31b280997fac / ctx_90ff45b10562 / ITRADE-B3-AUTH-AUDIT | 924a78d；邮箱/username已实现；手机号可信验证绑定、真实邮件/SMS渠道待接；不越过111依赖 |

首波A/B实际启动后达本机256终端上限，C/D启动失败原因已记录；未盲重试或关闭其他项目终端。C1.1合同、存储片段证据在 `b3/`。当前实现片段计数4：128 domain/接入、163、164、165；只读预检不计实现片段。当前新4表迁移38项及重复deploy成功，不代表真实企业读路径已验收。
