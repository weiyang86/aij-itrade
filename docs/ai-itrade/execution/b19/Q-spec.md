# IT-B19-Q 导入修正契约与拒绝路径验收工具

Issue865-269；基线a05226ec61df6af56022a08a4881e4d2081acd2a；B18前置task_5db5fbbec3be。硬截止21:46:07 CST，本任务20分钟交STOP、约20:25。仅写`scripts/ai-itrade/b19-correction-*`，不改实现/共享文件/注册表/依赖/环境/DB。不读凭据，不真实请求模型，不执行DB或HTTP状态修改；真实执行root独占。

只定向读industry-catalog原service/repo/DTO、原knowledge owner、B15原导入HTTP脚本和根仓新`docs/ai-itrade/execution/b19/CONTRACT.md`（未提交可主仓绝对路径只读）。D正在新catalog-corrections独立目录实现；请尽快提供原owner安全/并发/事务合同缺口给root，不等待D完成。准备消费真实服务DTO/生产serializer样本到客户端decoder的契约工具和定向真实HTTP验收工具（无配置值输出）。不要自己编造envelope代替真实类型。

验收：导入含invalid/success batch→原row保持→修正失败/正确/同key replay/不同输入409/成功后409/max3/并发expectedAttempt→原knowledge文档与准确版本/重读→匿名/跨企业/跨用户/无manage/无operate/撤权/来源停用拒绝→原审计同tx失败回滚。原失败row没有原正文，不得断言存在。原batch统计与原row字节保持；后续修复计数独立。参考既有root工具只读接口，凭据由root既有test-config/private fixture runner定向注入，不能copy或打印。无需模型。

按能运行的最小工具交付，无真实运行条件准确NOT_RUN。不得降低断言/增权制造通过。可交精确patch；正式verify registry总控处理。交diff、检查及明确STOP；测试工具不算业务模块。结束用Orca worker_done并明确STOP。
Placement: this machine (local), the user named it.
