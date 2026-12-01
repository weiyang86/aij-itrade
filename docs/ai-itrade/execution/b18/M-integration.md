# IT-B18-M 企业搜索审计证据包集成验收

865-266 / `task_5db5fbbec3be`，root唯一Writer。实际代码前置M1 `task_d5a73c190284`已CODE_VERIFIED，提交`7a796c14fd33b29b2081fc8a9cdf0c02d732e00a`。B17 `task_e789b4511266`及负责人OWNER_CHECK_PENDING保留，不反填正式接收。批次开工2026-12-01 09:26:11 CST，硬截止15:26:11；六个计划片段，未扩展第七/八片或新功能线，工程预算18小时以内。

## 三个真实功能及操作

所有地址为本机隔离test宿主，需相应真实身份和当前授权企业，不是公网发布。

1. 当前企业搜索：[业务记录搜索](http://127.0.0.1:4775/ai-itrade/search)。登录后选企业，在原顶栏输入或直接进入搜索页，选择营销任务/贸易文档，输入标题关键词并按Enter，真实分页后打开原记录。只搜索当前范围两类标题，不检索未授权正文、附件、联系人或其他企业；没有新增影子搜索表。
2. 企业审计：[Admin企业业务审计](http://127.0.0.1:4775/admin/plugins/ai-itrade/business-audit)。SysUser须同时具有原admin.log.read、新业务审计权、所选业务原功能权及显式企业grant。选择类型/企业，按对象、CID、状态、时间准确查询，打开安全详情，再经原详情API重授权跳原台账；原台账业务事件也能按准确对象/CID返回。四类API均实测；合成nativeTarget界面仅有其已获准的活动/线索两类，不借菜单扩大权限。平台日志原null-Workspace范围不变，无审计导出。
3. PDF证据包：[贸易文档](http://127.0.0.1:4775/ai-itrade/trade-documents)。选择有权PDF文档→人工复核报告历史→选择已保存JSON v2报告→读取证据摘要→下载证据包JSON。服务端绑定原FileAsset/checksum、实际页码、准确源版本、原Run/Trace/Prompt、接受版本和人工修订；摘要可复算。现有合同例为PDF源1/识别接受2/后续人工报告3，明确未重新识别。原v1/v2/v3报告及历史字节未改，不支持组合准确拒绝。

## 正式验证与真实交互

- A IT-044-B/run-e5hMT6、B IT-044-C/run-BiAZWz、C IT-037-B/run-UfiIlh、D IT-024-F/run-MBYAw8 PASS；M1 IT-022-J/run-QkaZOf PASS，包括240项原owner/权限/事务、91项原config-only宿主、实际四类来源DTO、完整API源码/测试与Web类型、精确lint。
- 最终 `pnpm verify:task IT-004-T` / `run-K4BLJ5` PASS：82项实际生产样本→原SDK及原列表/报告/生命周期回归，真实HTTP/原生证据核对及本批精确lint。首次run-zHfh7r通过后的PNG目视发现按钮对比度和组件弃用提示，修正搜索白字选择器优先级、沿原AntD orientation属性，完整Web类型与正式门禁重新通过，修正折入同一root M提交。旧b8c438f截图被替代，最终必须重启并重拍。未重复重型build、无关全套登录或任何付费套件。
- 根独占真实HTTP143请求：搜索44、PDF36、企业审计63。覆盖成功、分页/SQL复算、原身份范围、跨用户/企业、伪造选择、失效/撤权/停用、原审计及事务失败不返回数据。PDF三类原样例的原报告字节不变、引用UTF-16/页码/摘要复算通过；各类审计权限分别撤销、原平台边界、精确对象/CID与来源二次授权通过。模拟故障是本地合成触发器，未冒充供应商故障，已全部移除。
- 原生页面`B18-native-core.json` PASS：搜索Enter、空/非空、真实分页、准确营销任务跳转、刷新和真实退出重登；PDF同一已保存报告重新导航取回/下载，1/2/3链及2页/8引用/2修订可见；审计精确CID空/非空、Enter打开、Escape与焦点返回、原活动详情及准确CID返回、刷新与真实SysUser重登。
- 原生工具早期失败记录保留：原任务成功文案是“已恢复服务器保存版本”，不是工具误写的“服务端已保存”；Admin15分钟会话到期需等待原登录跳转；原台账访问事件填满第一页时通过原分页读取第二页。长Modal滚动时自动点击坐标会漂移，改用真实按钮focus+Enter，同一onClick和原授权不变。未改数据、权限、total或断言制造成功，完成的搜索/PDF检查直接复用，未再次登录或重复下载整套。

## 成功、拒绝、未接与限制

成功范围为上述三个独立功能。受保护接口匿名401；跨范围403或原文件/记录防枚举404；错误参数400；证据不支持格式409、文本来源422；审计故障503无DTO/附件；正常语义和准确状态分别验证。旧响应、取消、旧Blob下载、身份/企业清空由原SideEffectFence与目标状态检查保持。

未新增模型、OCR、embedding、图像、短信、外部搜索/采集或公网发布。证据包是合成资料的软件来源证据，不代表法律/海关/贸易合规结论。Admin审计不返回正文、联系方式、原始requestSummary/before/after/Prompt/密钥，不附赠业务访问/操作/导出权限。原审计缺少可信身份分类时显示“身份未分类”，不猜测SysUser/ClientMember映射。证据包仅支持有完整PDF/接受识别关联的原v2报告，旧格式仍按原服务取回。

本批没有重跑全部历史认证、SMS、向量或跨项目消息验收，复用未变证据；这些未接/外部缺口不写成新通过。原120/147/155/156等完整父卡保持Backlog及原blockedBy，112仍In Progress；三功能不能关闭这些完整范围。

## 提交、Writer和最终环境封口

| 独立卡 | 正式提交 | Writer候选Task |
|---|---|---|
|865-263 C 搜索|f4f0a45c6203b7094ea4418e88f648adebafed17|task_dc717c4403b9|
|865-264 D PDF证据|565a2be|task_12dac4bf75f6|
|865-261 A 审计服务|aa4f1db|task_4706ad11166c|
|865-262 B 审计页面|b84d603|task_af9091d800a5|
|865-265 M1 公共装配|7a796c14fd33b29b2081fc8a9cdf0c02d732e00a|task_d5a73c190284|
|865-266 M 最终验收|以最终B18-final.json实际dev SHA为准|task_5db5fbbec3be|

四Worker均明确STOP，Orca最终回读succeeded/exited/released，精确Dispatch/worktree见批次表及忽略`B18-writer-stop-final.json`；两条历史unverifiable保持未接管。仅本项目原manager停止、确认退出后，从干净本地最终HEAD启动；API /api/ready、真实页面、最终只读HTTP与同SHA1440/390 PNG逐张目视全部满足，才写`B18-final.json` PASS和完成M Task。该忽略文件及`B18-screenshots-final.json`保存实际最终SHA、PID、截图路径/hash、CSS视口与PNG物理宽度，避免文档自引用SHA。没有PASS封口不声明最终环境已收口。Linear六个独立范围Done仅以最终状态回读为准，负责人出口始终OWNER_CHECK_PENDING。

## 模型、数据和服务

原42/44槽、含预留0.119120元、未结预留0.028384元及unknown/历史保持。B18新增Run/Trace/请求/Token/计提/费用均0；原1元/44硬限不变，供应商账单仍未报告，不能把未报告金额写为既有供应商零费用。没有读取Foundation凭据、写Foundation或其他项目。

Node24.21.0、锁定pnpm10.0.0、Next16.4.5、64迁移保持；DB只为127.0.0.1:55440/ai_itrade_test及原匹配容器/卷。新菜单/最小合成角色种子重复changes=[]，没有新表或迁移、历史撤权恢复或停用恢复。原邮件、个人附件、会话和文件授权owner未重建。

复现（在业务仓根目录，保持原本机忽略配置）：

```sh
node scripts/ai-itrade/test-database.mjs check
node scripts/ai-itrade/test-database.mjs status
node scripts/ai-itrade/test-smtp.mjs status
node scripts/ai-itrade/test-host.mjs start
curl -fsS http://127.0.0.1:4776/api/ready
```

已运行时不要重复start。Web/API停止用`node scripts/ai-itrade/test-host.mjs stop`，确认记录的原manager退出后才再次start；该脚本无status子命令，状态由忽略runtime.json与/api/ready、实际页面核对。SMTP使用`test-smtp.mjs start|status|stop`，只绑定127.0.0.1:4777，不外发/中继。DB停止前再跑原check核对容器/卷和本机Docker上下文，然后仅对`ai-itrade-test-postgres`执行docker stop，保留卷；恢复走`test-database.mjs up`，不reset、不复制库。本批出口保留上述服务，未执行停止测试库。

## 整体进度口径

沿用冻结范围与B17约69%的工程估计，本批减少搜索、企业审计与PDF证据链三项可操作缺口，当前产品工程完成度粗估约70%（68%～72%），非负责人/合同整体验收，也未重新全量盘点。短信/外部渠道、向量检索、图片及完整业务父卡仍有真实前置。叶卡率按实际parentId重新排除父卡，不能沿用旧分母141或重复加父子；最终160卡、16父、144叶及实际Done数量以B18-final.json的Linear全量回读为准，不能拿叶卡率等同产品完成度。

下一批只在负责人另行指派后启动，先按上述真实前置排序；不因剩余时间自动续批、不push、不部署。
