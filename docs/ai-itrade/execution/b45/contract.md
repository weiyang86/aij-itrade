# B45 三行业样例与业务详情五语

负责人要求行业主题样例围绕新能源与便携储能、3C 消费电子、汽车零配件重新生成；界面切换语言时详情标题、步骤、板块提示一起切换。延续无人值守、必要判断与逐卡推送dev授权。基线 `aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69`，根dev/origin一致干净；Run `run_c04ad8340380`，总控terminal `term_723ff9e7-9d62-4565-80f1-5a2ec2a07801`。四卡12有效工程小时上限，A2h/B3.5h/C3.5h/M3h；完成本有限批次后OWNER_CHECK_PENDING，不部署服务器。

| 卡 | 原名 | 唯一Writer |
| --- | --- | --- |
| IT-067-A | IT-B45 三行业新版样例资料 | 行业API常量、业务专属版本化样例包、行业目录UI及其五语 |
| IT-067-B | IT-B45 经营分析与知识页面五语 | 工作台/分析/知识/沟通等非营销贸易业务组件静态文案 |
| IT-067-C | IT-B45 营销贸易流程五语 | 营销贸易各步骤、成果/方案/报告、活动线索/交接静态文案 |
| IT-067-M | IT-B45 行业样例与五语集成验收 | 根共享locale接缝、Shell/原偏好说明/host装配、registry、原隔离DB实际导入、正式验证和提交推送 |

## 复用与固定合同

实际候选：A `task_8ab2af8948fb` / `ctx_a9e782e2ad57` / 原注册b44-decision-api；B `task_a9cdbb99d22d` / `ctx_9cc92e0ce68f` / 原注册b44-decision-web；C `task_cee98a11aefd` / `ctx_f2c9ff83ec45` / 原注册b43-marketing-flow。三路均已ready，精确边界和接续要求见a/b/c-spec.md。

实际集成I-A `task_51ec351338ba`、I-B `task_04b19935a5e1`、I-C `task_ed99b01db2e2` 分别依赖上述真实候选Task；最终I-M依赖三个实际集成Task，不把候选完成冒充根接收。

I-M实际 `task_bf0bf17ce8ae`。原只读开账已保存本机私有B45-opening.json：17张原表、79条已有模型预留、原账期/1168次/10元与catalog/pin；较B44交付78多出的一次发生在本批开账前，不能归为本批调用或重置。本批相对实际开账新增模型请求目标为0。后续完整候选与正式接收见[a-integration](a-integration.md)、[b-integration](b-integration.md)、[c-integration](c-integration.md)；最初局部API13/Web16证据保留，最终A正式覆盖API23/Web28。

原personal-preferences/dictionary.ts已拥有zh/en/id/th/vi、本人偏好持久化与导航翻译；原ITradeShell接收locale，现业务子树没有locale上下文且大量静态中文。复用原语言枚举/读取/保存/CAS/会话owner，只补业务文案缺口，不新增偏好、翻译网络服务、Admin外壳或身份实现。原industry-catalog已有三固定ID、三主题、CSV/text导入、幂等与准确知识原版本；复用这些owner，不复制知识库、索引或Run。

根M冻结 `_components/business-locale/{text.ts,context.tsx}`。纯消息合同 `BusinessMessages=Readonly<Record<中文UI模板, readonly [en,id,th,vi]>>`；`useBusinessText(messages)`返回`t(source, {count,...})`，`useBusinessLocale()`返回原PreferenceLanguage；未包Provider默认为zh，保持旧组件/测试兼容。参数用`{name}`，只插值，不翻译参数。根ITradeShell用原locale提供Provider，**locale变化不得成为业务key，不重挂载/清空草稿/中断幂等绑定，不发业务保存或模型请求**。Worker可从根定向复制这两个冻结文件到自己工作区用于局部类型/测试，但不能修改或暂存提交；根M唯一owner。每卡消息文件独占，不共同编辑中央词典。禁止DOM扫描替换、递归翻译任意文本、MutationObserver、机器翻译用户数据、组件render时调用异步API、按语言修改权限/路径/字段/状态枚举。

只将明确UI标题、标签、按钮、选项、步骤、提示、空态、已知错误消息送入t。企业名、任务名、原文、知识资料、来源引文、模型答案、聊天、人工输入、文件名及精确版本/digest/Run保持原值，不能因相同中文恰好命中而被误翻。动态提示提取模板并逐个传参数，不能对动态业务正文作猜测或全局替换。代码/合同enum保持原值。用户界面使用自然专业措辞，五语均完成，不以英语填充其余语言。

样例：保留固定ID sample-industry-1/2/3及主题compliance/overseas-market/trade-operations和既有DB约束；新名称按指定顺序。版本化新样例包v2026.12，三个行业×三个主题至少九篇有用且互相一致的合成测试资料，覆盖产品/询价采购/目标市场/履约物流/需人工核对的风险，明确不是现行法规或真实企业数据。提供UI明确“载入本行业样例”将当前行业/主题的样例填入原导入草稿，**只填草稿不导入、不覆盖已绑定请求**；仍由用户原明确导入入口保存。允许提供安全CSV下载，保持原原文语言。根仅在原本机已核验合成企业，通过原HTTP导入九篇新版知识资料；保留旧批次/资料/凭据，不删除重置、不改旧版本、不对服务器写数据。历史generic测试资料不冒充新行业内容。

候选Worker都必须在独立已注册工作区、已确认前Writer STOP/clean后接续，起点采用精确基线。由于系统盘仅2.1GiB可用，复用各自既有独立冻结依赖和注册工作区，不再复制安装三份；核对本工作区lock/版本/目录为实目录，不共享node_modules/env/DB。写前核对分支/HEAD/remote/status；保留旧分支提交，新B45分支从基线建立，不reset/clean。若原工作区dirty或前Writer存活冲突，停写回报。Worker不做DB/模型/服务启动/全仓build或远端操作。目标测试和局部类型/lint通过、原名本地候选提交、STOP/clean交回SHA/Task/Dispatch/失败。根串行集成、正式verify:task、原生产构建、实际五语/原语言草稿保留/行业导入与查询拒绝路径后原名提交推送和远端回读。模型新增请求0，原实际开账79/1168、10元及历史保持；原4775/4776/55440，仅根调整自有运行。
