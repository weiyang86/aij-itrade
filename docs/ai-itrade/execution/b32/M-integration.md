# IT-B32-M 资讯分类列表与集成验收

Task task_c2dd73533f57。2026-12-03 22:13 CST开工，base80193899a39d78fa80feff9cd85a61ec4ec7b9c5；root独占dev，4片/12有效工程小时内，不push/部署/续批。Orca实际256终端满，没有新Worker/Dispatch/worktree；不把6条unverifiable视为STOP或回收。A 789216c/task_8cb77b0d9988、B 04c4344/task_661c76f92ba7、C 99283b5/task_67dfdfe85c51均原目标门禁通过并明确STOP，代码已串行本地提交。B31及全部父卡/负责人待验状态保持。

## 实际功能与接口

- 新中文文件名在原files owner正确处理，真实上传字节进度与保存确认分开。原字节、checksum、文件归属和受控下载不变。旧可逆名称仅显示兼容；已丢字节历史名称提示重新确认，不猜补和改写不可变版本。
- 贸易工作台以显著主按钮保存并继续；PDF复用同一FileAsset提取/确认原文/准确源版本，保存后进入AI识别。识别仍由有权用户显式发起，不把已上传当已识别。普通文件支持和5MB限制准确匹配原owner，Office需转换。人工保存/CAS/版本/权限和报告历史保留。
- 营销方案通过原同Run状态恢复；页面最多12次有界同步，不自动新增付费请求。真实中文演示请求已自动成功并可进入内容预览；原排队问题记录也恢复同一结果。unknown/取消/失权/脏输入继续阻断自动处理。
- 真实资讯按“全部、政策与规则、行业与供应链、市场动态”分类列表展示，保留原文、来源日期、详情与保存本人资料/问答入口。服务端category过滤在total/分页之前，同范围关键词和分类数量。headline/summary词项分类news-headline-terms/v1用于浏览，不冒充AI分类或法规结论。当前同范围10条=7政策+2行业+1市场。
- `/client/files`原FormData/成功envelope和下载UTF-8 Content-Disposition；原PDF preview/create/source及原trade-document读写不新增真值。`/client/plugins/ai-itrade/news-feed`增加白名单category及分类统计，仍返回items/total/page/pageSize；拒绝码沿原Guard。营销原plans/refresh只读取并同步已绑定Run，未增加Provider调用入口。

## 真实验证与边界

正式IT-054-A/run-LqpEk8、IT-054-B/run-b7whew、IT-054-C/run-qoMI02 PASS。完整API/Web类型及精确lint、SDK→原API→生产Web联编PASS；最终输入摘要以忽略B32-build.json实际重编结果为准。原容器、数据库身份/卷和四连接池经保护入口核验，无DDL/grant/seed写入；合成文件/贸易记录/方案均通过原业务owner和原审计保存。

忽略B32-http.json：中文上传、列表/下载名与字节、外用户404/匿名401、原PDF真实提取/页码/幂等、原贸易文本、真实资讯分类数量/分页/空态/400/401/跨企业403。忽略B32-native.json：原生一次上传、实际进度、同文件提取→原记录→识别按钮就绪、真实退出重登、方案自动完成→内容预览、分类键盘/空态/弹窗/刷新。API源码在实际HTTP期间冻结，未清限流或临时增权。原B17/B31识别、权限撤销、报告历史等未变有效证据复用，本批不重复付费识别客户PDF。

保留的失败：HTTP工具最初早于READY启动，ECONNREFUSED且零业务写入，随后加实际READY前置，原失败产物保留。原生工具出现选择器与空stdin/弹窗未关闭的问题已按实际DOM修正；浏览器等待40秒先于供应商约77秒完成而超时，之后只读取得同一自动完成结果，没有重发。模拟/工具故障不冒充业务通过。

首次同SHA两宽目视发现资讯Hero的`.header span`颜色误伤主按钮标签，以及原贸易空字段文案仍暗示识别未接入；首次图标记VISUAL_REPAIR_REQUIRED并保留，未当作通过。总控收回STOP范围作必要局部修复：眉题选择器限定直接子级、空字段明确AI建议需人工核对保存；重新联编、重启干净HEAD并重拍全套图。此次必要修复属于M，不再新增业务线或模型请求。

模型新增1次，620输入/471输出tokens，Run8b44bcde-645c-44c0-90b6-498a8cdec6cd/Trace37d352b4-9f3f-42f5-918e-d08614bd7560；内部计提0.005008元。累计58/68、含预留0.164020元，原0.028384元预留/unknown1保留，供应商账单未报告；cap68及1元硬限未修改。只发送原中文合成资料，无客户上传正文外发。

当前WTO真实公开来源与原定时任务继续，博查未配置不调用。最近更新失败时明确显示警告并保留已保存资讯，不冒称实时或最新；来源版权摘要边界不变。本批不解决历史不可逆文件名，不把词项分类升级为AI判断，不补造向量/OCR/外部账号能力，不自动关闭完整父卡。

## 最终封口条件与复现

本记录的提交是最终同SHA截图前的检查点，不提前宣称M CODE_VERIFIED。最终cleanHEAD、runtime.sourceSha、READY、逐张1440/390目视PNG/console和正式IT-054-M的真实runID，仅以忽略`.artifacts/itrade-test/B32-final.json`的PASS为准；无PASS即未封口。全部截图必须重新从该干净提交运行，无候选截图冒充最终。产品进度按本次五项缺口逐项报告，不以提交/测试/卡数冒充新增业务模块。

本地入口：`http://127.0.0.1:4775/ai-itrade/trade-documents`、`/ai-itrade/trade-pdf`、`/ai-itrade/marketing`、`/ai-itrade/trade-news`；使用原客户端邮箱会话和实际企业权限。中文演示贸易记录3b011385-290f-4b6d-9bd9-9a0e1374cc08；棉麻演示任务516db87f-ea7f-489a-9073-0ef86cb49e92。私有测试账号仅写忽略B32-LOCAL-ACCESS.txt，不进入Git、截图、Linear或日志。

服务：Node24.21/pnpm锁定；API4776、Web4775、原测试库127.0.0.1:55440/ai_itrade_test；SMTP4777本次未测试且不停止未知服务。`node scripts/ai-itrade/test-host.mjs stop`仅停止本项目登记PID；`env AIJ_NEXT_DIST_DIR=.next-b32-customer node scripts/ai-itrade/test-host.mjs start --production`从已联编输入启动；状态读忽略runtime.json与`http://127.0.0.1:4776/api/ready`，READY之后再浏览页面。修改应用源码需先停自有宿主，再经`node scripts/ai-itrade/b32-build.mjs --execute`原目标保护联编，不能热替换SDK dist误判503。

封口后本次root所有范围STOP，出口OWNER_CHECK_PENDING；服务器部署仍由负责人负责，没有push、远程部署或下一批自动开发。
