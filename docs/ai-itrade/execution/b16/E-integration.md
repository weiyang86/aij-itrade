# IT-B16-E 宿主实测缺陷修复
Linear865-253；Task task_6710fc595e97；root唯一Writer；B16第7/8片；起点4268024。

实际1440桌面目视发现审核详情dl继承全局100px列导致长ID过窄，组件模块CSS显式两等分minmax(0,1fr)，≤550px一列；没有改公共globals或ClientShell。实际390/844目视通过、原生Tab/Enter保存一条营销审核后焦点回H2且原API重读同一决定。操作实测时部分导航会复位CSS viewport，已读回并区分1108桌面交互与390截图，不伪称所有操作都是1440。最终同HEAD1440/390截图由M重新采集。

原grant直接扩权拒绝已403，但原policy拒绝缺特定拒绝审计：新增ReviewedGrantRequired类型，仅该策略拒绝与原CAS冲突在事务回滚后按原owner重新授权、记录原workspace_admin_grant_rejected/CID/reason。不扩大权限，不重做grant或审计；原即时撤权保持。真实HTTP已查得REVIEW_REQUIRED失败审计。

正式IT-008-O/run-eV8O0v PASS：原owner8项目标测试，执行/故障工具安全回归、完整API源码及测试类型、定向lint。原copy服务的B16测试专用初始化仅额外允许一个新合成driftrequester用于原grant撤销验收，不面向Controller/Runtime facade，依旧必须实读ai_itrade_test身份、合成企业与固定test账号。从原owner创建其最小manage测试范围后，经原HTTP owner永久撤销，不恢复；两个可操作主maintainer保持。未向任何普通角色或既有账号追加权限。

实际专项B16-owner-http.json PASS=8组/48请求：目标名称/状态/token漂移；申请人角色/权限/session/token漂移；真实原900s会话自然到期后拒绝；成功audit内限定CID时钟失效导致metadata/grant/audit原子回滚；两真实决定并发仅一201/一409；原grant与插件audit两类故障及营销/知识决定audit失败503全部回滚；ClientMember原审核/query权限和有效成员每请求重检；已存V1不被私有V2覆盖、来源停用后历史拒绝；原CID拒绝审计与模型记录/预留数不变。18项临时状态/故障精确清理。工具初版重复const语法错误发生在任何执行前，修正后才执行并PASS，未计入成功。

B16-authority-http.json PASS=2组/19请求：新申请人原manage grant经原owner撤销后批准/退回均404；原账号owner停用新B16目标后旧会话401，本次自有测试变更经原owner重新启用后旧会话仍401，未恢复session/token/grant。未激活原历史停用账号。此额外撤权脚本故意不幂等恢复其已撤销权限，不重复跑；原主seed两次changes=[]，已有密码/身份状态不重置。

所有新增模型调用/费用0；原历史与unknown/预留不清理。上述为root自查，未冒充独立代码复核或负责人验收。Admin完整原生申请/批准、客户端知识原生、最终回归/封口仍由M执行，不提前标整模块Done。
