# IT-B6-B 营销任务创建保存版本与重登恢复闭环

Linear865-180，Run run_ea85fb033593；候选Task task_97bf4f67fbbd / Dispatch ctx_75f7804dde46，a6d07d2d7e775c764c2fb9e1379bd4776b678155，Writer已明确STOP并释放。总控集成task_3ed2496e6d2d，门禁依赖总控I-179 task_7000e5a49de4，A先行提交4973f9b。原141完整范围/112/113等依赖保持。

新增模块明细与不可变版本，归属只用原ScopedRecord/Assignment；真实严格DTO、范围过滤、事务更新和expectedRevision冲突409。后台所有请求复用原会话、Workspace与插件门禁，成功版本与AuditLog同事务，审计失败时不保存/不导出。最小两表SQL由总控审查后经55440目标保护部署与重复验证；未改旧表或复制归属。六个纯合成企业角色最小授权独立入口重复运行零变更，未覆盖/恢复已有授权，普通用户无export。

正式`AIJ_VERIFY_WRITER=IT-018-B pnpm verify:task IT-018-B` PASS，证据`.artifacts/verification/IT-018-B/run-dVXqxA/`：11 API目标、22 Web目标、共享合同生成、完整Web类型/定向lint、66真实HTTP/PG。完整API类型已在A和集成后复跑PASS。首次候选API测试跨rootDir导入Web导致编译失败，总控改为只读核对冻结选项；只删除该失败构建生成的六个未跟踪model/types编译产物，不改用户文件。

66真实项目HTTP覆盖：两企业三角色创建/列表/详情/修改/版本/刷新重登恢复、独立JSON快照导出；匿名401，跨企业/跨用户/伪造ID/成员失效/邮箱前置失效403，账号停用及旧会话401；普通用户本人和明确分派范围，撤权即时与锁等待后重检；并发同版本一成功一409；原AuditLog安全摘要/版本不可变；临时仅本run审计故障触发器验证创建回滚与导出503，finally已删除触发器/函数。

实际页面`http://127.0.0.1:4775/ai-itrade/marketing`：通过原AIJ会话、授权企业与壳；导航仅服务端实际返回，不在客户端硬编码授权。sessionKey只是原session不可逆UI重置指纹，不是新身份真值。真实页面普通用户创建“B6 页面实测合成设备”→二次保存→reload恢复版本2；无export按钮禁用，生成/发布等仍未接入。1440与390打开，窄屏document/body均390且无越界面板，Tab/Enter/Escape和账号触发焦点返回验证；截图待本提交后按实际SHA复拍到忽略证据目录。

操作地址为本地隔离test，纯合成企业/记录标明；不含AI生成/发布/线索/图像，不关闭141完整父卡。个人文件/原账号能力不改。尚需批末原能力回归和最终服务SHA核对，批次仍进行中；不push/部署。复现使用Node24、pnpm10、已有受保护test-host入口，账号密码仅本机忽略配置。

独立只读D task_b6771ae2c46d及后续task_bee5ef22006c发现并定位迟到下载副作用、inert不能阻止JS下载及内部取消401误清草稿。总控串行整改：宿主每次重验/退出/卸载即失效下载代际，数据返回与sink前双重校验一次性WeakMap receipt；重验隐藏旧界面但保留挂载，内部取消用UI_RESPONSE_STALE/AbortError而非真实401。C也复用同一围栏，不新增认证真值。修复后正式IT-018-B/run-IExCeQ PASS（增加2围栏目标，原66真实HTTP通过），同会话草稿组合目标通过；实际登录页退出→真实登录→工作区服务端导航→营销记录重读已通过。独立D已明确STOP/released，未把只读复核冒充真实跨账号浏览器时序验收，该时序仍由总控继续验证后回写。
