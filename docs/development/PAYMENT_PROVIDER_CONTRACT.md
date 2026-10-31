# Payment Provider 与状态所有权（G18-01）

## 单一 owner

| 数据/行为 | 唯一 owner | 边界 |
| --- | --- | --- |
| 业务订单、应付对象、价格、币种及付款资格 | 创建该 payable 的业务插件 | 支付端不得接受客户端传入的金额、币种或业务身份作为真值；支付只接收业务授权后的快照与不透明引用。 |
| 支付订单与支付尝试状态 | `apps/api/src/plugins/aij-payment` 的 PaymentLedgerService（G18-02 接入持久化） | Provider 仅返回规范化观察结果，不写数据库、不直接推进状态。创建/查询请求从服务端上下文构造。 |
| Provider 交易事实 | 同一 aij-payment ledger owner | 每条交易是追加事实；冲正/退款写成新事实，不回写或删除既有交易。Provider reference 在 ledger 中受唯一约束（由后续 Schema 卡落实）。 |
| 密钥解析 | 现有 SecretCenter | 只传入服务端解析出的运行凭据；请求/响应类型、审计、错误和持久化均不得包含密钥值。Provider registry 只接受编译期宿主实例，不接受动态路径。 |

## 合同

`payment-provider.ts` 定义 create/query Provider port、静态 `PaymentProviderRegistry`、服务端订单快照的结构校验和规范化结果校验。请求使用整数最小货币单位的十进制字符串、ISO 4217 大写三字母币种代码及 exponent；拒绝非正数、越界、额外凭据/原始 payload 字段及畸形身份。响应只允许 provider reference、pending/succeeded/failed 规范状态和观察时间，不接受 Provider 重写金额/币种或把原始响应带入内部域。

默认 registry 为空；没有显式静态适配器时查询失败闭合。Provider adapter 是可信宿主代码，不能由 API 参数、数据库内容或环境脚本选择。Provider 错误的去敏映射由后续 PaymentLedgerService 负责，不能透传上游异常。

## 状态真值

`payment-state.ts` 是状态跃迁策略 owner：

- PaymentOrder：`created -> pending|closed`；`pending -> succeeded|failed|closed`；终态不可重开。重试由独立 Attempt 表达，不能把终态订单重新置为 pending。
- PaymentAttempt：`created -> submitting|cancelled`；`submitting -> pending|succeeded|failed|unknown|cancelled`；`pending -> succeeded|failed|unknown|cancelled`；`unknown` 只能由服务端查询/对账结果恢复为已知状态或取消。Provider 超时不等于失败，避免自动重试造成重复扣款。
- PaymentTransaction：不可变追加事实，类型为 charge/refund/reversal；退款或冲正新增事实，不编辑先前金额或状态。唯一 writer 在 aij-payment ledger service，后续 DB schema/唯一约束随 G18-02/18-03 落地。

Provider `succeeded` 不能单独成为业务订单的付款凭据。PaymentLedgerService 必须校验当前 Project、业务插件授权、服务端金额/币种快照、Attempt 版本及 transaction 幂等约束，再在事务中持久化状态。客户端提供的 `projectId`、business ID、价格或 provider code 不具备授权效力。

## 本卡未实现

G18-01 仅建立可编译并经离线测试的 Provider/state contract。它没有 Payment API、PaymentOrder/Attempt/Transaction Prisma 模型、迁移、商户/渠道配置、SecretRef 管理或 Provider adapter；这些必须在各自后续卡实现并真实验证。未调用任何 live Provider，没有付款、退款或外部网络请求。支付源文件仅作为只读参考，没有复制源商户配置、交易或环境。

许可证、发布渠道和支持平台仍以负责人决定为准；本地代码验证不等于 Provider 生产接入或发行授权。
