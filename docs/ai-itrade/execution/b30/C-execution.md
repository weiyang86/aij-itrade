# IT-B30-C 市场演示案例与真实数据接线

Task `task_be74acbd2a37`；root 唯一 Writer。原 TEST_DATABASE_URL / 127.0.0.1:55440 / ai_itrade_test 每次由原目标保护入口验证，所有资料、共享、任务、活动、审核、发布、线索与分派经原 HTTP owner 写入。无新表/迁移，无额外角色或权限授权，旧测试记录未改动。

两组自然商业命名的虚构演示案例：

1. 可重复使用餐盒｜越南餐饮渠道拓展（演示）。任务 `28d454e9-1045-468f-9231-dc0f6833bf5b`。资料经原独立 ClientMember 共享审核/发布；原生页面选择共享资料后真实生成方案 `dadec9b8-f99d-4c55-8949-5d40bec576d3`，再由保存方案生成文案 `2dfec349-2a22-44ac-81f0-447fcfa6b20a`。活动 `78248e22-2cd4-40a8-b949-9a64e57d4cf6` 由另一有效操作账号创建和提交，原有权审核账号批准，原发布 owner 完成本地发布，匿名表单保存一条明确虚构的餐饮采购线索，原分派 owner 保存普通成员任务协作。自审实际 HTTP403。合成账号决策不代表真实人员审批。
2. 棉麻家居纺织品｜德国家居采购（演示）。任务 `516db87f-ea7f-489a-9073-0ef86cb49e92`，保存本人产品与采购资料，作为尚未生成的可操作任务。未冒称该第二组已完成活动发布。

资料候选在原授权集合内按 savedAt 倒序、稳定 ID/版本排序后分页；保留原投影、来源读取、共享状态与身份。不把前端过滤当全量范围。

实际模型新增两次，Run `7e8b70be-a00e-456c-8adc-da282b5a7161` / `827fa1e2-c23e-475c-b24c-374216ba4a88`，均原 Provider 成功。提交先返回 queued，原生“刷新原请求状态/刷新生成状态”取回同一 Run，没有重复提交。内部计提新增 0.007802 元，累计含预留 0.148514 元，53/68；历史预留 0.028384 元未清理，供应商账单未报告。最终数值以忽略 B30-accounting.json 为准。

正式 `pnpm verify:task IT-052-C` PASS，`.artifacts/verification/IT-052-C/run-PyPDTf`；真实 DB/HTTP 案例回链、源候选排序/分页投影检查、完整 API 类型、定向 lint 通过。忽略 `B30-market-cases.json`、`B30-native-plan.json`、`B30-native-copy.json`、`B30-demo-flow.json` 保存精确原数据及 CID。

工具早期定位失败发生在已观察按钮文案或已关闭 QA 页；一次性 intent 防止重复生成。等待初始 queued 超时后只刷新原请求，并未删除 intent 或新建请求重试。无付费探针、模型 Mock、外发或公网发布。

root 本卡 STOP，交总控 M；OWNER_CHECK_PENDING。
