# IT-070-M — IT-B48 业务迁移实包与部署验收

状态：CODE_VERIFIED / OWNER_CHECK_PENDING。属于获授权 B48 有限批次，root 唯一集成 Writer；总预算上限12有效工程小时，本卡3小时以内收敛。起始 `ffc97a75efdccd526e65688daf4696d28895e66b`，原合同 C `cf14729d`；I-M `task_9f8615306269`。依赖已实际集成 I-A `task_9688d7d63d43`、I-B `task_d316a188f338` 及只读兼容修复 I-A `task_0fbbe3991176`、`task_cbaddad99342`。所有候选均明确 STOP 后精确接收；本卡不修改 Foundation、应用、schema 或原配置。

## 实际差异及复用

新增 Node24 原生便携 CLI、私有文件/原子 journal 与独占锁、原客户端认证 HTTP 适配、三行业纯合成 Git 样包、公开占位 profile/显式 selection、交付打包器及原隔离环境验收/证据核对。没有新后台、SQL导入或新的持久化 owner，所有业务仍由原 marketing/trade/knowledge/catalog/client-files 的 DTO/Guard/Service/审计执行。

HTTP 原 Cookie/Origin、逐请求鉴权、有限响应读取、禁止跳转、明确写路径白名单、只允许HTTPS或loopback HTTP。读取错误只回安全码；不会打印凭据、私有响应正文或生成正文。文件/配置/包/key/journal为0600，拒绝符号链接和覆盖，Git内实际输出须忽略。journal 原子落盘并fsync，进程/主机绑定锁；同源目标/账号/计划完整绑定，不确定非幂等请求不自动再建。

业务语义由 C/A/B 合同定义：当前资料用目标账号重建且步骤1；历史结果/联系线索/版本保存为来源归档和附件，不重建AI Run、费用、身份或激活旧链接。私有内容/真正密钥/旧账号不进Git；Git样包仅基于已提交的人工纯合成三行业资料。打包后18文件，明确排除macOS AppleDouble、xattr、凭据和实际数据。

## 原环境及真实证据

只使用原已核验 `127.0.0.1:55440/ai_itrade_test`、Web4775/API4776。运行时应用来源 `ed95bfc91804aabe1cc58bf8d31a68e08418f2b0`；后续提交仅文档/本批工具，不冒充新版应用构建。没有停止或启动其他进程、reset/迁移数据库、授权账号或调用云端。没有新增UI，故不重复未变页面截图/应用重构建。

| 检查 | 实际结果与范围 |
| --- | --- |
| 原接口三行业迁移 | 40项：上传1、营销3、贸易3、知识3、行业9、来源归档21；COMPLETE；同journal重跑全部回读，无业务写入 |
| 断点恢复 | 真实服务器创建营销任务后，客户端受控丢失确认响应；UNKNOWN；重跑不再POST；明确目标ID完整核对后认领并继续COMPLETE。是受控丢确认，不声称真实服务器崩溃 |
| 原权限拒绝 | 原跨企业context有operate，但原企业知识API403；写入前拒绝。改用既有知识授权完整的合成A范围测试，未补授任何权限 |
| 当前实际资料包 | 加密503068字节，2营销/2贸易/48知识/9行业/11归档，3附件；解密、文件逐字节提取校验、137项原API导入及同journal重跑COMPLETE，映射一致 |
| 含历史补充包 | 加密555587字节，2/2/48/9/86归档、4附件；原接口完整末尾复读、加密校验及217项导入计划通过；未执行这包整包导入，不以当前包137项冒充217项通过 |
| 保留核验 | 原17张业务表的每条行摘要多重集保留，79条原模型reservation、Run和预算保留；新增模型0；新增记录数恰好等于样包+受控断点+当前包，无重复导入记录 |
| 仓库外便携检查 | 最终tar解压至 `/private/tmp/itrade-migration-final-xFrSUy`，无node_modules/安装步骤；68测试全部通过，inspect样例VALID |
| 目标守卫 | 合成源→非合成context在写前拒绝为合同测试，未接触真实生产目标；真实业务→生产仍需显式开关，原API权限继续生效 |

完整私有证据：`.artifacts/itrade-test/B48/{http.json,actual-apply.json,actual-repeat.json,preservation.json,portable.json,proof.json}`；当前导入/重跑绑定现有format/import/privateIO/http/CLI源hash。原HTTP193调用含成功、拒绝和断点，原import/format/privateIO未变；后续只收敛非法JSON的安全错误信息，目标运输回归和当前CLI实际重跑覆盖现有版本。工具包每文件hash及最终tar hash在私有delivery-manifest中。包范围、文件位置、服务器命令与校验和见 [迁移交接](migration-handoff.md)。

新增业务记录严格为：营销6/贸易5（含样包、受控断点及当前包）、知识147/知识版本151、行业批次18/行18；原方案/结果/活动/线索/问数/模型执行记录无新增，源历史不作为新执行。登录/读写产生原owner正常会话和审计；工具进度与日志不复制业务正文。无接口/权限/schema/产品页面变更。

## 失败与修复保留

初次目标B知识管理403按原权限正确阻止；旧行业sources404正确拒绝，因此最终明确选最近9个三行业批次，并冻结原48知识等ID，不声称全库。真实导出发现原营销list/detail创建时间表示差异，由原A Writer专门兼容首读表示，仍对两reader全字段末尾复读；后续发现原lead变化从revision2开始，由原A Writer专门验证2..当前且最多100条，明确原revision1初始快照不可提供，未放宽通用版本完整性。两次候选分别正式A `run-aVeA0j`、`run-H4esIa` 通过并推送/回读，之后真实含历史导出EXPORTED。

打包首版包含macOS `._`伴随文件，已改为显式文件名集合、no-xattrs和tar成员精确比对，最终18文件且仓库外68/68。早期工具测试语法和只读预算查询text/uuid类型差异在正式门禁前修复，无数据写入。M正式前两次注册校验失败保留为 `run-8ZMW6x`（缺原数据库目标前置）、`run-Rk1K1C`（未声明Writer变量），随后补原目标守卫并显式root唯一Writer；没有移除守卫或降级effects。

正式命令 `AIJ_VERIFY_WRITER=IT-070-M pnpm verify:task IT-070-M`：**PASS**，`.artifacts/verification/IT-070-M/run-k7toyO/report.json`。包含68目标测试、全部迁移/验收代码窄lint、原DB目标guard及保留核验、实际包/HTTP/便携证据核对、差异检查。C/A/B各自正式通过记录保留；未变应用/栈不重复重型构建或模型验收。

## 交接与限制

交付为安全可分发工具tar + 实际加密包及匹配独立密钥；实际资料只存Git忽略目录。建议只选一个包在目标独立测试企业迁入，保留同一journal；当前包已整包导入验证，含历史包已导出及预览验证。需要真实业务上线时源/目标真实账号、权限、插件配置、环境、备份及正式业务验收由服务器原owner管理，不能把本地合成资料或口令倒入生产。

人工核对：原营销/贸易列表查看新记录步骤1及目标归属；打开贸易原文件；原企业知识查看当前资料、inactive和历史归档；行业页查看三行业/主题；extract取原Word；确认COMPLETE并按同journal重跑，再继续人工编辑。没有自动发布、外发消息或AI生成。原接口间无全局事务，UNKNOWN/PARTIAL必须保留现场核对，不能删journal重来。

root完成当前卡原名提交和授权dev正常推送/远端回读后，I-M才完成；最终状态 OWNER_CHECK_PENDING，不代表负责人正式验收、云端部署成功或第三方已测通过。后续服务器可按交接文档部署，当前无阻塞实现；云端未执行属于交付边界，不回填通过。
