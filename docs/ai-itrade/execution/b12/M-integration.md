# IT-B12-M 共享权限装配与串行集成验收

Run `run_ea85fb033593`，总控 `task_ae5bfa9b62fd` / 865-223。实际开工2026-11-30 06:29:50 CST，硬截止10:30。起点7489ffa4670e1e5c35ab90e1b3e615f859a8fe90，B11集成task_36bc2af87095 CODE_VERIFIED作为代码前置，负责人接收仍OWNER_CHECK_PENDING。本批6/8片段，A/B/C/D、共享M1、最终M；余两片未启用，不以验证脚本另算业务模块。总12有效工程小时上限、至少4小时root预留保持；实际两空席滚动A/B→C/D，四位Writer均明确STOP且Orca实读succeeded/settled/exited/released。没有关闭其他项目终端，B3历史unverifiable未接管。

本记录包含已完成的功能验收。最终提交SHA、clean工作区、该SHA实际启动的PID、ready/页面、截图目视检查及Linear读回，以忽略产物`.artifacts/itrade-test/B12-final.json`实际PASS为准；没有该索引不宣称最终环境收口。出口OWNER_CHECK_PENDING，不push、不部署、不自动续批。

## 实际交付和操作

1. **营销任务协作分派与撤销**：`http://127.0.0.1:4775/ai-itrade/marketing-collaboration`。具有当前企业原任务范围、operate和显式marketing.assign的维护身份选择已保存任务→当前企业有效成员→确认分派→被分派者使用其原有权限读取任务、派生活动/线索及跟进→刷新/重登→撤销→下一请求读写/导出拒绝。普通用户不能自授或转授，分派不附送操作、审核、导出；本人所有权和其他独立授权仍按原规则有效。原ai_itrade_scoped_record/record_assignment、成员、RBAC、会话、审计唯一owner复用，没有新分派真值表。
2. **八项真实业务处理概览**：`http://127.0.0.1:4775/ai-itrade/business-overview`。当前授权企业→7/30/90天→实际八项→同范围分页明细→精确任务/活动/线索详情→刷新/重登恢复。保留原六项，新增“发布记录数（含已撤回）”“线索记录数”。发布按publication ID/published_at计，不等于当前有效公共链接；线索按原Lead ID/created_at计，不等于跨活动唯一联系人、成交或有效询盘。默认旧API v1仍六项，显式严格v=2才八项；原五问和旧快照不改含义。未接入null，真实空数据才0。
3. **五语言功能验证切片**：`http://127.0.0.1:4775/ai-itrade/marketing`。中文、英语、印尼语、泰语、越南语各有真实合成任务/一次原模型生成v1→审阅编辑保存v2→旧版不变→历史/刷新/真实退出重登恢复→按权导出v2。复用现有语言代码与文案模块，无新语言或演示系统。总控AI代测做基本语义核查，删除无来源的认证/定制/环保暗示；非独立母语人士或专业翻译质量验收，不声称全站本地化或准确率。五个recordId/Run/Trace在B12-language-verified.json；原生10组1440/390验证文本SHA与保存v2完全一致。
4. **原账号门户入口复用切片**：`http://127.0.0.1:4775/ai-itrade/login`的立即注册/忘记密码分别进入原`/client/register`和`/client/forgot-password`，原verify-email/reset-password/ClientAuth/通知owner保持。原生表单→本项目SMTP实际收件→原API一次性验证/重置→真实密码会话；旧密码和旧会话失效。验证码和重置Token仅在内存处理，未放浏览器命令行、Git、截图或Linear。Token确认实测层为HTTP，不能冒称原生fragment流程；原页面生命周期未变证据引用B5。新合成身份零Workspace/企业授权，登录显示暂无可访问空间。提交期间注册/找回链接跟随表单真实内部pending禁用，不复制账号表单、身份或Token体系。

Admin仍为Foundation原壳、原SysUser和显式企业grant：`http://127.0.0.1:4775/admin/plugins/ai-itrade`。原非业务Admin和六类核心管理菜单未重写；本批截图作为回归，不算新Admin模块。SysUser与ClientMember身份空间不混用。所有数据均为本项目隔离test合成样例。

## 正式门禁和真实成功/拒绝

| 独立范围 | 候选→本地提交 | 正式门禁 |
| --- | --- | --- |
| 865-225 M1 | root→b3575f5 | IT-008-D/run-iazX4I PASS |
| 865-224 A | e109882→0cdcdad | IT-031-A/run-XeOrgl PASS |
| 865-222 B | 1a72abf→0f71809 | IT-031-B/run-RgLckv PASS |
| A/B共享装配 | root→572df31 | IT-004-L/run-IW1V6r PASS；代码前置task_c51a17346c0e |
| 865-227 D | 8bf8007→2a96ec7 | IT-031-D/run-KLzg3W PASS |
| 865-226 C | 0965116→818d180 | IT-031-C/run-wh1QOW PASS |
| 865-223 M最终 | 最终HEAD索引 | IT-004-L/run-slwgWY PASS；完整API/Web类型、精确lint、全部业务/账号/语言证据重读 |

主A/B414真实HTTP、6组检查、9个范围×时间窗组合及52个产品源码哈希绑定证据PASS。A包含真实分派/派生线索跟进/重登/撤销、显式权限撤销、跨企业/跨用户、伪造归属、并发CAS/重复请求、原审计。B新增两项独立SQL复算、八项分页总数与同范围明细及旧六项/五问兼容；旧六项原查询与B9有效复算证据复用，未虚称重新独立实现六个SQL。原生390实际Enter分派→Enter撤销；切换无assign权限企业立即清空旧任务并拒绝；1440指标明细Enter跳到准确lead/campaign并展示真实跟进版本。

额外30真实HTTP/4组通过原审计失败503回滚、失效成员脱敏且可撤销旧分派、原聚合范围锁直到成功审计提交才释放且撤权等待/旧asOf不保旧权限、账号停用401及启用后旧会话仍401。临时触发器/函数、分派和成员状态均精确恢复；原业务跟进版本为真实历史，不回滚历史。另4次只读HTTP边界验证和11次定向原owner回归PASS，包括成功任务导出有附件头、拒绝403无附件头、v1六/v2八、贸易/活动/线索/问数/本人文件查询、无残留验收触发器/分派。

C额外34HTTP/6组覆盖五语匿名401、跨用户/跨企业403、伪造企业403、有权运营读取准确v2和无权导出403；额外模型请求0。D13HTTP/2组、两份真实本地SMTP磁盘收件通过待验证登录401、验证重放/非法Token400、重置重放/非法Token400、旧密码/会话401、新密码登录200及原审计。原生注册/找回表单、登录pending及新账号无空间已实际打开。未改变的过期/限流/跨产品Token/旧重置页面复用B5/B11证据，不重复耗尽登录限流。

最终双端正式IT-004冒烟、clean HEAD重启、原生同SHA两宽截图的实际回执另写B12-final.json；不是以启动请求成功代替ready。真实HTTP期间冻结API源码，未清限流或增权降低预期。

## 保留的失败、未测和边界

- 初版边界工具试图修改已撤回publication的时间/范围作为负例，被原不可变触发器以55000原子拒绝；未改变任何字段、未禁用触发器、未绕过owner。工具修为只读后验证精确上界前后毫秒及enabled原触发器。初次FAIL及错误cleanup提示保留；最终读回原行完全未变，无待清理项。
- **NOT_RUN**：恰好位于7天from边界的真实API数据库夹具、非法Workspace/非合成不可变历史夹具。原SQL的>=from/<to、当前三窗口和合法隔离数据已通过目标/HTTP/SQL；不能把这两项夹具写成通过。
- 审计故障初工具预期500，原Gate.safeError合同实际503；修工具遵守原503且仍强制状态与审计回滚，不降低安全断言。语言历史API按降序返回，工具改为按revision=2定位，不改API。
- 截图必须打开PNG目视，单纯无横向溢出不等于视觉验收；固定侧栏长截图曾出现拼接伪影，最终改为真实视口截图。Token确认HTTP与原生表单分开记录；母语专业质量NOT_RUN。
- 最终原生截图helper首次对Orca eval结果重复JSON解析产生SyntaxError，页面未发生业务写入；修为与五语helper一致的单次解析并补lint，初次失败另保留B12-native-final-parser-failure.json，最终运行SHA与截图索引重新生成。
- 冷启动导航曾在内容就绪前重置Orca视口，390检查读到实际1108而拒绝验收。补为内容就绪后重新设置并读回真实CSS宽度；未改页面CSS或降低390断言。初次失败保留B12-native-final-viewport-failure.json。
- Admin截图helper曾将region的aria-label当作可见文本等待而超时，实际页面及27/29原台账数量正常；改为等待真实已加载台账控件和可见说明，失败保留accessible-label-failure.json。新增只读--check供工具先校验，--final仍强制干净HEAD与同SHA截图。
- SMS/手机号可信绑定、原AF118/119历史数据库套件、旧离线知识loader白名单和跨项目消息缺口引用B11，不连接其他库、不重新长时间盘点。不宣称本批全套历史回归或完整父卡验收。

必要产品修正：A在DTO转换前严格拒绝constructor/__proto__等多余JSON键，不能被class-transformer丢弃后当合法；原营销任务Controller仅在授权导出实际成功后设置Content-Disposition，403不带下载附件头。均有目标及真实HTTP证据；账号入口UI插槽只在client组件间传递，不进入原认证模型。

## 数据库、费用、来源和剩余工作

仅127.0.0.1:55440/ai_itrade_test，实际database/user/sessionUser、ai-itrade-test-postgres容器及ai-itrade-test-postgres-data卷每次写入前核验。本批无新schema/迁移，复用原55项迁移与原分派表；最小RBAC登记首次2项、重复0，只有A企业指定合成维护身份。原撤权记录不恢复、普通角色不增权。只定向变更本机忽略test配置：协作入口开关、原请求cap32→36；重复prepare零变化，其他隔离配置不变。未source整份.env.local，凭据和邮件/Token原文不上Git、截图或Linear。

真实模型新增**5次成功、0重试**，原累计**33/36**槽。prompt826/completion797 tokens；新内部保守计提**0.008028 CNY**，累计含预留**0.105082 CNY**，历史unknown未结**0.028384 CNY**保留。新费用/预留≤0.15、原总1元硬上限均未提高；供应商实际账单**UNREPORTED**，不是实际扣费。精确五Run/Trace见B12-model-accounting.json，最终只读回账不再调用。无图像、短信、向量收费或新渠道。

产品工程约**56%（51–61%）**，基于冻结19项的等权粗估，非UAT/合同验收率。沿B11约54.7%方法，仅PLT01/02=88/85、MKT01/02=98/65、ANA01=58，其余沿用；合计1064/19=56%。A补实际协作入口、B补可靠处理指标、C证明五语链路、D复用入口，不能计成四整套新系统。主要仍缺向量/解析与企业共享、图像、资讯/OCR、三平台通信、完整Admin配置、部署和UAT。

工单率另按Linear完整分页实读。沿B8排除8个结构父卡118/113/112/141/145/121/111/117后计算去重叶卡；叶卡包含组件/工具，不等同产品完成度。收口前121卡/67Done、113叶/66Done；最终865-224/222/226/227/223实际状态与新关闭率见B12-linear-status.json，不以预计数替代读回。112仍部分完成，113/138/141/145/153/155及相关父卡blockedBy和完整范围保持，B11负责人接收不反填。

下一批仅负责人新授权后启动：优先知识owner企业共享/向量运行条件、完整Admin业务配置与未完父卡真实前置；新增模型额度仅剩3/36槽且费用/unknown仍按原owner，不自行抬限。非业务Admin必须继续定向复用Foundation，原仓文件、依赖、环境、库、存储和进程只读。

## 服务复现、查询及停止（仓库根）

Node24、锁定pnpm10.0.0、Next16.4.5；Web4775/API4776、SMTP4777、本项目PG55440。保留最终可访问服务，不在收口时停机。

- `node scripts/ai-itrade/test-database.mjs check`：实际库/身份/容器/卷。`... status`查55项迁移，`... up`启动专用容器；未经审查不migrate，不reset或删卷。
- `node scripts/ai-itrade/test-smtp.mjs status`；需要时`... start`/`... stop`，仅127.0.0.1、本地合成收件、无公网中继。
- `node scripts/ai-itrade/test-host.mjs start`，随后`curl -fsS http://127.0.0.1:4776/api/ready`并实际打开页面；状态看忽略runtime.json与端口，没有status子命令。
- 停止Web/API：`node scripts/ai-itrade/test-host.mjs stop`，原入口核验自身PID/birth/CWD；等旧进程退出后才重启，不停止其他项目。
- 如需停止测试库，先check确认同名容器/卷归属，再`docker stop ai-itrade-test-postgres`；保留卷，不操作Foundation或其他库。
- 无收费复验：`AIJ_VERIFY_WRITER=IT-004-L pnpm verify:task -- IT-004-L`、`node scripts/ai-itrade/b12-model-configuration.mjs accounting`；它们重读已有证据/原预算，不重复生成。不要无人重跑五语收费工具。

所有服务、配置、依赖和存储与Foundation隔离。最终同SHA截图、运行和Linear索引PASS后才作为该批完整交回，OWNER_CHECK_PENDING由负责人按批检查。
