# IT-B15-M 四模块串行集成与完整闭环验收

Linear865-244；总控Task task_8c9452adb02b；Run run_ea85fb033593。起点d85b617，实际开工2026-11-30 19:26:54 CST，硬截止12-01 01:26:54 CST。四模块均按自身独立范围CODE_VERIFIED，最终服务、同HEAD两宽图与批次出口以忽略B15-final.json PASS为准。B14负责人OWNER_CHECK_PENDING及完整父卡真实依赖保留，不push/部署/自动续批。

## 实际可操作范围

| 模块 / 卡 | 地址 | 操作与验收边界 |
| --- | --- | --- |
| 行业主题目录 865-241 | http://127.0.0.1:4775/ai-itrade/industry-catalog | 当前有权企业→合成CSV/文本或准确原资料版本关联→逐行结果/去重→批次/原文/原知识检索→刷新恢复。三个行业只是合成目录，正式名称/垂直库成果未确认。 |
| Admin企业账号台账 865-242 | http://127.0.0.1:4775/admin/plugins/ai-itrade/enterprise-ledger | 原SysUser登录→显式企业grant→原Workspace映射/有效关联数→成员与账号状态→原账号/业务台账链接→刷新恢复。只读，未获可信导出合同，导出关闭。 |
| 插件配置 865-245 | http://127.0.0.1:4775/admin/plugins/ai-itrade/plugin-settings | 原admin.config.manage→显示名/默认业务语言/13项既有入口显示配置→CAS保存/重读/审计→客户端实际生效。启停只读，无密钥/预算/环境编辑。 |
| 个人偏好 865-246 | http://127.0.0.1:4775/ai-itrade/settings | 本人原会话→五语界面/新任务默认语言→真实保存→刷新/换号/重登恢复；原顶栏打开同一CAS表单。无企业也可本人设置；只翻译导航/顶栏/账号菜单/设置。 |

主客户端 http://127.0.0.1:4775/ai-itrade ，Admin插件 http://127.0.0.1:4775/admin/plugins/ai-itrade 。均使用本项目合成测试数据，不是公网部署。通用Admin直接复用Foundation既有壳、菜单、会话/CSRF/RBAC、配置及审计；原Foundation仓没有写入。

## 接收与版本

四Writer独立注册worktree均从d85b617创建，A/B先行、STOP释放后C/D滚动。A task_8da26dc74871/ctx_fea6036052f6，9421be05及精确版本修复18fda867→root4ef7aec；B task_f760352d0566/ctx_fdda32431e55，71b912e6→0d480c7；C task_65eda8c94ad3/ctx_c1c45f89f894，0b369c83→f146acd；D task_ce7ecf690ca4/ctx_6bc8e4d12731，9c0d7fa6→94fede2。只接允许目录，公共owner/路由/注册/迁移/环境仅root。所有B15实现/修复/复核均明确STOP，实际Orca liveness=exited、terminalState=released；历史不明任务不接管。

公共装配Task task_10e262b70b98、865-243 CODE_VERIFIED：ad88d1d、5fd705a、1a869c2、a81ece7、ae51e78、da9889a、22add31、1461b00、ec2852a。A记录ddb2fd9，B记录8dc2a90，C最终记录d63b644，D记录6a95029。保留原候选/检查点历史，不把多次提交当多个功能。最终逐卡完整SHA可用 `git log --reverse --format='%H %s' d85b617..HEAD` 本地复核；最终运行SHA与clean状态由B15-final.json读回，不在文档中猜最终提交号。

## 真实证据及回归

正式A IT-012-A/run-hkUEvR、B IT-040-A/run-ipv9rF、C IT-038-B/run-w2j5m6、D IT-010-G/run-V3hZZw、M1 IT-008-K/run-hFLzh3、M IT-004-P/run-EUS8fu PASS。M1包括原owner目标、实际DTO→前端适配、完整API/Web类型及精确lint。M最终复用冻结产品源码对应的类型门禁，检查其后apps/packages无产品差异，仅最终工具/记录增补。

- A：54真实请求/6组。CSV真实引号换行、逐行失败/部分成功/全部重复、准确不可变版本、同键/并发409、标题单改不混拼旧资料、源停用、跨用户/企业、成员/账号失效与原审计失败整事务回滚。原生合成b15-native-2107导入→来源弹窗→Enter/Escape→刷新恢复。
- B：35请求/6组，19逐CID原RBAC/业务审计；原SQL同范围数量/分页复算、显式grant撤销、账号与成员状态、匿名/ClientToken拒绝、真实原生SysUser登录/详情/刷新重登。未推断SuperAdmin天然拥有企业B。
- C/D：58请求，C五组/D四组。真实原配置Change/Audit链、generic bypass403、白名单400、CAS并发200/409、原权限撤销403、匿名401、审计故障503回滚、损坏已有配置503不退默认、插件不可用拒绝；本人无企业依赖、账号停用/旧会话失效与重登恢复。
- 原生追加：两页真实他页修改→409→显式读取最新/核对→保存8请求；五种门户语言实际保存/导航顶栏切换；短DB锁确认保存请求等待后同身份focus仍正确保存，4674ms持锁，不丢草稿；账号0个人en/th，账号1项目默认zh/vi，重登恢复本人v11。营销新任务分别实际勾选泰语/越南语，旧任务不改；品牌实际生效，隐藏只影响导航，直接原授权路由仍可用。最终配置v9、hidden=[]，恢复所有原授权入口显示。
- 定向原能力回归25请求：原邮箱会话/企业、营销/贸易/文件/消息/知识/五问列表、六/八指标、原资讯/共享/PDF已保存答复、Admin营销/贸易SQL计数和模型元数据、匿名/跨身份/跨企业拒绝。无新模型执行或业务改写；不冒充完整历史UAT。

原始脱敏证据在忽略`.artifacts/itrade-test/`：B15-A/B/C/D-http.json、B15-CD-native-conflicts.json、B15-D-native-preferences.json、B15-D-native-identity.json、B15-CD-native-observed.json、B15-regression-http.json。1440/390实际PNG逐张目视，原CSS视口、字体、物理PNG宽另记；最终同运行HEAD哈希及视觉结论在B15-screenshots-final.json。只读台账表格可受控横向滚动；长ID/时间可读，不以无溢出代替视觉检查。

失败保留：默认不可用模型启动2次已确认停止后同Task恢复可用模型；B审计工具初次错模块、第二次混算认证401，按原owner逐CID纠正；A去重标题/版本P2已修；D行业词条缺失正式失败后补齐未降低断言；M1首次工具lint两unused失败后修；API初启未ready时C/D工具0业务请求fetch failed，ready后通过；原生短锁观察器按SQL字符串未捕获阻塞、独立本人宿主昵称观察过严，保留失败后改为真实阻塞PID/原会话身份核验。未将这些失败写成产品通过，也未reset/清限流/增权制造通过。

## 隔离、额度与未完成范围

保持Node24.21.0、pnpm10.0.0、Next16.4.5，无新依赖/栈升级。DB唯一127.0.0.1:55440/ai_itrade_test，原guard每次写入核对DB/user/sessionUser、项目Docker容器与卷；两项最小迁移及重复61项checksum通过。原知识正文/版本、FileAsset、身份、Workspace成员、授权、配置、审计均原owner，新增仅必要元数据/本人偏好。原Workspace grant零变更，临时故障精确清理，未恢复历史撤权/停用。

本批新增模型请求/输入输出Token/计提均0。原owner实读39/44槽、used+reserved=0.112208元、未结预留0.028384元、累计硬限1元，unknown与历史保留；供应商账单未报告，不把内部计提当实付。B14 accounting工具只读回原owner，B15时间窗真实Run数另核对为0，不能把其B14 newSlots=3当本批新增。

未完成/未测明确保留：行业正式名称和三垂直数据库成果；企业台账导出/账号修改；生命周期启停及完整Admin设置/审核；全站专业本地化；短信、向量检索、OCR、外部三平台账号/实时采集、政府口径与性能/部署/UAT/培训正式验收。父131/139/119/118/127/117/126/133等完整范围与blockedBy不变，不因本地独立切片关闭。旧跨项目消息/数据库套件和历史loader缺口直接引用，不启动其他库。

产品工程完成度粗估约62–67%（约65%）：按冻结功能范围覆盖估计，本批补目录导入、只读企业账号、配置生效和个人门户，未把负责人接收/生产部署算已完成。去重叶卡关闭率另按Linear实际parentId去除父项及非归档全量统计，批末实读写入B15-final.json；不把父子重复计算，也不拿叶卡率代替产品完成度。

## 复现、状态与停止

在本业务仓使用Node24及锁定pnpm。`node scripts/ai-itrade/test-database.mjs check`核验55440目标/身份/容器/卷；必要时原`up`，仅审查过的本库迁移用`migrate`，禁止reset。状态看本项目容器ai-itrade-test-postgres与卷ai-itrade-test-postgres-data，停止前核验归属再`docker stop ai-itrade-test-postgres`，不删卷。

Web/API：`node scripts/ai-itrade/test-host.mjs start`；启动是请求，须`curl http://127.0.0.1:4776/api/ready`实际READY并打开授权页面后才可访问。状态查看忽略runtime.json的manager/源码SHA、4775/4776监听；仅用`node scripts/ai-itrade/test-host.mjs stop`停止已核验自己的manager。SMTP：`node scripts/ai-itrade/test-smtp.mjs start|status|stop`，仅127.0.0.1:4777合成收件，无公网中继。私有配置/凭据/正文不进入Git或Linear，不读取/更改原Foundation运行资源。

最终服务来自干净已提交HEAD，API/实际页面与同SHA截图核验由`node scripts/ai-itrade/b15-final-check.mjs --execute`生成忽略B15-final.json。没有PASS封口不声明最终环境完成。出口OWNER_CHECK_PENDING，保留所有本项目服务，不push/部署、不自动续批。
