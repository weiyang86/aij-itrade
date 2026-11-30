# IT-B13-M 共享装配与串行集成验收

Run `run_ea85fb033593`，Linear865-230，集成Task `task_0a043fc1c4bf`；总控独占dev。实际开工2026-11-30 09:35:01，硬截止15:35:01北京时间。起点干净dev `2063b08e8d94d5f7b36f7a348b16bbc299962be5`，B12 `task_ae5bfa9b62fd` CODE_VERIFIED可作代码前置，负责人待接收保持。本批不push、部署或自动续批。

本文记录通过的代码/实际环境验收；最终提交SHA、干净状态、实际启动SHA/PID/ready、同SHA两宽截图及Linear回读，由忽略目录 `.artifacts/itrade-test/B13-final.json` 的PASS封口。该索引未PASS前，不把文档提交当成最终运行验收。批次出口OWNER_CHECK_PENDING，代码验证不代签负责人或独立人员验收。

## 交付与访问

| 完整独立功能 | 实际地址 | 可操作流程与边界 |
| --- | --- | --- |
| 三类合成贸易资讯来源问答 | http://127.0.0.1:4775/ai-itrade/trade-news | 真实邮箱登录→授权企业→读报/行业/政策合成来源V1→原模型答复→历史重读→引用位置与原文→JSON；已有三条成功结果可直接打开，不必再次收费。本人资料范围，七天原保留期；非实时新闻/现行法规。 |
| 企业知识共享审核与词项检索 | http://127.0.0.1:4775/ai-itrade/knowledge-sharing | 作者选择服务器保存版本/用途→申请→同企业另一位有明确review权限的ClientMember核对准确原文→批准→作者明确单独发布→有原query权限的普通成员检索/定位→撤回即时拒绝。批准与发布分离，词项检索非向量；共享模型问答未接。 |
| Admin模型运行与关联审计 | http://127.0.0.1:4775/admin/plugins/ai-itrade/model-operations | 原SysUser登录→真实当前项目Run分页/状态、模型、时间筛选→详情/Trace/计提与供应商报告状态→额外企业grant核验后的业务台账→脱敏元数据导出；原用量/Trace/审计页直接组合原组件。无密钥配置编辑。 |

API仍为 http://127.0.0.1:4776/api，真实就绪 `/api/ready`；两端入口 `/ai-itrade`、`/admin/plugins/ai-itrade`保持。菜单由真实服务端权限与test开关返回；查询权限不附赠管理、审核、发布、导出或其他企业范围。原Foundation主仓只读HEAD再次核对为 `224a2d3735ca20579b1fe2603bfb228b07a51c16`，没有写其文件、依赖、环境、库、存储或进程。

## 派工、候选与接收

仅两空席，先C/D，收到明确STOP并由Orca释放后补A/B；没有关闭其他项目终端。每Issue唯一Writer/注册worktree，未接管B3历史unverifiable任务。四实现Worker及三次只读复核均succeeded/exited/released，实际回读 `.artifacts/itrade-test/B13-workers-final.json`。共六个实现片段A/B/C/D/M1/M，未扩A第二片或另开第五条功能线，预算上限8片/18有效工程小时保持。

| 卡 / Task / Dispatch | 注册worktree、来源 | 候选SHA → 本地dev候选接收 |
| --- | --- | --- |
| 865-228 C / task_605ec36eed48 / ctx_c69bd6be524a | ITRADE-B13-TRADE-NEWS；2063b08 | bf321f59a34a30eaed1d023a93f09757a49a286f → 92a54b7 |
| 865-229 D / task_c864d44fc865 / ctx_1557e04a7a84 | ITRADE-B13-ADMIN-MODEL；2063b08 | 80f802caecaa0299c60c997617d032987f227979 → f4ab851ed5b7c0ad32fa989cbde358b7d831094e |
| 865-232 A / task_1f462d0f7311 / ctx_5d81397c9fcd | ITRADE-B13-KNOWLEDGE-SHARING；2063b08 | 5e5396bd0043fe35f4fd3d4b33ef737ef3c9417d → 8b3e5ee |
| 865-233 B / task_f53603471d7a / ctx_12ef5a13f3aa | ITRADE-B13-KNOWLEDGE-SHARING-UI；9e475cb | 62119b3951b5f946f3c4815d03201fdac2f32973 → 203dc6b940764d7dd9757814bb7f3f6f885d73bb |
| 865-231 M1 / task_619501306b0a | 原dev独占共享；2063b08 | 初段9e475cb70873b5b48d595053a1e04a89549587fc；余下原owner/公共集成在本M提交 |
| 865-230 M / task_0a043fc1c4bf | 原dev独占，所有Writer STOP后串行装配 | 本标题本地精确提交，完整最终SHA见B13-final.json |

worktree完整前缀 `/Users/lei/orca/workspaces/aij-itrade/`。B引用实际代码前置 `task_3e175964cdf7`（9e475cb CODE_VERIFIED），不是等候落后的origin/dev。只读复核Task `task_f6715a715d37`、`task_e44fb3dfcc0d`、`task_bca33cbb6656`不算业务实现模块，也不冒充负责人接收。

## 公共接线与实际修复

原AiKnowledgeApplicationOwner仍是正文、不可变版本、问题/答案与七天保留期唯一owner；新增单源准确版本选择、拒答selectedSource绑定、原版本管理/授权回调。不通过作者身份冒充查询者，不把visibility改all。通用旧知识接口也重新核验选定来源，失效/删除或版本变更后的旧拒答不能绕过资讯入口保护。原Runtime在业务事务外调用，提交前再验证；原Run/Job/Trace/预算/审计保持唯一。

共享新表只保存申请、独立决定、发布引用、CAS及幂等元数据，不复制正文。原真实ClientMember、有效Workspace成员、原RBAC与可信企业映射共同判定；发布前用当前操作者读准确版本，再原子切换指针。私有新草稿不覆盖旧发布；失败保旧版本。Gate锁顺序为ai-itrade→aij-ai→成员/权限，空列表也核验原owner及生命周期；manage与query按操作拆分，query-only成员不被要求额外operate。

Admin新查询在原AI owner内选白名单，同一SQL快照取分页总数/列表、同一SQL取Run/Trace，避免并发结算导致分裂。每次原SysUser会话/权限/项目/lifecycle复检，原审计事务一致。业务来源使用同事务AdminBusinessAccess显式企业grant与对应台账权限；无映射/无授权均不回正文。原Trace shape投影复用。非业务UI直接导入原AdminShell/useAdmin、AdminAiUsage、AdminAiTraces、AdminAuditLogs及PageHeading，源blob见D-candidate.md；仅共享原金额格式器新增export，不复制外壳或另造成本账本。

实际失败及修复保留证据：Prisma SELECT void的advisory lock反序列化503改为原执行入口；资讯NFKC归一后的响应比较、pending原Run重读、拒答来源绑定与旧早期B13行兼容补齐；Admin单快照与锁顺序、共享空页owner/权限AND按只读复核修复。原生截图发现dl全局网格把共享范围挤为竖排、Admin min-content在390被裁切，均仅改插件局部CSS；来源弹窗保持挂载并恢复焦点，审核按钮消失后焦点留在对话框。目录刷新又发现A实际返回分页对象而B误按数组，导致接口200但组件显示不可用；root改为真实page/total/items合同与目录分页，补启动成功、翻页、错误范围/数组拒绝目标，并加入真实HTTP两页及原生目录复验，失败截图不作最终成功证据。未改AdminShell或globals.css。

## 数据库、权限和模型

仅 `127.0.0.1:55440/ai_itrade_test`，实际database/user/sessionUser均ai_itrade_test，PG16.0014；原目标保护每次写前核验容器ai-itrade-test-postgres、卷ai-itrade-test-postgres-data。三份最小审阅迁移：`20261130104500_ai_itrade_trade_news`、`20261130110500_ai_itrade_knowledge_sharing`、`20261130111500_ai_itrade_news_refusal_binding`；共58迁移，原deploy入口重复运行验证。最后一份只用可信关联回填早期本批selectedSource，不改正文、状态、时间、Run或无关历史。无reset、复制真实库或第二测试库。

受保护资源入口 `b13-resources.mjs plan|apply`幂等，重复无差异；仅指定合成A企业作者publish、不同审核身份review和原SysUser元数据导出，未向普通角色/全管理员批量授权。临时拒绝测试只恢复精确测试前状态、移除本次新增grant和精确CID故障触发器，不恢复历史撤权。私有配置仅定向模型请求cap与两个test导航开关，其余DB/JWT/Cookie/SMTP/端口/存储保持；未source整份.env.local。

原预算33槽开工，受控cap=41（33+8≤44），原1元硬限保持。实际新增3次、3成功，无重试；累计36/41。输入821、输出279 tokens，总1100。新增内部保守计提0.003874元；累计计提含预留0.108956元，历史unknown预留0.028384元完整保留。三条供应商金额均UNREPORTED，不能写成实际账单0元。没有shared模型/embedding/图像/SMS调用；原生检查与重复验收不新增付费请求。

| 合成来源 | 原问题 | Run / Trace |
| --- | --- | --- |
| 读报，2026-11-30，B13-NEWS-001，V1 | cmx2nkni30003nfuocl60bdbi | d1604d88-238f-44b1-ae09-1ee92fc4083c / 81e7c6f2-40e9-42a6-9d7f-cc971047b9a7 |
| 行业，2026-11-30，B13-IND-001，V1 | cmx2nmvv4000anfr5wj03qkmr | 5365b116-d225-41c3-86d9-451bcf027886 / 97375a6f-2c45-408e-acab-6f2a1ea6bb01 |
| 政策，2026-11-30，B13-POL-001，V1 | cmx2nn2ms001bnfr5mq9g5m7u | 8006e0ba-9a43-4da4-ab38-b815b908581f / 62caec19-476f-43e1-9198-083111ac41e0 |

## 正式门禁与真实证据

全部适用门禁PASS，无重型构建或重复全套认证/付费套件。模拟故障/端口替身与真实HTTP分开：

| 门禁 | 实际证据 |
| --- | --- |
| IT-008-E M1 | run-1wW5cf；229原owner/runtime/Gate/Admin/锁与拒绝目标、完整API及测试类型、定向lint、真实DB目标和原预算只读plan |
| IT-008-F A | run-lKF6hQ；38目标/定向lint |
| IT-008-G B | run-o4pm0M；24受控组件/身份/CAS/真实分页合同目标/定向lint |
| IT-021-A C | run-UuV124；9 API、11 UI目标/定向lint |
| IT-046-A D | run-K4k6xI；7 API、8 UI目标/定向lint |
| IT-004-M 总控 | run-gGNz9C；完整Web类型、45组合/fence目标、宿主/工具lint、真实证据读取；新增目录DOM证据校验另定向执行 |

四组主拒绝/边界脚本实际161次请求（47+62+37+15），另最终定向26次（含发布目录两页）、原业务回归11次；请求数是检查工作量，不作为产品进度。证据 `.artifacts/itrade-test/B13-{sharing,access,boundaries,source-lifecycle}-http.json`、`B13-final-http.json`、`B13-original-regression.json`。

- 共享：V1准确原文、独立批准尚不可检索、单独发布、query-only成员、私有V2保V1、审计故障503原子回滚、成功切换拒旧指针、撤回、重放/CAS、自审（即使有review权）拒绝、退回与真重登。两真实PG连接证明锁顺序，实际并发apply/decision/publish只生成一条当前发布。来源停用/删除后查询/历史拒绝；精确恢复后旧批准字节不变。原生另走V4申请b9cc2a32-e21b-46b0-81ea-29c9824f7f03→不同成员审核→发布911d1959-fd27-4b70-bc5f-408e47e9779d→普通用户检索准确原文。
- 资讯：三原Run成功、当前原文位置和真实JSON、NFKC幂等不重复收费、缺资料拒答不生成Run；不同作者404、跨企业/伪造403、匿名401、撤权403、失效成员/停用、旧会话401与真重登。原AI execute缺失时不插入意图；拒答来源变更409/停用404及通用旧问答也拒绝。
- Admin：真实SysUser/当前项目36条与SQL复算及第二页一致；ClientToken/匿名401，无权SysUser403；临时最小runtime授权不附赠企业正文/审计，独立export撤权403；账号停用/旧Token拒绝；安全JSON和来源二次grant。原生过滤空态、清除、真实详情/Trace/下载、原用量/Trace/审计三页及窄屏导航Escape焦点返回。
- 原生1440/390：实际查看PNG、长摘要值/ID/来源/表单/弹窗，键盘Enter/Escape与焦点。最终图索引B13-screenshots.json，仅`final=true`且SHA与最终runtime一致的图作为最终交付；早期preview保留`sourceSha=null/uncommitted=true`，不冒充提交产物。
- 截图工具在干净HEAD首轮捕获发现真实CSS视口1440、clientWidth1425而Orca PNG宽1425（省略15px浏览器滚动条）。工具修正为严格核对CSS视口及PNG等于实际viewport或clientWidth，分别记录两者，不缩小CSS视口或修改页面造图；有限CSS动画/字体等待后再捕获，工具改动单独lint并原生重验。
- 原B12定向回归：授权营销导出与普通用户拒绝、六/八指标兼容、贸易/活动/线索/五问/本人文件重读，原临时分派和触发器清理。未变邮箱注册/SMTP/重置/五语付费证据引用B12，没有重复产生费用。

## 未测、限制和下一步

真实供应商超时/限流注入未做，沿原目标测试模拟故障；未做压力、10GB、向量检索、PDF/扫描OCR、专业译文质量、公网部署或正式UAT。资讯全为有日期合成样例，不能作为最新新闻/法规/行情。共享词项来源问答尚未连接模型，旧七天清理规则不变；三行业数据库/向量索引与KB-01完整范围未通过。Admin只查询/脱敏导出，不含密钥、模型切换、计价或RAG/语言配置保存。SMS、三平台账号、旧跨项目消息/历史loader缺口沿用，不创建另一项目库兜底。

独立卡865-228～233仅按各自完整范围验证后Done；140/144/136/135/132等完整卡及父卡原blockedBy/硬前置保持，B12负责人接收保留。下一批应先冻结并实现共享来源的原问答授权合同、原owner真实向量/解析条件或Admin配置保存中的一个完整切片，不自动开始。

产品工程粗估约60%（55–65%），沿冻结19项等权工程估算，不是UAT/政府/合同验收率：B12合计1064，KB01由50→65（增加本企业审核共享），TRD01由10→60（三类有来源合成资讯），AI01由85→88（原运行查询审计），DOC01由65→67（可复核交接），其余保持，共1134/19≈59.7%。按实际parentId去重的叶卡关闭率另算；本批前71/119，只有六卡实际Done回读后才可为77/119≈64.7%。工具/组件叶卡包含在关闭率，不能当产品完成度。

## 本项目复现与停止

在业务仓使用Node24、锁定pnpm10.0.0、Next16.4.5与独立依赖。先 `node scripts/ai-itrade/test-database.mjs check`、`status`核验原隔离库，再 `node scripts/ai-itrade/test-smtp.mjs status`。已存在忽略私有配置，不把凭据写进命令参数、Git、截图或Linear。

Web/API：`node scripts/ai-itrade/test-host.mjs start`；确认 `curl --fail http://127.0.0.1:4776/api/ready`及真实页面，进程/启动源码SHA见忽略runtime.json；启动命令返回不等于ready。停止只用 `node scripts/ai-itrade/test-host.mjs stop`，核对原owner/端口归属，不停止其他项目。SMTP独立 `node scripts/ai-itrade/test-smtp.mjs start|status|stop`，仅loopback本地合成收件；不公网中继。数据库复现 `test-database.mjs up`，必要迁移须写前原目标保护、SQL审查后 `migrate`，禁止reset；停止仅在核验本项目容器/卷后 `docker stop ai-itrade-test-postgres`，不删卷。

重新执行真实矩阵会追加合成版本和原审计，不在运行验收时重复付费：优先正式 `pnpm verify:task -- IT-004-M`读证据；完整API/owner用IT-008-E，独立A/B/C/D用对应门禁。`b13-final-http.mjs --execute`只读回当前模块（原query/read审计仍正常写入），不发模型；`b13-model-configuration.mjs accounting`只读原账本。知识并发工具已改为读取服务器当前revision，早先37请求证明发生在V2，未倒改既有证据。
