# IT-018-A AI 营销工作台受控组件与交互验收

Linear865-178，父141。起点04ffa363，task_a0d480131769/ctx_bb8b92464ffd，注册worktree ITRADE-B5-MARKETING；候选a88228b286d1ab408008d21fcbd9c5c36c0e720f仅marketing-workbench目录8新增文件687行。Writer目标9/9、局部strict、lint与diff-check PASS，明确STOP/released后总控task_671926bb1f1e在71ab1d4串行接收。

冻结原型AI-iTrade-Brain.html营销区（C3759起）定向还原企业/产品、市场/国家/语言/目标、多步骤、任务详情和版本结构。受控props/事件，企业/版本按宿主输入过滤，不能凭UI获得服务端授权。无fetch、localStorage、另造账号、模拟保存/模型成功。缺保存/生成/发布API持续禁用并解释。步骤仅查看；返回保留输入，企业切换清草稿，历史版本若与新输入不一致会标明。

总控只扩展现有APP_ENV=test的/ai-itrade/preview，保留先有真实会话/企业上下文可用的门禁，在合成预览壳中加受控画廊。所有原业务导航仍禁用，未登记业务菜单/权限/受保护路由。页面明确“组件验收 / 合成输入 / 接口未接入”，合成企业及可选历史版本与真实数据隔离；展示历史版本必须显式勾选，固定注明组件输入而非模型或保存结果。正常/空/加载/失败/只读切换仅组件验收控制，不模拟后端认证。

正式 `AIJ_VERIFY_WRITER=IT-018-A pnpm verify:task IT-018-A` run-6KuXMX PASS：9目标、完整Web类型、定向lint。首轮空prerequisites被执行前拒绝，补标准Node24/锁定pnpm及独立安装核验后通过，保留失败run-JjNS3K。

实际浏览器9组检查通过：test标签与既有登录门禁；输入无效不能前进；实际输入产品与三类选项/目标后原生Enter下一步；返回值保留；显式合成任务版本展示与选择；发布/生成仍禁用且无假成功；加载/失败重试/无企业/只读；换到宿主只读企业清草稿且不可编辑；1440/390无横向溢出。报告B5-marketing-browser.json。原生details未列入interactive快照，驱动改用已核验summary选择器；读产品误选壳搜索框的断言修正为实际产品控件，未把驱动失败写成产品成功或删失败日志。

地址 http://127.0.0.1:4775/ai-itrade/preview#marketing（需有效客户/企业会话，仅test）。这是可操作独立组件，接口未接入；未验证真实营销保存/生成/发布、跨企业业务API或141完整范围。112→113、117→141及其他真实前置保持，父141不Done。无DB/schema/权限码/锁变更；共享预览装配由总控独占。最终截图及集成SHA见B5清单。本片段CODE_VERIFIED，批次OWNER_CHECK_PENDING，无push/部署。

06:18最终图片复核发现Foundation全局dl栅格使详情标签被挤成竖排。178临时重开；仅在本组件.summary显式display:block，恢复自身逐行布局，不改全局CSS。正式IT-018-A/run-nExhzy（原9目标/完整Web类型/lint）PASS；实际1440/390两组详情dl均block、标签列宽至少64px，B5-marketing-layout.json PASS。其余交互与API边界不变，仍原片段必要修复。窄屏贸易步骤为明确的内部横向滚动，浏览器真实viewport截图与DOM边界确认可用；不把工具全页拼图的截图裁边当成产品溢出，最终采用viewport截图。
