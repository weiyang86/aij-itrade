# IT-B32-C 营销方案运行恢复

Task task_67dfdfe85c51，root唯一Writer，dev基线80193899a39d78fa80feff9cd85a61ec4ec7b9c5；无新Dispatch/worktree。客户棉麻任务的原Run已succeeded、预算settled、Job完成，但业务投影仍queued。通过原同Run refresh owner恢复，原方案a3a43936-3b84-4e9e-8d49-d1b61d486617已生成版本1，无新费用。

页面对已绑定不可变Run的当前可操作请求最多12次有界状态核对，3～10秒退避。只调用原refresh/read，不自动submit；unknown、未绑定、脏输入、409、来源变化、失权和取消等待均不自动执行。可见“查看本次生成结果”，超时暂停保留输入；取消等待不会伪造401或释放原预算。

正式IT-054-C/run-qoMI02 PASS：同Run恢复和阻断谓词，原owner/幂等/来源/版本合同保持。原生仅新增一条中文合成资料请求670b94a7-0be6-4757-a8f4-0fba1a198c2f，Run8b44bcde-645c-44c0-90b6-498a8cdec6cd/Trace37d352b4-9f3f-42f5-918e-d08614bd7560，模型完成后页面自动收敛，没有手动刷新或重复submit，可进入内容预览。浏览器工具40秒等待先超时，随后只读取得同一请求，未再次生成；真实供应商耗时与测试工具超时不冒充业务失败。

新增请求1，620输入/471输出tokens，内部计提0.005008元；累计58/68、含原预留0.164020元，预留0.028384元和原unknown保留，供应商账单未报告。见忽略B32-existing-plan-recovery.json、B32-native-plan.json、B32-accounting.json。无API/schema/预算上限修改。最终cleanHEAD/READY/同SHA图仅以B32-final.json PASS为准。STOP，OWNER_CHECK_PENDING。
