# IT-B28-C 原型插件后台与项目品牌适配

Task `task_b84be1e63dab`，root唯一Writer。原AdminShell/ITradeAdminFrame、AntD和原PageHeading定向装配，原型布局依据：A1795–1850导航分组、A5750–5845插件工作区；实际打开原型并目视，未使用其演示账号、浏览器授权或模拟统计。

侧栏按权限管理、业务管理、AI能力中心、基础配置、运行治理、扩展及插件分区呈现，只重排服务器已返回的实际叶节点。未知自定义入口保留原层级，不添加未授权链接。原drawer/键盘/焦点返回和身份快照保持。

插件各真实页面共享项目标题、当前管理员及栏目导航：概览、设置、企业账号、访问复核、运行、渠道、营销、贸易、活动、线索及审计。旧B4概览的十二个禁用占位栏目不再作为真实项目入口；独立测试预览仍保留并明确标注。概览复用原各功能企业目录/台账总量，不用角色或权限数量推导业务指标，不把不同功能grant并集当作全企业授权。

登录页采用AI-iTrade深蓝品牌与原browser-login/session/CSRF，原用户名密码、请求、限流及错误合同保持；sidebar、项目工作区、首页和metadata不再展示旧Foundation品牌。技术标识、来源声明与许可证不改写。客户端门户仍有独立成员会话。

`pnpm verify:task IT-050-C` PASS（.artifacts/verification/IT-050-C/run-NAVNCS）：原React/Next壳与drawer10项、旧概览隔离/授权链接29项、完整Web类型、定向lint。真实页面和新导航在M环境验收，候选通过不等于负责人验收。没有数据库或权限写入、新模型或外部请求。

总控串行装配，未启动Worker或占用新终端，无其他Writer。OWNER_CHECK_PENDING，不push/部署。
