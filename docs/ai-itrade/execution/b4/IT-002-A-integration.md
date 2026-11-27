# 865-169 Admin外壳与分组导航

Run run_ea85fb033593；Writer task_0e0ae05714c2 / ctx_ccc31d1ef243；注册worktree ITRADE-B4-ADMIN-SHELL，起点260e8f3，候选7830979，明确STOP/RELEASED。总控task_9abb8940dca5在705aeb3串行接收。

从只读Foundation224a2d3定向适配导航/外壳，来源和私有使用限制保存在组件SOURCE_NOTICE.md。未批量同步Foundation，未改其文件/环境/进程。独立CSS module提供224px深蓝侧栏、分组折叠、图标、顶栏、同一授权树的当前项/面包屑和窄屏抽屉；公共AdminShell仅换渲染、局部蓝色主题。菜单仍来自原后端，未补静态授权菜单。

保留原refresh/session/permissions、CSRF request、401与403分支、userId+csrfToken Provider key、身份变化清空、复核密码401后原会话核验、退出和过期拒绝。Frame无网络/身份存储，不改变children权限判断；空快照传空菜单/空身份和安全状态内容。没有改globals.css、认证服务、数据库schema或依赖。

正式 `IT-002-A/run-1pSnqr` PASS：10项真实React/Next Link渲染及菜单/抽屉边界、组件strict、完整Web类型和定向lint。Worker的合成预览与焦点模型不充当真实认证证据。

总控真实4775页面12项PASS，见`.artifacts/itrade-test/B4-admin-shell-browser.json`：1440px的7个实际授权链接、当前项和面包屑、Enter折叠/展开；390px无页面横溢、Enter打开实际抽屉、背景inert、Tab/Shift+Tab留在抽屉、Escape关闭并返回开关焦点、Enter进入真实字典页后关闭抽屉。第一次即时采样在requestAnimationFrame归还焦点之前失败，保留failed报告；等待实际焦点条件后重跑通过，未为测试修改实现。

额外实际回归：客户详情输入错误复核密码后保留/auth/clients与7个菜单、密码清空、可重试；同会话正确密码重试后列表读回停用，随后重新复核启用并读回正常、密码再次清空。纯合成外部人员原状态已恢复，旧会话不复活。测试最初等待已因状态切换而卸载的成功文案超时，改核实真实列表/详情状态，不伪报原等待通过。写前均重验隔离test目标。

实际退出成功回/login；再直接访问字典页仍回/login、0菜单/0行。此前同浏览器上下文换成无权账号时旧管理数据与导航已清空；B卡同页拒绝/API401/403与撤权证据复用，B3服务端状态/会话实现未改变。浏览器不同page不能当独立Cookie上下文，身份场景顺序执行。

真实入口 http://127.0.0.1:4775/admin/plugins/ai-itrade 和六个/auth核心页面。已检查桌面深蓝壳截图；提交后补带实际SHA的桌面/窄屏截图。概览主体完整结构由171单独接收，本卡不代表业务统计/配置、112或后续父卡完成。无push/部署；OWNER_CHECK_PENDING。
