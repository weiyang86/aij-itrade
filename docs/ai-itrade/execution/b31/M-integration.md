# B31 集成交接：Docker恢复后的真实验证

## 恢复检查点（2026-12-03 19:33 CST起）

负责人明确恢复Docker后接续同一B31，不新增批次。实际恢复HEAD为60b5e48025bb3ca14d7edce56a550008d5e176de；root仍唯一Writer，未接管未知Worker、创建Dispatch或关闭其他项目终端。下方原BLOCKED记录完整保留，不反填当时通过。

原`test-database.mjs up`核验并启动原容器d5abf1d2b0f6855ff06e14e3eeaeddbf929e7609b36d2a5f0bc98f0f495a1e40及原卷；仍为127.0.0.1:55440/ai_itrade_test、原连接身份、4连接池。没有reset、重建库、改限流、追加grant或恢复停用数据。opening预算沿用原记录，不覆写为恢复时点。

### 实际业务与安全证据

- 原定时Runtime Job ecef42fc-a927-42ea-a6ac-5c02983dd001实际成功采集WTO官方RSS 10条；不是curl200替代调度成功。客户端读取真实日期、标题、来源摘要与链接。公开资讯保存原知识资料cmx7hhl0v000infyc0odl7g4v，重复保存返回同ID。配置原CAS保存v1/60分钟，旧v0返回409；匿名401、客户端调用Admin配置401、无匹配筛选返回真实空列表。
- 博查固定官方API适配保留；原配置页可打开`itrade.news.apiKey`的SecretRef编辑器（只查看、取消，未提交假值）。查询只增加本项目该配置行的安全投影。密钥仍未配置，博查请求0，不能宣称博查联调成功。后台与客户端明确最近采集实际provider，旧WTO成功不冒充博查成功。
- 原企业问答真实运行3次、每次1个attempt，均settled/succeeded。共享资料问题cmx7hhp5r000rnfycpwmen8ic；原生页面公开资讯问题cmx7hnjrx0017nfycjo6pnesk；专用共享撤回问题cmx7jf7pd000gnfo70xbtt0sd。原答案、Job/Run/Trace、引用及七天保留期仍归原owner。准确quote/UTF-16 slice、正文checksum、当前权限及原审计已核验。
- 专用合成Cedar来源经不同现有有权账号决定并发布，再通过原owner撤回。旧问题、引用及发布原文404，历史排除该问题；原生已打开页面再次取引用后清空旧答案。其他仍有权的warranty来源可继续命中，不能把“同关键词必须完全空”当撤回合同。原B30发布未改动、未恢复任何旧撤回。
- 统一问答新增最多12次、3–10秒有界退避的GET状态读取，页面卸载/身份挂起时取消；不重提POST、不新建Run。专用原生问答精确当前article、问题文本与网络元数据证明：1次生成POST、自动GET200、状态已完成；未点击刷新按钮。历史问题标题优先读取对应历史记录，避免旧输入串题。
- 原生Client0/Client1及SysUser真实表单登录通过；Client0退出重登后历史和原文定位仍可读。贸易键盘ArrowLeft/Right切换、实际hidden面板、未保存输入保留、明确本地放弃、PDF导入/历史页签、真实协作选择器及去工程用语均通过。console为空。早期选择器误用和登录503保留失败记录；503经自有宿主重启后未复现，原因未证实。仅增加固定阶段/CID/安全错误码诊断，不记录凭据、头、Token、异常详情，不改认证或限流规则。

证据：忽略目录B31-http.json、B31-native.json、B31-automatic-read.json、B31-release-check.json、B31-native-withdraw.json、B31-secretref-native.json。早期failure.json不删除，最终结果使用对应PASS记录。

### 构建、门禁与最终封口

恢复后重新编译原API与生产Web，实际应用输入摘要见最终B31-build.json。启动前停止本项目归属宿主，构建不在运行时热替换SDK；最终使用`.next-b31-customer`。A/B/C原正式目标门禁及未变证据复用；恢复修改定向lint通过。首次截图因工具将页签滚到固定顶栏下方而点击受遮挡，调整真实滚动偏移后通过，不修改业务UI或隐藏错误。16张目视发现原文弹窗长标题靠近关闭按钮，已补标题留白并重新构建/拍摄；早期失败日志保留。M需在干净已提交HEAD、runtime.sourceSha一致、真实READY、B31-screens.json逐张目视PASS后正式运行IT-053-M。**最终完整交付、精确SHA、截图与门禁仅以忽略B31-final.json PASS为准；无PASS不能声明M CODE_VERIFIED或最终收口。** 当前记录是最终封口前的真实检查点，不预先伪造结果。

新增3请求，54/68→57/68；输入910、输出357、合计1267tokens。内部含预留0.159012元，本批新增0.004676元，原未结预留0.028384元保留。供应商实际账单未报告；不把内部计提写成供应商金额。3次授权已用完，本批不再发模型请求，不调cap、不清unknown/历史/预留。Run/Trace详见B31-accounting.json。

本地入口：`http://127.0.0.1:4775/ai-itrade/trade-documents`、`/ai-itrade/trade-pdf`、`/ai-itrade/trade-collaboration`、`/ai-itrade/trade-news`、`/ai-itrade/rag`；后台`/admin/plugins/ai-itrade/plugin-settings`，凭据引用`/auth/configuration`。最终测试账号只写本项目忽略B31-LOCAL-ACCESS.txt，不进入Git/Linear。服务检查及停止命令沿用下方原入口；SMTP4777未做本批真实收件验收，不控制未知历史监听者。

已减少真实缺口：贸易处理/库布局、PDF/协作体验、真实资讯与可配置更新、企业有权资料统一输入问答及等待状态。仍为词项匹配，不是向量检索；资讯保存的是来源摘要快照，不是整站全文爬虫；查询覆盖本人和当前企业有效共享知识，不把整个业务库/所有文件称为已导入知识。本批未完整重跑停用/成员变更、全部旧认证、审计失败真实故障注入；复用原owner目标测试，不能冒称全部HTTP完成。产品全项目百分比和parentId叶卡率本批未重新核算。B30及父卡blockedBy/负责人状态保持；最终目标为OWNER_CHECK_PENDING，不代表负责人或客户正式接收。不push、不部署、不自动续批。

## 原环境阻塞交接（保留历史）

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
