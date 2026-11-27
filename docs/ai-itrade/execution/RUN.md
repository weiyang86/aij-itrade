# AI-iTrade 执行队列

Run `run_ea85fb033593`；业务仓 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`；负责人授权本地开发、候选提交、dev串行集成与Linear实证回写，无push/发布。

本地起点 `4fbb1d4630f7d3fba88772ef407a99d43c718f1f`；业务origin未配置，Foundation remote只读。旧Foundation主仓规则按本轮指令定向覆盖，原仓只读。

| 工单 | 状态 | Writer / 候选 Task | 集成 Task | 证据 |
| --- | --- | --- | --- | --- |
| 865-107 IT-001 | AUDIT_VERIFIED | ITRADE-IT001 / task_7c4e72388d67；STOP；候选39287d0 | task_ea1058b0cfa3 | IT-001-integration.md；正式门禁PASS，非完整AT-10 |
| 865-108 IT-003 | BASELINE_VERIFIED | ITRADE-IT003 / task_4d57bdd68030；STOP；候选c0cb28c | task_2d9db36ab0d5 | IT-003-integration.md；正式门禁PASS |
| 865-109 IT-002 | CODE_VERIFIED | 原候选bf77743已STOP；总控接续8be9d24解阻 | task_65f3e6d3ecb8 | IT-002-integration.md；正式门禁PASS；真实HTTP33项、PG9项、目标保护4项；live7项全部PASS |
| 865-110 IT-004 | READY | 总控 | 待创建 | 109通过，立即执行双端冒烟 |
| 865-122 /123 | READY | 原型/输入只读预检已完成；各自注册worktree接续开发 | 待创建 | 110通过后逐卡接收 |
| 865-124 /125 | READY_WHEN_SLOT_AVAILABLE | 独立路径和席位明确后派工 | 待创建 | 保留Linear实际前置 |

批次出口为OWNER_CHECK_PENDING；Linear Done仅代表本卡实际交付范围验证完成，不代签负责人接收或政府/合同整体验收。

2026-11-27本批候选已在4775/4776运行：Admin `/admin/plugins/ai-itrade`、客户端 `/ai-itrade`，均仅为未配置状态。Next/eslint-config-next16.4.5、Node24.22.3、pnpm10.0.0。严格live检查INCOMPLETE，数据库节点受AGENTS禁令且授权问题尚待答复；109不Done，110及122～125按原前置保留等待。

以上为上一轮历史。当前批次已获独立本地测试库授权，origin 实际已配置 `https://github.com/weiyang86/aij-itrade.git`，无 push 授权。已创建受目标保护的 `127.0.0.1:55440/ai_itrade_test`，37 项迁移和种子重复执行通过。真实认证和授权菜单成功，两个匿名 context 均 401，ready 200；109 已完成运行验收。持续访问端口仍为 Web4775/API4776。详情及命令见 IT-002-integration.md 新批补充。UI 还原与业务接口完整验收不能由宿主通过代替。
