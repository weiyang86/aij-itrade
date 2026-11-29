IT-B11-D 企业资料管理与来源问答装配

Linear865-211，唯一Writer D。Run run_ea85fb033593；来源29f5c7576ac38a953eef5c35276038c0809deeac；前置task_448734872ff0。B11开工20:01:26，截止2026-11-30 06:00；本片目标60–90分钟最长2小时。先交可操作资料管理+检索/来源，再接原问答port；超时明确范围交回，不拖大卡。

允许新增 apps/api/src/plugins/ai-itrade/enterprise-knowledge/**、apps/web/app/ai-itrade/_components/enterprise-knowledge/**，以及 docs/ai-itrade/execution/b11/D-candidate.md。禁止修改原aij-ai/AiKnowledgeService/通用knowledge组件、BusinessAccess/SDK、共享路由/host/schema/migration/registry/锁/env/队列。必要原owner变更写本目录OWNER-PATCH.md/SQL建议，root审查实施；不要把无法安全接线写成联调通过。不DB/凭据/真实付费调用，不共享node_modules，Foundation只读。

先完整读取主仓 /Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b11/CONTRACT.md。原知识owner位于apps/api/src/plugins/aij-ai/ai-knowledge.service.ts及controller/dto/ai-knowledge-retrieval.ts、knowledge-citation.ts。原客户端可复用合同位于apps/web/app/components/client-knowledge-{manager,api,questions-page,citation}。不要重建知识正文/文件/Job/Run/成本/审计owner。原检索是词项匹配，不是向量。

企业->Workspace必须可信映射且保留原knowledge.manage/query范围。原owner共享语义先源码核验，缺明确企业共享合同则本人可见；不能挂企业ID扩权。原文版本冲突expectedUpdatedAt，历史缺口提owner最小补丁。三主题合成小CSV/文本，真实引用位置/版本/来源停用删除后拒绝，原问答7天保留期不改。模型走原Job且不在长事务等待，提交前fence要由原owner同事务保证，不以前后HTTP检查冒充原子授权。

独立业务适配/受控UI：授权企业、资料导入/列表/原文/编辑/词项检索/引用/本人问题历史，空加载失败只读/409/身份企业切换清空。API和owner port在独立目录声明，root实现原owner桥接/权限/schema/路由与host。尽早向root交精确结构合同及不可省略的原owner缺口，便于并行补齐。问答按钮待真实门禁后开放，不mock成功。

仅目标检查/局部strict/定向lint，复用已有基础组件，不全量重型构建。正式候选提交标题逐字首行；精确允许差异，交SHA/测试/diff/未测/明确STOP，不自行Done或改父依赖，不push。合同冲突Orca ask；可独立推进时不要等root逐项许可。

Placement: this machine (local), the user named it.
