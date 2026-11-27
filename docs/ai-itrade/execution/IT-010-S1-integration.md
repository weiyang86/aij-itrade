# IT-010/S1 客户端主壳接收

865-122；Run `run_ea85fb033593`；总控集成 Task `task_07d7d062d78c`，依赖候选 `task_d0366692284e` 和已完成 IT-004 `task_a28f4e97d71e`。原 Writer Dispatch `ctx_c1ac20275759` 在注册 worktree `ITRADE-IT010-S1` 从 `dea100c` 开始，仅 shell 目录13文件，候选 `60a64d517f30b762c9df70e38d8447ca059fc35d`，明确STOP并释放席位。总控从干净 `dev@ce0f62718adcdbca89c3a6ce38f50c13b3b1e7a0` 精确接收。

交付按冻结Brain定稿的深蓝侧栏、品牌、八项顺序元数据、浅蓝工作区、搜索/当前范围/语言/通知/账号顶栏和始终可见的当前企业提示。只渲染输入中的获准导航；真实 context 当前仅工作区概览，未凭演示菜单额外授权。只有明确企业映射输入才写当前企业，无企业映射时显示当前空间及待配置提示。纯组件不fetch、不存token/角色、不实现业务接口。

总控在原 `_host/client-host.tsx` 保留真实 Cookie me、授权 Workspace 列表、受保护 context 与登出请求，装配新主壳。真实入口 `/ai-itrade` 仅显示一个后端授权菜单及真实当前空间，指标保持未接入。测试环境专用 `/ai-itrade/preview` 先完成真实客户端会话/合法范围context，再显示单独合成八菜单fixture；所有八项仅用于样式核对且禁用，固定说明业务尚未接通。非APP_ENV=test页面notFound，不合并fixture与真实context。

验证结果：

- `AIJ_VERIFY_WRITER=IT-010 pnpm verify:task IT-010` PASS；`.artifacts/verification/IT-010/run-jl0iFn/`，11/11实际目标测试、严格局部类型通过。Web全量typecheck及定向ESLint通过，补齐Worker独立工作区缺其他包dist未能完成的全Web检查。
- Orca真实浏览器1440/820/390/320四档预览scrollWidth均等于窗口宽度。1440侧栏251.195px、顶栏63.992px；820侧栏57.594px/顶栏45px；390/320侧栏44.195px/顶栏46.797px，与局部原型单位一致。窄屏当前企业提示仍在主内容可见。1440与390截图均已视觉检查。
- 真实Enter打开账号浮层、Escape关闭，dialog数归零并恢复账号触发器焦点；Tab转到返回真实工作台，Enter原生导航成功。未接入的通知、语言、搜索、八项预览菜单保持禁用，不产生假成功。
- 切回真实入口后，320宽度scrollWidth=320，仅一个工作区概览链接，真实合成运营身份/青川国际贸易合成测试空间，企业映射尚未配置；不残留合成8菜单说明或企业身份。

主壳/宿主没有改API、DB、权限码、迁移或锁文件。真实会话和拒绝门禁复用已通过IT002/IT004，后续实际企业成员映射、菜单、界面语言/通知等按865-126/128前置验收；本卡不关闭父卡或宣称其他业务模块完成。当前只提供定稿主壳，没有迁入客户端经营工作台内容。

访问：http://127.0.0.1:4775/ai-itrade/preview （登录后的测试预览），真实入口 http://127.0.0.1:4775/ai-itrade 。截图与对应集成SHA在本机忽略目录 `.artifacts/itrade-test/screenshots/`；凭据仅本机忽略配置，未提交。状态CODE_VERIFIED，OWNER_CHECK_PENDING，未push/部署。
