IT-B10-E 五问真实验收工具与拒绝矩阵

Linear865-209，B10第六/最后一片，只交验收工具，目标45分钟/最长60分钟。业务仓root唯一总控，基线dc3fd46；A候选219ed8c已STOP、B候选50bb8c8已STOP，root尚在集成。只允许新增 scripts/ai-itrade/b10-questions-acceptance/，禁止修改其他文件、registry、公共代码、配置、数据库。不要读.env/私有产物/真实凭据，不连接运行库/服务/模型，不运行真实HTTP。可只读业务root的A/B已停止目录、docs/ai-itrade/execution/b10/QUESTIONS-C1.md、question-runtime、b9-test-http.mjs/test-database.mjs，以及原B9验收工具。你的worktree没有A/B，请只读root绝对路径，不复制产品代码或凭据。

交付总控可执行、导入纯净且必须显式--execute的验收脚本。复用原createB9TestHttp/withTestDatabase，每次SQL写先保护目标。实际目标127.0.0.1:55440/ai_itrade_test，由总控执行；不能reset/增权/恢复原已停用记录。默认禁止新模型调用，仅读取root私有B10-questions-reference.json中{instanceId,projectId,slots:[{questionId,id,enterpriseId,member,runId}]}已验收五问并覆盖列表/详情/导出/同键重放（requestKey仅private时可读、不得输出）。如需要root数据约定，用Orca ask不要猜。

准备真实匿名401、跨企业/用户拒绝、伪造企业、同键不同题409、同键原Run重用、本人历史、五问metric与原overview数量复算、原Run/Trace/来源、导出attachment，以及撤成员/源Assignment后历史list/detail/export拒绝的矩阵。不要把另一个admin读不到本人问数的404随便改成403；原gate403与owner404按实际合同分开。可用root传入private引用选择已有普通用户的assigned源记录，不新建第二套真值。临时写操作记录原值、精确CAS/try-finally只恢复本脚本临时marker，SQL时间戳用文本避免timestamp/timestamptz时区误差。失败标stage/最后请求状态并停，不刷登录限流或自动换键调用模型。public evidence不包含cookie/token/requestKey/完整正文/凭据，CID/ID/白名单safe元数据可保存忽略artifacts。

另交目标测试验证拒绝矩阵计划、无execute导入不读私有资源/执行、无重复付费路径。实际SQL/HTTP未执行明确NOT_RUN，root实际执行后才验收，不虚报。精确diff、目标/局部检查、正式标题本地提交、SHA、未测和STOP。不要重型构建、push、改正式队列。总控接收后正式verify:task。

Placement: this machine (local), the user named it.
