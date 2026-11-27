# IT-038/S1 Admin 概览组件接收

865-123；Run `run_ea85fb033593`；总控集成 Task `task_eba8a3f6d270`，依赖候选 Task `task_e776c3ad3519` 与已完成 IT-004 `task_a28f4e97d71e`。原 Writer Dispatch `ctx_b339eee4ddf1` 在独立 worktree `ITRADE-IT038-S1` 从 `dea100c` 开始，仅交目录内 8 个文件，候选 `2fcd01597a83b54ba75e05781988b1f2bc8af20d`，明确 STOP，已释放席位。总控从干净 `dev@7c91b8625c3cf3d02fb8133ecbae928f5c53198e` 精确接收。

按冻结 Admin 原型项目概览实现 13 栏目外观（其他 12 栏目禁用）、主环境/4项统计、5项业务记录、最近操作、资源与底座入口，以及受限企业权限表。独立显示模型绑定当前身份/请求/权限上下文版本；null 表示未接入，确认 0 与 null 分开。概览不是客户端经营工作台。实现/类型/具体测试见组件目录 README。

总控装配在现有 AIJ AdminShell 内，保留原真实会话和权限检查。真实入口 `/admin/plugins/ai-itrade` 使用实际 context；尚无业务统计、企业映射和全局业务可见性决定，默认受限，只显示未接入企业表，不灌入 fixture。测试专用 `/admin/plugins/ai-itrade/preview` 先通过真实 AdminShell 权限及插件 context，再显示明确标注的合成概览；非 APP_ENV=test 返回 notFound。没有凭合成身份授权，预览的业务动作仍禁用。

总控仅改本插件宿主/页面/局部 CSS、AdminShell 的插件子路径标题识别和正式验证注册。浏览器发现 Foundation 首页全局 section margin 和 dl grid 污染插件布局，在宿主 CSS 边界重置，未改公共全局 CSS、组件候选或其他页面。去掉产品页面不必要的已配置工程提示；失败由现有权限壳与组件状态明确处理。无 DB/schema/权限码/接口/锁文件变化。

实测：

- `AIJ_VERIFY_WRITER=IT-038 pnpm verify:task IT-038` PASS，17/17 真实目标测试和严格局部类型检查，证据 `.artifacts/verification/IT-038/run-HJXE1H/`。Worker 之前 Unknown task 的失败如实保留，正式注册由总控补齐。
- Web 全量 typecheck、改动范围 ESLint、diff 检查通过；真实 live 7项通过。Worker 缺本地包 dist 的全 Web 检查失败未冒充通过，由总控已有独立构建环境实跑补齐。
- Orca 浏览器实际加载合成概览，1440 桌面和390窄屏视觉检查通过；390 下 document scrollWidth=390，四统计与业务/操作布局均单列，其余12栏目均disabled；局部卡片 margin=0，记录列表恢复原型行布局。桌面内层保留蓝灰原型，外层保留AIJ底座管理壳。
- 切回真实入口，当前账号访问范围与授权企业数据未接入真实显示；不输出全局统计或合成数据。
- 预览未登录时实际重定向 `/login`；合成未授权管理员3真实登录后，预览显示“你没有访问此页面的权限”，不渲染测试企业/统计；合法运营账号2可加载预览。未绕过后端接口401/403。

可打开预览：http://127.0.0.1:4775/admin/plugins/ai-itrade/preview 。截图存于 `.artifacts/itrade-test/screenshots/`；截图与最终集成 SHA 的映射在该忽略目录的预览证据中。凭据仍只在本机忽略配置。正常登录可能按宿主会话策略失效，需要重新登录，不自动伪造或延长会话。

本卡完成的是组件及其测试预览，状态 CODE_VERIFIED；真实统计/业务企业、动作接口、审计完整联调继续由865-127按前置验收，不关闭其父卡。下一步接收865-122；865-124/125分别在独立路径开发。批次 OWNER_CHECK_PENDING，未push或部署。
