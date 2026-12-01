# IT-B19-Q 导入修正契约与拒绝路径验收工具

865-269 / `task_d3a0305443ee` / `ctx_ace38a7ce3f3`，a05226e独立注册worktree。Worker只新增四个b19-correction工具/说明，20:24左右明确STOP，root按四文件hash精确接收；Orca最终succeeded/exited/released。该卡是验收工具，不算新增业务模块。

Worker以D实际生产serializer/DTO/source/decoder/原SDK和envelope完成五组进程内合同检查；HTTP默认准确NOT_RUN。root执行时Node24与ts-node的全局experimentalResolver在加载后续原runner时产生ERR_INVALID_ARG_TYPE，未到业务断言。root先初始化原guarded runner，再使用仅在本源码树内处理SDK相对.js→.ts的定向fallback，移除全局实验resolver；没改依赖、TS/Node版本或底座运行。正式`IT-004-U/run-HHUwaH` PASS，实际五组合同比对和三个工具语法均通过。

root独占实际执行`node scripts/ai-itrade/b19-correction-http.mjs --execute`，输出B19-corrections-http.json PASS，60请求/7组。逐请求经原withTestDatabase核验容器、卷、DB/身份，原cookie与临时状态/审计故障遵循原owner和精确清理；没有新增权限制造通过，没有模型调用。详细覆盖及真实/目标测试边界见D-integration及工具README。生产源码合同与HTTP证明分别记录，不将进程内替身冒充真实授权/事务。

引用fixture仅含合成ID/输入，通过原privateJson保存在忽略私有目录，未提交凭据。原申请/父卡范围和负责人验收保留。后续代码依赖使用root实际集成Task，不能将本工具Task冒充产品代码集成。
