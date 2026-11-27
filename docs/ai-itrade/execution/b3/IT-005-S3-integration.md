# IT-005/S3 当前企业工作台接收

865-164，Run run_ea85fb033593，集成Task `task_9c8a437089a5`，依赖组件Task `task_dd10f37cf281` 和已验API阶段 `task_c439b3af3519`。唯一Worker `ctx_6995c4e2468b` / ITRADE-B3-WORKSPACE，924a78d起点，仅enterprise-workspace目录；候选 `99a580f38a1831388cf45b6cf897e27ffd0ce4ee` 明确STOP、liveness exited且released后，总控从干净dev9401a22精确接收8文件，独占改client-host/adapters及验证注册。

正式 `pnpm verify:task IT-005-D` PASS，`.artifacts/verification/IT-005-D/run-rXQjca/`：36项实际React/受控事件组件测试、4项实际SDK适配器传输/编码边界、组件strict和完整Web类型检查。定向lint、diff与四份基线复核通过。适配器新增成功传输测试第一次漏完整AIJ envelope，修正测试响应success/message后重跑通过；保留先前失败证据，不把网络替身当成真实HTTP。

真实页面仍为 `http://127.0.0.1:4775/ai-itrade`。仅渲染服务端授权的overview导航，服务端目录返回业务home才初选，不用第一家或浏览器历史兜底。选企业后每次重新核验真实会话/目录/context；同时清空两份旧数据，用generation忽略迟到响应。focus重新验证，账号/项目变更不复用旧选择；注销先清除身份与记录，防止重新聚焦竞争。现有测试预览仍分开并标合成。

## 实际浏览器

Orca嵌入浏览器，页面 `847855d7-1474-4fd3-a052-79d022128f41` 与 `986c51cf-86cd-43f9-beca-7a400cd41f4c`，真实Cookie与本隔离库合成账号。未注入认证成功或业务授权结果。

| 检查 | 实测结果 |
| --- | --- |
| A运营账号 | home A、仅A选项、三条授权记录；来源/合成标记可见 |
| A管理员 | 目录A/B，实际选择A→B；新页三条B记录、A来源消失 |
| A普通用户 | 仅A、两条本人/明确分派记录、运营私有记录不出现 |
| B普通用户独立登录 | home B、仅B、两条本人/分派，无A来源 |
| 另一个账号登录后旧标签页重新验证 | 新B身份/目录/记录；旧A身份与记录清空 |
| 加载及迟到响应 | 暂挂一次真实成功响应；加载时0记录/无旧身份；真实logout200后新请求401；再释放旧成功仍保持未登录和0记录 |
| 退出 | 账号菜单Enter打开、退出Enter执行；已退出，旧身份和记录为0 |
| 桌面/窄屏 | 1440/820/390/320实际打开；scrollWidth分别1440/820/390/305，不大于可用宽度；长来源换行，不用裁切隐藏溢出 |
| 未实现动作 | 操作/导出始终disabled，未接指标与其他模块不显示假数据 |

原生select通过Orca select触发实际浏览器change、真实HTTP与受控页面更新。键盘focus/Enter及按钮退出路径已实际执行；**原生弹出菜单的方向键选择仍需人工复核**：Orca发送可信ArrowDown/Enter到select但值不变。另插入无应用监听的原生select，事件isTrusted=true且defaultPrevented=false，同样未移动选项，探针已移除。这是已复现的嵌入浏览器自动化限制，未改组件键盘行为掩盖它，也没有把这项写成PASS。人工可Tab到“授权企业”，方向键选B、Enter确认，再检查顶栏与来源；该人工项归OWNER_CHECK_PENDING，不冒充已独立复核。

基础客户端登录表单偶发Orca Enter未触发提交，改为真实DOM submit按钮.click()后实际登录成功；未直接写Cookie或伪造会话。已有基础登录页的useForm警告保留在浏览器日志，当前企业页面没有新增渲染错误。四档布局、角色读取、真实切企/拒绝接口与迟到清空不依赖该工具限制。

API成功/拒绝和撤权矩阵复用IT-005-C的47项真实证据；不是每次页面重跑全部DB探针。本卡只读工作台CODE_VERIFIED，不表示业务操作、导出、完整门户或经营模块已接通。截图在本地提交后按其实际SHA另存并由父卡整体验收记录引用，避免自引用SHA。无迁移、额外身份/权限/会话/审计真值或锁文件差异；无push/部署，OWNER_CHECK_PENDING。
