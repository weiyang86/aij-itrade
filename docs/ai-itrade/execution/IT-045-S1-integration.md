# IT-045/S1 登录表单接收

865-125；Run `run_ea85fb033593`；总控集成Task `task_b2a94e8a37e3`，真实前置候选 `task_4119899d7231` / IT004 `task_a28f4e97d71e`。Worker Dispatch `ctx_d983b3d26e5d` 在注册worktree `ITRADE-IT045-S1` 从 `7c91b86` 开始，候选 `3e6690188ef56cc3013cf0961d3c070b43a1ed07`，仅login-form目录9文件，STOP且已释放。总控从干净dev `4eb03065d2ab500d7d74b24345d798a516f37c4f` 精确接收。

按Brain定稿实现品牌/左侧故事/能力标签/右登录卡、邮箱和国际手机号、区号、密码显示及提交状态。复用冻结contracts并保留纯受控回调；不写Cookie/Token/角色/本地账号，不跳转或自行建立会话。邮箱/国际号码只做格式归一，密码不trim；字段错误焦点、tablist键盘、pending防重、迟到结果失效及错误脱敏见目录README。

总控新增test专用 `/ai-itrade/login/preview`，页面持续标注“合成表单交互预览，不发送登录请求，不创建会话”，可测试两种方式。回调仅内存计数及返回明确失败，不读取/记录凭据，不导入fixture、不调用认证服务。非test环境notFound。真实AIJ客户登录仍是 `/client/login`，真实手机号接入与授权企业门户未在本卡实现，留865-129。

正式 `AIJ_VERIFY_WRITER=IT-045 pnpm verify:task IT-045` PASS，18/18及严格局部类型，证据 `.artifacts/verification/IT-045/run-exhkQE/`。总控全Webtypecheck、定向ESLint及diff检查通过；原四份冻结hash不变。全部组件接入后 IT004 再跑19项PASS（`.artifacts/verification/IT-004/run-evLLrx/`），真实会话/401/403/关联审计仍通过。

Orca浏览器实际验证：

- 320/390/820/1440四档scrollWidth分别305/375/805/1425（扣除15px纵向滚动条），均不横向溢出，输入16px；320手机号两字段仍在卡片内。桌面/窄屏截图视觉检查通过；宿主局部隔离Foundation main最大宽度与section外边距。
- ArrowRight从邮箱切手机号，Home返回邮箱、End选手机号，焦点与aria-selected一致；切换清空密码和旧错误。
- 原生Enter空表单显示字段错误并聚焦首个无效字段，不调用回调。有效国际号码提交后pending=true、按钮/字段禁用；同一pending期再Enter未重复调用，失败后password清空、alert获焦且可再次提交；两次独立有效测试总计2次回调。
- Space切换显示密码有效。注册/忘密/语言仍禁用说明，不提供演示免密成功。
- Orca虚拟viewport后的坐标click/mouse落在HTML而非按钮，页面事件探针确认工具坐标偏差；没有把这次无效点击记为组件通过。改用真实键盘和按钮原生DOM click触发表单，submit与pending/失败路径通过；未改组件逻辑掩盖工具问题。探针仅浏览器内临时状态，刷新清除，未写入产品代码。

本卡无DB/接口/权限码/迁移/锁文件变化，无真实手机号认证或企业数据验收声明。组件CODE_VERIFIED，关联父卡/865-129保持未完成。批次OWNER_CHECK_PENDING，仅本地提交，无push/部署。访问 http://127.0.0.1:4775/ai-itrade/login/preview 。截图与最终SHA映射在本机忽略证据目录。
