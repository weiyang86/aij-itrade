# B7 营销文案生成适配

基线 `e019fda911850b493007611dce27e122fbf95e6b`。复用 B6 `marketing-tasks` 的严格 DTO、原任务/版本、`ITRADE_BUSINESS_ACCESS`、原 Guard/Origin/异常过滤器；不修改 B6 draft 和保存流程。此目录没有模型实现、身份/授权实现、AI 用量或成本账本。

总控装配：注册 `MarketingGenerationController`、`MarketingGenerationService`，注入字符串 `ITRADE_MARKETING_MODEL`（结构类型见 `model.port.ts`）及原 `ITRADE_BUSINESS_ACCESS`。新增以下固定事件到原 gate 的 allowlist，均 `kind=marketing-task` 且必须有原 `recordId`，不可标记 create：

| 事件后缀 | action |
| --- | --- |
| generation-request | operate |
| generation-refresh | operate |
| generation-settle | operate |
| generation-list | view |
| generation-read | view |
| result-update | operate |
| result-export | export |

前缀均 `marketing-task.`；沿用原 AuditLog，metadata 只需原固定 scope/correlation，禁止加入输入、生成全文或 provider 错误。原 audit method/path 映射可由总控按 POST/PATCH/GET 扩充，不建立第二审计 owner。

API 根 `/api/client/plugins/ai-itrade/marketing-generation`（SDK 路径不含 `/api`）：

- `GET /:recordId?enterpriseId=&page=&pageSize=` 列表；`POST /:recordId` 提交 `{enterpriseId,expectedSourceRevision,requestKey,language}`。
- `GET /:recordId/requests/:id?enterpriseId=` 恢复详情和全部结果版本；`POST .../:id/refresh` 请求体仅 `{enterpriseId}`，只读取已绑定 run；尚未绑定时重用服务器原幂等键提交。
- `PATCH .../:id/result` `{enterpriseId,expectedResultRevision,text}` 追加审阅版本。
- `GET .../:id/versions/:revision/export?enterpriseId=` 独立 export gate 后返回准确选定版本 JSON；允许导出旧源版本并明确来源。

一次提交分两次短 gate 事务：保存业务请求与审计 → 事务外 model.submit/read → 再次 gate，重验源任务 current revision、workspace/requester、幂等键和 run 一致后保存结果/版本/审计。无锁等待模型；模型调用成功但撤权/源编辑/审计失败时，原 AI owner 保留执行事实，业务结果不返回。传输失败不猜测执行失败，原请求保持可恢复；模型明确失败映射 `MODEL_FAILED`，重新生成使用新 requestKey。重复终态请求只读已持久化结果；并发旧 poll 不回退 running 状态或新增第二个初版。最长 20000 字，最多 1000 结果版本。

Web 总控用现有 `SideEffectFence`：`createMarketingGenerationApi(clientApi,fence,accessDenied)`，第三参复用原宿主 revalidate 回调，`onExport: value => deliverMarketingResultExport(fence,value)`；将 `{api,onExport}` 作为已有 `MarketingTasksPanel` 可选 `generation` prop。原 sessionKey、enterprise、当前已保存 task 和未保存标记直接传给受控子组件。身份/企业/源 revision/权限改变会卸载旧异步 controller，所有响应先经原 fence，下载再次消费一次性 receipt；内部失效是 `UI_RESPONSE_STALE`/AbortError，无伪造 401。真实 401/403 清除本模块结果并失效 fence、触发原宿主重验；迟到旧请求的 401/403 只算内部取消，不触发新会话重验。新生成结果状态不使用 localStorage，也不修改 B6 草稿。

数据库建议和待总控真实验证项见 `docs/ai-itrade/execution/b7/B-candidate.md`。本候选不执行 SQL、不装配公共 module/route、不使用凭据或付费模型，不声称 fake-port 目标测试属于真实联调。
