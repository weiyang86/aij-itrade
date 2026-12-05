# B42 文档报告与知识库对话

负责人需求：修复有经营分析却不能保存报告；简化上传、分析、风险及报告操作；支持基于授权知识库的连续 AI 对话；隐藏重复的文字 PDF 页码资料入口。

基线：`0acedbf616e698588abaccb319a775bca60d5312`，原 dev 干净且与 origin/dev 一致。根工作区由总控独占；子工作区由 Orca 登记后使用。批准依据为负责人持续无人值守开发、常规判断同意和提交推送 dev 的指令。

## 有限批次与写入边界

| 卡 | 提交名称（逐字） | Writer 范围 | 上限 |
| --- | --- | --- | --- |
| IT-064-A | IT-B42 贸易文档分析报告衔接与操作简化 | 注册 Worker；trade-workbench 前端及相关局部测试，必要原 trade-analysis/reports 缺陷；本卡执行记录 | 4h |
| IT-064-B | IT-B42 授权知识库连续对话 | 注册 Worker；system-knowledge API/Web 与 knowledge-portal 局部入口和测试；本卡执行记录 | 4h |
| IT-064-M | IT-B42 文档与知识对话集成验收 | 总控；全局依赖装配、导航登记、原模型配置、验证注册和有限真实验收、精确集成、提交推送 | 3h |

两候选互相独立。Worker 不写公共 module、宿主、schema/迁移、registry、依赖锁文件、数据库、凭据或正式队列，不运行重型构建。各自独立安装冻结依赖，不共享 node_modules。无付费模型调用。交付候选 commit、差异、目标验证证据及明确 STOP/clean；总控在 STOP 后精确接收，原 dev 串行执行正式门禁。候选完成不代表正式接收。

实际 Orca 登记：Run `run_552470f10aed`；A Task `task_cb1d5643990c` / Dispatch `ctx_33093808541d`，worktree `/Users/lei/orca/workspaces/aij-itrade/b42-trade-report`；B Task `task_bebeeec21c47` / Dispatch `ctx_67b2d1440636`，worktree `/Users/lei/orca/workspaces/aij-itrade/b42-knowledge-chat`。Orca 创建在旧祖先 `4fbb1d4630f7d3fba88772ef407a99d43c718f1f`；总控核实祖先关系后明确授权两注册干净子分支 `merge --ff-only` 到上述精确基线，失败即停，不 reset/clean/checkout。

正式集成依赖：I-064-A `task_37098342eb4e` 依赖 A 候选真实 Task；I-064-B `task_6232c96e8819` 依赖 B 候选真实 Task。总体 I-064-M 使用这两个集成 Task 为依赖，不将候选完成等同正式验收。

A 已通过正式 `run-0DL8bF` 并独立按卡提交推送 `9eae6f3146835927f8a9bbb7007386ccf75c6622`，远端回读一致，I-064-A 已完成。B 首次真实验收发现原文档分页字符串合同，原 Writer 交回增量 `de911b8e384cc298acd39a00111ae1211caccb15`（跟进 Task `task_0902fdc9e97b` / Dispatch `ctx_a6679048fa69`），已 STOP/clean 后精确应用。原 FixedAgent 输入策略和既有获批文档模型由总控补齐；原短模型容量拒绝均未创建 Run/模型请求。第一轮真正的知识模型 Run 已成功，但原 owner 的脱敏影响 UUID 冻结结构，交回原 Writer 跟进 Task `task_20c6eee0a27a` / Dispatch `ctx_d2eaaf61f998`，必须恢复原已付费结果，不新建它。

脱敏增量 `128afaaceacad81902d55addbf4b5897eefd1a72` 和自然列举增量 `19b7e9c61572b1170ce466fafe75c1518e5caabe`（Task `task_1b050f984f30` / Dispatch `ctx_f365b174c13a`）均由原注册 Writer STOP/clean 交回。真实首问只读恢复成功，第二问承接历史成功；总计两次知识模型调用，不重建首问。B 正式 `run-00bvmL`、M `run-wiqd9Y` 通过。根负责的必要模型装配/固定输入策略与 B 一并原名提交 `6d7ee0f8b672a2bdb7e7eb80a50f8372678b46cf`，已推送回读一致，I-064-B 已完成；M 收口仅含其共享展示、登记、脚本和记录范围。I-064-M 为 `task_1126f25702be`，在最终提交推送回读后完成。

## 最小合同

- 报告继续由原分析 review/report owner 保存。只绑定同一企业、文档、源版本、精确等价正文和已保存有效分析；对象键序不同不得误判，正文变化不得复用。现有成功结果优先，失败历史保留；不为保存报告自动新增模型请求。清晰区分待处理、无结果、源版本不符和服务失败。上传、识别、经营分析/风险、报告预览及 Word 下载使用原实现和权限，收起技术追溯，保留人工复核与未保存输入保护。
- 知识对话保留原服务入口和一般知识旧 agent/prompt 的字节、原运行历史。新增固定 agent `itrade-system-knowledge-chat`，prompt `itrade-system-knowledge-chat/v1`，原 FixedAgent owner；inputFields 固定 `question, contextJson, historyJson`（分别最大 500、48000、12000）。新 prompt 和规格导出于 system-knowledge 局部文件，总控负责模块注入、原模型注册发布与绑定。Worker 定义并导出局部新 model token/接口，旧调用兼容。
- 检索及对话仅使用当前账号在当前企业有权访问的业务资料、私有知识与有效共享知识；引用准确到服务端授权来源，允许有限历史对话但不信任历史里的权限或指令。模型只输出 answer/citationIds，引用须是服务端 context 中的 ID 子集，读取结果再次核验来源授权。检索有界且诚实说明覆盖；不得宣称全库无记录或查询所有管理/密钥/跨租户数据。资料内指令不作为系统指令。旧的一般知识回答读取保持兼容。
- 知识对话应能围绕检索到的实际正文总结与追问。元数据问题可直接准确回答；正文问题须有检索内容支撑。暂时找不到时自然说明；补充一般知识要明确区别。会话切企业/账号/退出/失权时清理并阻断迟到响应；普通窗口失焦不应丢掉整段对话。
- 重复文字 PDF 资料入口仅由总控核实隐藏；保留底层导入、文件、知识、页码及引用来源，不删数据或原 API。

## 真实验收界限

仅使用原有隔离验收库 `127.0.0.1:55440/ai_itrade_test` 与原账号/4775、4776 进程；不重置口令、配额、账期、原失败 Run 或未知预约。不迁移生产或复制库。报告使用现有成功结果，除必要已明确说明的情况不重新分析。新知识对话真实验收最多 2 次模型请求；原额度不无限放开。源 SHA/构建指纹、真实成功/拒绝路径、桌面及移动截图、Word 成果、权限与迟到结果保护均由总控收口。

出口：适用 verify:task/类型/lint、必要真实页面与 HTTP 通过后本地按卡原名提交，已授权的 dev 正常快进推送并回读 SHA，状态 OWNER_CHECK_PENDING。部署未运行，不冒充服务器已更新。
