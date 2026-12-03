# B31 集成交接：环境阻塞，未完成最终验收

2026-12-03，base21b598c；总控task_ab71ef1f9c26。root唯一Writer。A/B/C正式代码目标门禁通过，仅为候选；M未CODE_VERIFIED。没有新增完整业务模块或关闭任何父卡。B30 OWNER_CHECK_PENDING保留。

实际完成的接线、范围及限制见A/B/C候选记录和CONTRACT。首次API+Web生产构建通过，`.next-b31-customer`；后来必要的WTO请求头及来源边界修复尚未重建。当前缓存构建与源码不同，**不得用于最终交付或同HEAD截图**。

本项目测试库曾在Docker重启后停止，经原`test-database.mjs up`核对原容器/卷/身份后恢复。16:00 CST用原`withTestDatabase`目标保护执行必要最小schema并重复验证，未reset、复制库或改授权。其后Docker再次不可用：目标保护先报Docker API500，随后`/Users/lei/.docker/run/docker.sock`不存在。17:22首次明确报告中断并请求恢复，之后只读复核仍失败。未操作其他项目容器、重启全局Docker、换库或绕目标保护。

本项目Web/API已为构建停止，最终READY和可访问状态未确认；不能把历史READY当当前服务。SMTP4777归属未核验的历史缺口保持，不控制该监听者。

恢复前：仅离线类型、定向门禁、lint、自查和交接。恢复后必须重新核验HEAD/工作区/Writer，再按原入口核对DB、重新编译API/Web、从提交HEAD启动、核对runtime.sourceSha及READY，重验真实资讯任务、配置CAS、资料快照、统一问答的真实答案/引用/历史与拒绝路径、原生重登、1440/390逐张目视及console。未完成的HTTP脚本目前会真实失败，不能降低断言；POST成功201沿实际Nest合同，不改为假200。

模型读取：16:00 CST原owner实际54/68，含预留0.154336元、未结0.028384元；16:35再次读回新增0。这些是读取时点证据，不是最终结算。末次原生请求遇停机，Docker恢复后必须先按原问题/Run/Trace核对是否已创建、占槽或尝试供应商，再恢复原请求；不换key补跑，不释放unknown。最多3新增请求/0.05元、累计68/1元保持。博查新增调用0；供应商账单未报告。

本地目标入口：`/ai-itrade/trade-documents`、`/ai-itrade/trade-pdf`、`/ai-itrade/trade-collaboration`、`/ai-itrade/trade-news`、`/ai-itrade/rag`；后台资讯配置在`/admin/plugins/ai-itrade/plugin-settings`。当前都**不声明可访问**。账号仍在原本项目忽略LOCAL-ACCESS文件，不复制密码到Git/Linear。

复现：Docker恢复后`node scripts/ai-itrade/test-database.mjs check`；核对目标后`node scripts/ai-itrade/b31-build.mjs --execute`；从干净提交HEAD执行`env AIJ_NEXT_DIST_DIR=.next-b31-customer node scripts/ai-itrade/test-host.mjs start --production`。状态读取忽略runtime.json及`curl http://127.0.0.1:4776/api/ready`，必须真正READY；停止只用`node scripts/ai-itrade/test-host.mjs stop`原归属检查。不要重复prepare覆写本批opening预算，也不要在未恢复账本前重复HTTP付费部分。

当前为BLOCKED_ENVIRONMENT，不冒充OWNER_CHECK_PENDING完整交付。不push、不部署、不自动续批。产品完成度不因候选代码增加百分比；没有新完整模块验收，叶卡关闭率不变，未重新查询全项目parentId计率。

候选本地提交：A `2fccc267c9b8d09c3f6c5684a7f4d4254fe96a56`，B `e55350e8f022dc3a705c08ef9f54310a01bc3192`，C `2c98507f`（以实际Git为准）。正式IT-053-M实际FAIL，`.artifacts/verification/IT-053-M/run-tnrYIa`：完整API及Web类型通过，live-evidence因真实集成证据尚未形成而失败，未绕过。最终共享装配作为明确未验证候选保存，M不标CODE_VERIFIED；恢复后必须重跑正式M及所有实际验收。候选提交不等于负责人接收或可交付服务器版本。
