# IT-B7-B AI营销文案生成与结果版本完整闭环

Linear 865-183；Run run_ea85fb033593；实现task_ae2da4cc3372/ctx_aea4438c3d47；总控集成task_f6d75fb52d92，依赖已完成I-182 task_f7b753b01abb。基线e019fda，候选8ab36c705e73acaca82326721a9d629851384b32，原Writer明确STOP并已释放；仅root接收dev。模型公共前置已提交2b2606267d27425360d7d7128b4616a583ad7b6e。

## 实际交付

真实入口 http://127.0.0.1:4775/ai-itrade/marketing 。合成账号进入已授权企业，选择已保存营销任务及其中一种语言，使用原AIJ模型运行链生成文案；刷新状态，审阅编辑并另存不可变版本；历史、刷新与重新登录恢复，按独立导出权限下载准确选定结果版本JSON。图片、发布及线索未接入，继续禁用。生成只使用服务器已保存的源版本；版本冲突409保留输入并要求重新读取。

复用B6会话、账号状态、真实企业/成员及本人或明确分派范围；模型准入和结果提交分别重验。网络等待位于数据库事务之外。请求引用唯一原AiAgentRun/Job/Budget/Trace，不复制执行或成本账本。原结果不确定状态从原run读取，UI明确提示可能已计费，只允许人工确认新的调用；原请求重试继续原键，不自动新建扣费请求。私有模型运行不能经原通用客户AI入口绕过业务权限读取。

总控审查第41迁移：复合来源/运行/范围外键，幂等键，结果版本不可变触发器及头版本约束；通过55440/ai_itrade_test目标保护入口部署并重复执行通过，未reset或改其他库。Prisma只映射此模块元数据，约束以审定SQL为准。schema/module/客户端宿主均由root独占装配。API使用原关联审计，Guard/DTO拒绝也通过固定入口描述符补原AuditLog，不复制审计owner。

## 正式门禁与真实证据

- `PATH=/opt/homebrew/opt/node@24/bin:$PATH AIJ_VERIFY_WRITER=IT-018-C pnpm verify:task IT-018-C`：**PASS**，`.artifacts/verification/IT-018-C/run-IIjjcz/`。17 API目标、营销组件及B6/下载围栏回归、完整API源码/测试类型、完整Web类型及定向lint全部通过，无重型构建。
- `.artifacts/itrade-test/B7-marketing-generation-http.json`：**54实际HTTP检查通过，3次真实供应商生成**，两企业/管理员运营普通用户；生成、同键恢复、审阅版本2、原版本不变、选定版本导出、重新登录恢复；匿名401、跨企业/跨用户/伪造企业与记录403、DTO400、冲突409、失效成员/撤权、普通用户明确分派撤回、原私有AI通路拒绝、审计故障保存回滚及导出零正文。保留首轮53检查证据于`B7-marketing-generation-http-first-pass.json`，不是两份不同模块。
- `scripts/ai-itrade/verify-b7-pages.mjs --execute` 的营销部分实际成功：原生页面真实生成1次，Tab→Enter保存结果版本2，原生下载文件内容一致；真实200导出响应延迟，账号切换重验期间界面隐藏，旧Blob下载0，且不是请求超时造成。重新登录后编辑版本恢复。报告段脚本定位器错误曾使整脚本FAIL；修正后`--execute --resume-trade`接续，营销真实调用证据原样复用，最终`B7-business-pages.json` **10组PASS**。失败原件保留`B7-business-pages-first-partial.json`，未重复收费伪造成功。
- `scripts/ai-itrade/verify-b7-layout.mjs --execute`：**14项PASS、8张双模块截图**，营销1440/390控件与页面无外溢，Tab/Escape可用。候选检查基于2b26062加本批工作区；最终干净SHA与重启后截图在B7最终索引单独标记，不将候选截图冒充干净提交运行。

真实模型Trace提供运行ID、prompt/completion tokens及耗时；供应商费用字段为unreported，不能将其写成实际0元。正式HTTP3次、首轮HTTP3次及原生页面1次合计7次实际上游尝试；另有1次内部快照拒绝、未触达供应商，保守计入请求预留限额。原owner峰值目录价计提与真实账单分开，批末统一汇总。预算硬边界仍≤20请求、项目及Workspace各≤1元，低于本批20元授权。

## 状态、未测与复验

本卡仅营销文案生成及结果版本闭环CODE_VERIFIED；141/142完整营销、112短信、图片/发布/线索等父范围及blockedBy均不改变。供应商超时/限流/未知结果以目标测试覆盖，不能写成对真实供应商故障注入实测。已有邮箱登录/企业/启停/个人文件有效证据复用，最终最小宿主回归和截图见B7收口。

人工步骤：登录测试管理员→营销任务→选择已保存任务→选语言→生成文案→刷新生成状态→审阅编辑→保存新版本→刷新或重登→历史查看→选定版本JSON导出。再次生成可能产生费用，遵守剩余调用预算。凭据只在本机忽略配置，未进入Git/截图/Linear。无push、部署或负责人正式接收；批次出口OWNER_CHECK_PENDING。

## 收口必要权限同步修复

183临时重开：旧UI只以业务operate启用生成按钮，没有同步原workspace.ai.execute/read。root仅从现有服务端host.permissions投影执行/运行读取能力，分别控制新生成与活跃运行刷新；不新设权限真值，不改变服务端原AI或业务门禁。权限变化不重挂载同身份审阅控制器，保留未保存文本；业务审阅保存仍按原operate，导出仍按原export。

正式`AIJ_VERIFY_WRITER=IT-018-D pnpm verify:task IT-018-D` **run-Mp9Ju2 PASS**：48 Web/旧任务/下载围栏目标、完整Web类型、定向lint及5实际权限检查。`B7-model-permission-pages.json`：原真实AI执行grant暂撤，原页面生成禁用、未保存审阅保持；独立纯合成负向任务真实生成API403，原AiAgentRun与预算预留均8→8，没有供应商请求；finally恢复原先有效grant后同一审阅保持，清回原文本后按钮启用但不点击收费。原运行read撤权下活跃刷新禁用由目标测试覆盖，不伪称实际供应商在途故障注入。未变API及7次真实模型/Trace、54HTTP和原生成功闭环证据复用，不重复收费套件。此为原B片段必要修复，不新增片段或关闭父卡；修复提交后本卡恢复独立范围CODE_VERIFIED。
