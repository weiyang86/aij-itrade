# B27 A · 跨境沟通配置与后台管理闭环

正式任务 `IT-B27-A 跨境沟通配置与后台管理闭环`，Orca `task_bf88114d724c`。来源 `d4d530596ebd35d05ce4862d31193ee4d140e8f7`；全机256终端且Run无可回收席位，未启动额外Writer；root为唯一Writer，无Worker Dispatch/worktree，不接管未知任务。

新增专属communication-settings纯合同、Service和原Guard保护的Admin/Client入口；原ConfigurationService只定向扩展固定保护键，复用ScopedConfig、ConfigurationChange、ManagementAccess事务/CAS和原审计。通用resolve/upsert不能绕过专用白名单。Client经原BusinessAccess企业/有效成员/功能权限及固定只读事件返回安全投影，无回调路径、审计或私有配置。未新增schema、迁移、grant、密钥、模型请求或外部消息。

Admin复用Foundation已迁入AdminShell、PageHeading、AntD和原admin.config.manage权限，提供三平台展示标识/站内预期路径/显示开关、原默认语言策略和五语模板。配置保存并不注册Webhook，不表示连接成功。路径/模板严格校验；版本冲突保留输入，重读后明确确认，401/403清空旧配置。

`pnpm verify:task IT-016-C` PASS，证据`.artifacts/verification/IT-016-C/run-86nu37`：实际生产投影/原配置owner目标20 tests、完整API与测试类型、完整Web类型及定向lint。首次正式运行因验证器隔离环境未保留TS_NODE_PROJECT失败；已改为原pnpm filter在API工作目录执行，无改断言，失败保留。真实HTTP、Admin保存重登、Client生效与1440/390页面由M执行；A代码候选通过不冒称完整模块验收或负责人接收。

本卡root写入结束，STOP并交M接续装配；禁止push/部署。B26 OWNER_CHECK_PENDING和外部渠道/平台账号缺口保留。
