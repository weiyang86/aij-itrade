# IT-B25-M 原型AI分析决策门户装配与真实验收

总控Task `task_bea5a780b60a`，来源 `68394003d9c2b1bb80c60738ed594dae59bbd760`，代码前置B24 `task_f3b96e663c46`。准确接收A/B明确STOP后的独立patch，公共壳/宿主由总控独占。A/B formal记录分别见本目录，未修改Foundation或其他项目。

## 接线与实际行为

原portal-workspace-content使用AnalysisCockpit的questions槽挂载AnalysisQuestionWorkspace。原fenced overview/questions API、enterprise/session、rights、原执行/Run读取标志、当前企业安全导航、原SideEffectFence导出保持。analysis采用原型深色main；顶栏复用原企业选择器，390保留紧凑入口。旧独立概览和问数入口未删除。

八项记录数量与四实体构成仅基于原V2服务端快照。真实30天30/24/37/6/25/37/4/3，四实体合计107。无虚构收入、增长、市场或每日趋势。五问仍按旧V1合同；读取成功历史 `3e42340f-04d8-48e8-b78b-31186f1b49d7`，原Run/Trace、来源及JSON导出可用。加载、失败、readonly、unknown、409和迟到保护继续原controller。

## 验证与证据

- `pnpm verify:task IT-022-L` PASS：实际生产响应图表7项、React SSR4项、局部类型和lint，run-hvhN9t。
- `pnpm verify:task IT-022-M` PASS：原问数owner/真实React8项、局部类型和lint，run-9sMw5T。
- `pnpm verify:task IT-049-D` PASS，run-DaFGY3：完整Web类型、原shell/下载fence、精确范围/lint与实际证据；原生真实重登/历史恢复/企业隔离均为强制断言。不是Worker缺依赖skip冒充通过。
- `b25-http.mjs --read-only` PASS：匿名401、无企业授权用户403，7/30/90八指标与同asOf明细total逐项相符，成功历史与原JSON回读。
- `b25-native.mjs --read-only` PASS：实际7/90/30、单H1/八卡、口径Tab/Escape与焦点返回、真实明细20+10分页和源记录、历史答案/原Run/JSON下载、来源打开和刷新恢复。无create/refresh付费请求。
- `b25-relogin.mjs --execute` PASS：原企业选择器、合法企业B的真实API数量隔离且A内容清空；退出与真实邮箱密码登录，A已保存历史恢复。凭据只经stdin进入字段。
- `b25-build.mjs --execute` 生产Web PASS；原B24 API源码输入与dist/main.js SHA256未变，复用编译，不重新重型构建。无新依赖或迁移。
- `b25-accounting.mjs --read-only` PASS：50/68槽与原费用、unknown/未结预留保持，本轮新增0。每次读取仍通过原55440容器/卷/身份保护。

验收脚本最初使用第一个closed dialog作snapshot选择器，已改为open dialog；最初误把本账号企业B分析范围当无权，已按实际原授权/响应分别验证隔离与无权账号403。这两项是工具合同修正，不调整产品权限、预期保护或业务数据。Worker模拟浏览器工具不计真实HTTP证明。

最终 `b25-screens.mjs --final` 要求干净提交、runtime.sourceSha一致及Web输入摘要一致；1440/390实际PNG逐张打开目视、console检查后写B25-final.json。最终SHA、准确截图、构建输入路径/摘要、READY与是否完成，均由该忽略最终记录报告，不通过自引用文档伪造SHA。原型、实际桌面/390及修复后的390企业选择popover均已目视；紧凑入口及原选择器真实可用，Escape返回焦点。最终PNG仍须重新从cleanHEAD取证。

第一轮最终PNG（9ac947c）目视发现原shell按钮继承色覆盖问数primary文字，浅色背景下对比度不足。原Writer已明确STOP，总控作必要两行CSS优先级修复，不改操作条件。保留旧轮截图记录；重新Web构建PASS、正式M门禁run-GqvZNA PASS，实际浏览器按钮前景恢复rgb(9,38,56)且原操作条件不变。同新HEAD截图时读取前景和渐变两端颜色，分别强制对比度≥4.5，再逐张目视。没有仅因无溢出而放行旧轮截图。此为原M片段内必要修复，本地保留首提交和修复提交，不用改名或卡数夸大交付。

## 范围、环境与交付

仅Web展示/公共宿主；数据库、API、权限、配置、模型owner不变。访问/导出沿原审计写入，不称为完全零数据库写入；没有业务数据/迁移/seed写入。此轮不再调用模型或同步Run，不提高68请求或1元硬限。

本机Web4775、API4776、SMTP4777、原127.0.0.1:55440/ai_itrade_test。停止仅用 `node scripts/ai-itrade/test-host.mjs stop`；复现先原目标保护check、必要时本项目b25-build，再 `AIJ_NEXT_DIST_DIR=.next-b25-customer node scripts/ai-itrade/test-host.mjs start --production`。查询 `/api/ready` 和 `.artifacts/itrade-test/runtime.json`；不停止其他项目或Foundation。私有配置不source全份、不复制给Worker/包/Linear。

源码交付通过原prepare-context导出cleanHEAD，直接密封Git regular-file字节，避免Lexar AppleDouble污染。仅context.tar/gzip作为服务器Docker标准输入，不在文件系统解包后`docker build .`。服务器系统/CPU架构由负责人现有环境原生构建；本机不再制作大镜像。交付README保留B24两表迁移要求，B25无新增迁移。源码/构建输入不含真实私有配置、账号凭据或测试库。

尚未执行服务器构建/迁移/部署/域名验收；非本轮UI通过即可宣称已部署。原完整父卡和负责人验收状态保持；只回写实证。最终OWNER_CHECK_PENDING，不push、不部署、不自动续批。
