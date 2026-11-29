# IT-B10-E 五问真实验收工具与拒绝矩阵

本目录是候选验收工具，不代表 B10 产品已经通过真实验收。Worker 未读取 `.env`、私有引用或凭据，未连接数据库、服务、模型，真实 SQL / HTTP / 模型验收均为 **NOT_RUN**；总控集成后执行正式 `verify:task` 和本工具。

## 执行

在已集成 A/root 运行适配的业务 root 执行。无参数只输出 NOT_RUN 与矩阵；模块导入完全不加载原配置、凭据、PG 或业务源码。

```sh
node scripts/ai-itrade/b10-questions-acceptance/main.mjs
node --test scripts/ai-itrade/b10-questions-acceptance/acceptance.test.mjs
# 下面这条仅由总控在确认私有引用及独占数据库验收时执行：
node scripts/ai-itrade/b10-questions-acceptance/main.mjs --execute
```

仅接受精确的 `--execute`；不存在 live-models 模式、refresh、自动新键或新的付费准入。原 `createB9TestHttp` 负责原会话缓存、有限登录、CID、响应封装及下载拒绝检查；遇 429 或任何失败即停止后续请求，不重试登录/模型。原 `withTestDatabase` 负责 Docker 所有权与数据库身份；本工具逐次调用它，并在每条 UPDATE / DELETE / INSERT（含恢复）前再次检查当前连接身份和固定目标。

固定目标为 `127.0.0.1:55440/ai_itrade_test`，数据库用户 `ai_itrade_test`，Web `http://127.0.0.1:4775`，API `http://127.0.0.1:4776/api`。不会启动服务、迁移、seed、reset 或设置权限。

## 总控私有引用

只从 root 的 `.local-data/ai-itrade/test/B10-questions-reference.json` 读取，须为非 symlink 的 0600 文件。保留已有 instanceId/projectId，slots 必须恰好覆盖 q1..q5，每项：

```text
{questionId, id, enterpriseId, member, runId, requestKey}
```

`member` 是原 `h.actor(index)` 的合成账号索引；requestKey 必须是这个已成功问题的原私有 Key，不生成或猜测。只使用 slots；`priorInvalidAttempts` 等旧失败记录不作为成功样本。工具在任何登录、POST 或临时写入前检查全部问题的 succeeded、原 Run/Trace、项目/企业/本人/self-owned 父记录、固定 promptVersion 和原 SHA256 Key 绑定，且在每次 replay/conflict POST 前再次检查。

另由总控填入：

```text
acceptance: {
  ownerPeerMember, crossEnterpriseMember, crossEnterpriseId, forgedEnterpriseId,
  membership: {slotId, memberId},
  assignment: {slotId, sourceRecordId, memberId}
}
```

- `slotId` 必须引用 slots 中已有成功问题；memberId 必须等于该问题 owner 的原 h.actor ID。
- `assignment` 必须选择 **普通 user 拥有的成功问题**，sourceRecordId 必须已经包含在该问题保存的 sourceRecordIds 中，且是原来已分派给该 user、由其他人拥有的 active synthetic 营销/贸易父记录。工具不会给管理员临时造一个分派来替代普通用户路径。
- `ownerPeerMember` 为同企业原 Gate 已授权的另一名 admin/operator，不能是 assignment 问题本人；其 list 必须只有自己的历史，读/导出该问题预期 owner-filter **404**。若实际原 Gate 因权限缺口返回 403，工具报失败，不将其改写成 404 或给账号增权。
- `crossEnterpriseMember` 的 home 必须是 crossEnterpriseId；其对第一个 slot 所属企业不存在 active workspace membership，列表/详情/导出必须由原 Gate 返回 **403**。forgedEnterpriseId 必须在原企业表中不存在。
- membership 指向当前 active、disabled_at/removed_at/deleted_at 均为空的原 client_workspace_membership。不会恢复原来已停用/删除的记录。
- 全部涉及账号去重后最多六个，符合原 helper 登录上限。缺引用或当前前置不成立直接失败，不能临时扩大原授权。

## 验收矩阵与原口径

| 路径 | 预期 | 证据 |
| --- | --- | --- |
| 匿名 list/detail/export | 401 | 真实无会话请求 |
| 跨企业、伪造企业 list/detail/export | 403 | 原 Gate 拒绝，拒绝响应无 attachment |
| 同企业另一个 admin/operator 的历史 | 200，仅本人 | 原 SQL 总数、第一页 ID；他人问题 detail/export 为 owner 404 |
| 本人五问 list/detail | 200 | 所有历史页与原 SQL ID/总数一致；原保存 snapshot/answer/Run/Trace |
| 本人导出，原 context rights.export=true | 200、attachment | 每 slot 先真实读取原企业 context；下载内容严格匹配保存问题，至少一条 admin 成功证据 |
| 本人导出，原 context rights.export=false | 403、无 attachment | 每 slot 按当前真实权限拒绝，至少一条普通 user 拒绝证据，不给账号增权 |
| 原 overview 六指标与五问所选指标 | 200、数值一致 | 直接加载原 cohort/metricRows/recognitionRows/validRecognitions，真实 PG 复算 |
| 同 Key 同题 | 201 | 原问题、snapshot、answer、Run、Trace 全部保持 |
| 同 Key 不同题 | 409 | 不自动换 Key，不重新调用模型 |
| 撤 workspace membership 后 list/detail/export | 403 | 当前身份/成员 Gate；finally 原 marker CAS 恢复 |
| 撤原来源 Assignment 后 list/detail/export | 403 | 仍有效本人问题的保存来源授权；finally 精确原行补偿 |

复算使用保存的 UTC [from,to)、原当前可见 cohort、原识别严格校验及每文档去重，并校验所有 sourceRecordIds 的完整并集；不只统计最多十项的 sources 摘录。对原 overview API 显式传相同 days/asOf，验证全部六指标，对五问再比较所选指标。PG 参数中的 Date 先转 UTC timestamp 文本，原值与 CAS 时间戳一律 `::text` 读取、`::timestamp` 写回，避免本机时区及毫秒精度偏移。

每个 slot 的导出前通过原 `GET /client/plugins/ai-itrade/enterprise-context?enterpriseId=...` 获取当前 enterprise.id/role/rights.export，检查权限为 boolean，再分别断言 200 下载或 403 且 data=null、无 Content-Disposition。公开证据分别使用 `q*_export_allowed` / `q*_export_denied`，保存角色、权限 boolean、预期码与 attachment boolean；`export-permission-coverage` 必须同时包含 admin 下载与普通 user 拒绝。不会根据问题本人身份推定导出权限，也不会换用管理员导出普通用户答案；owner404、撤成员/Assignment 的原拒绝路径保持独立。

原 overview 的 asOf 最多回看 24 小时；若保存引用已经更旧，或验收期间来源值发生变化导致复算与历史快照不同，本工具会失败并标 stage，由总控查明前置，不改变原历史、时间口径或另发付费请求。

执行前后及每个 replay/conflict 对后检查原项目的 Run/Trace/问题/预算 reservation 数和 charged_nanos 总和，任一变化即失败。现有真实模型成本仍归原 AI owner，不报告为零成本。

## 临时写入与恢复

私有 `.local-data/ai-itrade/test/B10-questions-acceptance-journal.json` 在每次临时写入前持久化 invocation、原行、原文本时间和 marker，完成恢复后才记 RESTORED。旧 journal 不是 RESTORED 时禁止启动下一轮。该 journal 不保存 requestKey、cookie、token 或答案正文。

成员撤权只对原 active 行，以原 id/workspace/member/role/session_version/updated_at 文本及空停用字段 CAS 设置 suspended 与本次时间 marker。finally 仅对相同 marker 和相同原字段恢复 active 和原 updated_at；不重置 session、role 或其他字段。

Assignment 无 status/软删除字段。按总控明确批准的方案（Orca `msg_92803a216f92`），先记录原复合键与 created_at 文本，精确 CAS DELETE RETURNING 一行；finally 事务中检查无冲突行、原父/企业/用户/workspace 仍 active，原 membership 未变，再 INSERT 同一原行并精确检查原 created_at。使用 ON CONFLICT DO NOTHING，不能覆盖并发新增；失败保留 journal 并停止。恢复不创建额外 grant，不能将此路径称为父记录停用。prepared 阶段若 CAS 未删除且原行完整保留，仅确认未改动。

公开证据仅写 ignored `.artifacts/itrade-test/B10-questions-acceptance.json`（0600），包含 stage、最后请求状态、CID、ID、指标数值与检查结果，不含 Key、会话、凭据或完整请求/答案正文。任何失败停止其余请求，仍尝试必要的精确补偿和只读原计费复核；补偿失败保留 journal，不自动循环恢复。

## 本地验证和交接

基线 `dc3fd46cdc9fdb65a4cb7aba379d15a612a449b1`；Task `task_1ac7bc516d65` / Dispatch `ctx_e4dbda006ffc`；Linear865-209。A 候选 `219ed8c`、B 候选 `50bb8c8` 已 STOP；本目录只新增工具，没有复制产品实现。

原候选本地目标测试 12/12 PASS；本次按实际导出权限补正后 14/14 PASS：含 Node permission 限制到本目录的导入/无 execute CLI、矩阵状态分层、缺引用拒绝、原绑定/新键拒绝、固定目标保护、UTC 参数、失败停止、计费变化停止、补偿顺序及公开字段白名单，另验证每 slot 真实 context 权限分支、允许者意外403/拒绝者意外200/拒绝泄漏 attachment 均失败、缺 boolean 或缺任一所需角色证据均失败。单元测试注入的内存结果仅验证工具控制流，绝不是实际数据库/API/产品验收。

本次 followup Task `task_3133a5e72bcd` / Dispatch `ctx_d2419d40e1b3`，以原候选 `468a128941724fffebbc5f8f756d06c9ad53a28a` 为起点，只修正本目录验收预期、测试及说明。root 报告 q1..q4 的 member0 有 export、q5 的 member2 无 export；该报告用于定位旧工具错误，实际执行仍从原 context 逐 slot 读取，不硬编码这些索引，不读取私有引用。Worker 本轮真实 SQL / HTTP / 模型仍为 NOT_RUN。

局部 ESLint PASS；本工作树没有 node_modules，使用 root 已安装 ESLint 与原配置作只读局部检查，没有复制/链接依赖。原 TS 查询模块经 root 的既有 ts-node 只读加载烟测 PASS，未调用 SQL/HTTP。无重型构建，无真实验收，无 registry/公共文件/正式队列修改，无 push。

总控接收后：核对本目录候选 diff → 正式 verify:task → 确认原环境和私有五问/acceptance 引用 → 独占真实执行 → 查看各 stage、拒绝码、计费不增与 journal RESTORED → 人工检查问题来源/原 Run/Trace/下载。未完成这些步骤时不能把本卡记为真实验收通过。Worker 本地提交后 STOP，后续修正由总控明确退回本 Writer。
