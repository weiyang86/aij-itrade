# Payment Provider、请求 API 与状态所有权（G18-01/G18-02）

## 单一 owner

| 数据/行为 | 唯一 owner | 边界 |
| --- | --- | --- |
| 业务订单、应付对象、价格、币种及付款资格 | 创建该 payable 的业务插件 | 支付端不得接受客户端传入的金额、币种或业务身份作为真值；支付只接收业务授权后的快照与不透明引用。 |
| 支付订单与支付尝试状态 | `apps/api/src/plugins/aij-payment` 的 `PaymentService` | Provider 仅返回规范化观察结果，不写数据库、不直接推进状态。创建/查询请求从服务端会话、workspace 和当前项目构造。 |
| Provider 交易事实 | 同一 aij-payment ledger owner（G18-03 后续实现） | 每条交易是追加事实；冲正/退款写成新事实，不回写或删除既有交易。交易记录本卡尚未创建。 |
| 密钥解析 | 现有 SecretCenter | 只传入服务端解析出的运行凭据；请求/响应类型、审计、错误和持久化均不得包含密钥值。Provider registry 只接受编译期宿主实例，不接受动态路径。 |

## 合同

`payment-provider.ts` 定义 create/query Provider port、静态 `PaymentProviderRegistry`、服务端订单快照的结构校验和规范化结果校验。请求使用整数最小货币单位的十进制字符串、ISO 4217 大写三字母币种代码及 exponent；拒绝非正数、越界、额外凭据/原始 payload 字段及畸形身份。响应只允许 provider reference、pending/succeeded/failed 规范状态和观察时间，不接受 Provider 重写金额/币种或把原始响应带入内部域。

默认 registry 为空；没有显式静态适配器时查询失败闭合。Provider adapter 是可信宿主代码，不能由 API 参数、数据库内容或环境脚本选择。Provider 错误的去敏映射由后续 PaymentLedgerService 负责，不能透传上游异常。

G18-02 暴露客户 workspace 下单 `POST /api/client/payments/orders` 和本人订单查询 `GET /api/client/payments/orders/:orderId`。创建 DTO 仅含 `payableReference` 与 `idempotencyKey`。服务端从 `PaymentPayableSource` 解析可信快照，再由 PaymentService 生成 project/workspace/member 身份、金额/币种、订单号和 Provider 稳定幂等值。客户端附加金额、币种、Provider、workspace、member 或 project 字段会被 DTO 严格拒绝。读路径同时限定当前 project、workspace 和 member，写路径要求同源且插件真实启用。

请求幂等键仅以 SHA-256 摘要持久化，并按 project/workspace/member 作用域建立唯一索引；相同 key 重放相同 payable 返回原订单且不重复调用 Provider，改变 payable 快照则返回冲突。Provider timeout/无效响应保存为 unknown attempt 和 pending order，不推定扣款失败、不自动再次扣款；回调、状态查询/对账及交易事实留给 G18-03。审计只写资源 ID、服务器订单号和金额快照，不记录原始幂等键、credential 或 Provider 错误细节。

## 状态真值

`payment-state.ts` 是状态跃迁策略 owner：

- PaymentOrder：`created -> pending|closed`；`pending -> succeeded|failed|closed`；终态不可重开。重试由独立 Attempt 表达，不能把终态订单重新置为 pending。
- PaymentAttempt：`created -> submitting|cancelled`；`submitting -> pending|succeeded|failed|unknown|cancelled`；`pending -> succeeded|failed|unknown|cancelled`；`unknown` 只能由服务端查询/对账结果恢复为已知状态或取消。Provider 超时不等于失败，避免自动重试造成重复扣款。
- PaymentTransaction：不可变追加事实，类型为 charge/refund/reversal；退款或冲正新增事实，不编辑先前金额或状态。唯一 writer 在 aij-payment ledger service，后续 DB schema/唯一约束随 G18-02/18-03 落地。

Provider `succeeded` 不能单独成为业务订单的付款凭据。G18-02 即使收到此观察也将 attempt 保留为 `unknown`、订单保留为 `pending`，等待后续服务端核验。客户端提供的 `projectId`、business ID、价格或 provider code 不具备授权效力。

## G18-01 / G18-02 范围界限

G18-01 建立 Provider/state contract；G18-02 新增 PaymentOrder/PaymentAttempt Schema 与迁移、workspace API、幂等和服务器价格边界。G18-02 不新增 PaymentTransaction、回调/对账、退款、商户或渠道管理 UI；G18-03/后续卡再明确这些 owner。生产 payable source、SecretRef credential resolver 与 Provider registry 仍未接线并失败闭合。没有 live Provider、付款、退款、商户凭据或外部网络调用；测试只使用本库固定合成 payable 和离线 Provider。

许可证、发布渠道和支持平台仍以负责人决定为准；本地代码验证不等于 Provider 生产接入或发行授权。
