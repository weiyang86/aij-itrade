# 下一阶段任务拆分

日期：2026-10-12。以下是候选本地 Issue，不是已创建的远端 Issue，也不代表负责人已授权开始。每项半天（约 4 小时）至一天（约 8 小时），包括目标测试、人工步骤、文档和停止写入交接；若超过一天，缩小闭环另拆任务。

F00 阶段要求先由 Trea 和负责人检查，再准备 `dev` 与下一 Writer；本轮实际已经在 dev，但 Git 与验收状态分别记录在 CURRENT_STATE。source HEAD/hash、许可证核定、独立数据库连接、One Issue / One Writer 是后续迁入的共同前置条件。

执行状态（2026-10-12）：本轮只做 **F01 验收与开发环境收尾**，Writer 为 Codex。开始时 dev@8476541、工作区干净；Trea 可见报告与本地 Git 表明该提交包含 F00 文档和 F01 工程，不预填独立的 F00 提交或 F01 人工验收通过。lint/typecheck、11 tests、API/Web build 与普通/原子保存自动重载已实测；历史访问错误未复现、根因未确认，浏览器人工检查与负责人接收仍待完成。下一候选仍是 F02 核心数据库基线；负责人明确指派、F01 接收和新库凭据准备完成后才安排，本轮不开始。下表任务编号、标题、顺序与范围保持不变。

## 1. M1：核心后台真实独立启动

| ID | 时长 | 单任务闭环与迁出清单 | 依赖 | 可检查验收 |
| --- | --- | --- | --- | --- |
| F01 后端装配与工程骨架 | 半天 | 新 pnpm workspace、private API/Web manifest、必要 TS/Nest/Next/lint 配置；只装配核心骨架、空插件白名单与 process health；统一环境加载与端口（M01/M04/M11） | F00 检查完成；负责人准备 dev | 本轮 lint/typecheck、11 tests、API/Web build、3655/3656 HTTP 与保存重载通过；停止自身进程组无残留；health 仍为 process/DB not-configured；历史访问错误根因未确认，人工浏览器检查与负责人接收待完成，未标验收通过 |
| F02 核心数据库基线 | 一天 | 新独立开发/测试 Compose、Schema 核心 Sys/Auth/Member/Config/File/Plugin 定义与必需 enum/关系，initial migration、Prisma adapter/连接保护（M04/M18/M20） | F01；新本地凭据 | 55432/55433 新实例/库/账户/卷；validate/generate；空库 migrate deploy/status；拒绝原库/开发库作为测试目标；真实 DB readiness；无业务表 |
| F03 最小 Seed 与管理员认证 | 半天 | 分层幂等 seed、合成项目组织、最小角色权限菜单、环境初始密码；Auth/JWT 与核心 Guard（M03/M19） | F02 | Seed 两次无重复；登录/me；坏密码/Token/错误 issuer 拒绝；密码/hash 不出响应与日志；新库不带业务菜单/默认资产 |
| F04 通用管理服务拆分 | 一天 | 从 Admin 混合文件抽取用户/角色/菜单/权限/字典/会员基础管理与审计；AI/CompanyOps 方法不装配（M02/M03） | F03 | 真实 CRUD、普通角色拒绝路径、菜单过滤、写入审计通过；不要求 AI 插件；无 CompanyOps Prisma 调用 |
| F05 通用配置 | 半天 | Project/Organization/ScopedConfig/ConfigurationChange 与后台 API；最小公开项目上下文（M05） | F04 | scope 优先级、项目状态、权限、敏感过滤与审计目标测试；只有 AIJ 合成项目 |
| F06 密钥引用服务 | 半天 | SecretRef/env adapter/redaction 与权限 API（M06） | F05 | 只存引用、未配置失败闭合、错误/日志脱敏；不复制旧 key；不连真实 Provider |
| F07 通用客户身份 | 一天 | ClientAuth 注册/登录/会话/换密、单次找回/验证 token、同意与限流；独立 cookie/issuer/key/link（M09） | F03/F06 | 合成用户生命周期目标测试、跨身份/跨产品拒绝；disabled/test 通知状态真实；不宣称正式邮件已接通；不含账号导出/注销功能 |
| F08 后台壳与前端装配 | 半天 | 新 root/login/provider/AppShell/API 配置、动态权限菜单、新 Token key，去 Company Ops rewrite/sidecar 业务事件（M15） | F04/F05；可消费 F07 认证契约 | Web 3655；所有请求 3656；登录退出与受限菜单可用；没有产品壳/业务导航或硬编码旧 API fallback |
| F09 核心系统页面 | 一天 | 管理员/角色/菜单/字典/配置/会员/日志现有页面定向适配；当前只挂已完成 API 的菜单（M16） | F04/F05/F08 | 分页/筛选/编辑/停用与错误态；角色按钮/API 一致；关键写操作审计；未迁文件/运行时/集成/通知页不提前挂载 |
| F10 M1 独立启动验收 | 半天 | 从新环境安装→空库迁移→两次 seed→API/Web 启动→后台权限操作→审计，写真实运行记录（M01–M06/M09/M15/M16/M18–M20/M24） | F02–F09 | build/lint/typecheck 与目标 tests 通过；health + DB readiness + 浏览器操作；新端口/PID/CWD/网络请求证据；新库不依赖原目录/库/包产物；原库 hash/status 保留 |

M1 不包含完整系统插件、租户组织后台、异步/集成或实包发布。首个独立启动通过后再扩展，不能把全量迁出塞进 F10。

## 2. M2：通用运行时、集成与组织

| ID | 时长 | 单任务闭环 | 依赖 | 可检查验收 |
| --- | --- | --- | --- | --- |
| F11 异步运行时 | 一天 | Outbox/Job/Registry/worker/scheduler/idempotency、对应新增 migration、合成 handler 与运行状态 API（M07） | F10 | 事务→真实 handler、retry/锁/去重/未知 handler 拒绝；测试只用新测试库；无轻企 handler；运行状态页最小读取 |
| F12A 附件与独立存储 | 半天 | StorageAdapter/FileAsset、管理上传/下载/删除、最小附件页（M08/M02/M16） | F10 | 存储根在新库；合成文件字节校验、越权/路径穿越拒绝、软删与审计；旧 uploads 不读不写 |
| F12B API Key 与 Webhook | 一天 | Key/RateBucket、Webhook subscription/delivery/安全校验，最小管理页与新增 migration（M08） | F06/F11/F12A | 合成 Key scope/限流、验签、重试/SSRF 拒绝；不向真实外部地址投递；无原绑定或凭据 |
| F12C 通用 Transfer | 半天 | import/export 模板与任务/错误机制、最小状态页（M08） | F11/F12A | 合成数据可导入/导出、错误定位和权限校验；业务模板由业务注册，不拷客户数据 |
| F13 通用组织 Schema/契约 | 半天 | 7 个 Workspace 通用模型抽取/重命名，组织契约与最小 seed；移除 CompanyProfile/IP/业务关系（M10/M18/M19） | F07/F10 | enum/关系/复合约束 validate/generate/migrate；项目组织与客户组织分开；空库无 qingqi_company_profile 也成立 |
| F14 通用组织服务 | 一天 | Workspace 创建/选择、membership/role/invitation、可信上下文/session/guard，替代 Suite/CompanyProfile 依赖（M10） | F13 | 创建幂等、邀请/角色变更、停用成员、session version/跨租户拒绝；不创建企业/IP；审计记录；无 WorkspaceRole.FDE |
| F15 通用组织最小后台 | 半天 | 新写组织/成员/角色读取与最小管理界面，接 F14；源产品 Workspace UI 只参考 | F08/F14 | 管理权限、成员上下文、分页/错误态、API 越权拒绝；页面不引入轻企产品壳与企业业务字段 |

每项需要的新增表/迁移在本项闭环内完成；F02 不预先迁入所有 96 个候选模型。范围膨胀时优先拆分操作面，不能借迁 Schema 提前复制业务域。

## 3. M3：系统能力与实际包

| ID | 时长 | 单任务闭环 | 依赖 | 可检查验收 |
| --- | --- | --- | --- | --- |
| F16A SDK / Contracts 本地包 | 半天 | manifest 校验 SDK、版本化底座/组织契约、LICENSE/来源保留、公开导出/类型和 workspace 消费（M21） | F13/F14；负责人核定迁入权利范围 | 宿主使用公开导出；不静默改旧 `foundation.qingqi.ai/v1` 契约语义；真实 SDK tests；不发布 |
| F16B Runtime 实包 | 一天 | F11 的实际唯一实现迁到 foundation-runtime，API 留装配；公开注册/运行导出（M21/M07） | F11/F16A | 宿主从包加载真实 runtime；Outbox/Job 目标测试通过；无 app/package 实现副本；不能仅复制旧常量入口 |
| F16C Core 实包：身份/RBAC | 一天 | 将已验收管理认证、RBAC/菜单机制抽取到 foundation-core；保留薄应用 adapter | F04/F16A/F16B | 普通角色授权/越权/日志测试在包消费宿主通过；无深层 app import；无 AI/业务依赖 |
| F16D Core 实包：配置/文件端口 | 一天 | 配置/secret-reference/文件与集成端口公开导出、实际实现 owner 归包；宿主 adapter 接运行环境 | F05/F06/F12A/F16C | scope、secret 脱敏、独立文件访问在包消费宿主通过；owner 唯一；不把描述性组合函数当完工 |
| F16E Shared UI 实包 | 半天 | 提取真实壳/权限菜单或共享组件与路由契约，保留应用页面装配 | F09/F15/F16A | 宿主实际渲染组件、权限菜单与错误态；类型/构建与浏览器验收；不只导出 slots 常量 |
| F17A 通知实现与本地包 | 一天 | 独立 Notification 模型/seed、真实 intent/attempt/inbox、最小管理页、descriptor→adapter 消费（M13/M17/M22） | F07/F11/F16B–F16D | 合成 intent/去重/retry/inbox 权限，包注册/禁用通过；不发送真实邮件/短信，不复制业务模板；额外模板/渠道管理 UI 若未完成另立半天任务 |
| F17B 支付实现与本地包 | 一天 | Payment 轨道模型、合成 adapter、验签/去重/退款/对账入口、descriptor→adapter（M14/M22） | F06/F11/F16B–F16D | 本地合成交易闭环、测试/启停；无商业订单表/真实支付；完整管理页另拆 F17C |
| F17C 支付后台页 | 半天 | channels/orders/refunds/webhooks/reconciliation 按已完成 API 适配（M17） | F17B/F16E | 权限/状态/错误展示与合成操作正确；不声明生产商户接入 |
| F18A AI 执行与成本基础 | 一天 | ModelService/Provider/Model/Route、Execution Trace、Price/Cost 的最小统一调用闭环与选定 Schema（M12） | F06/F11/F17A | 合成 provider attempt→Trace→Cost；缺价格/Secret/预算失败闭合；不引入 Company Ops 工具或真实 Key |
| F18B AI 管理与本地包入口 | 一天 | 从 Admin 提取 F18A 管理面与最小页面，descriptor→真实 Module/adapter（M02/M12/M17/M22） | F18A/F16C–F16E | 包消费宿主可配置合成 Provider/Route/Price 并一次执行；owner 唯一；关插件撤菜单/API；无 Company Ops |
| F18C AI 高级路由 | 一天 | Capability/Profile/Node/Policy/Binding 迁出；业务默认资产留原库 | F18B | 合成候选/隐私/健康/预算/fallback 拒绝与成功路径；trace/cost 仍唯一；不默认连接真实推理节点 |
| F18D AI 评测 | 一天 | Evaluation Dataset/Case/Run/Result 与去敏合成 fixture、最小评测入口；不自动修改生产路由 | F18C | 去敏校验、不可变版本快照、权限、Trace/Cost 事实与候选状态通过；缺少真实人工评分如实标明 |
| F18E 通用 Agent/Skill | 一天 | 通用版本/绑定/运行机制与注册端口；不复制轻企 Prompt、Agent 默认资产或 Company Ops 工具执行器 | F18C/F16A | 合成 Agent/Skill 解析与执行、权限/版本/Trace 测试；调用者通过 contract 注册，未接业务工具如实说明 |
| F18F Workflow/MCP/Tool 最小闭环 | 一天 | 挑选通用定义/注册/运行与日志机制；本项只打通一个合成工作流和工具，其他适配逐项拆分 | F18E | 合成 handler allowlist、调用权限、日志脱敏、执行结果；无业务写执行器和真实外部 MCP 凭据 |
| F19 集成本地包 | 半天 | 已验收 F12A–C 通过 system-plugin-aij-integration 的真实注册入口消费 | F12C/F16D | Key/Webhook/Transfer/Storage 目标测试在包消费宿主通过；descriptor 与真实依赖一致 |
| F20 实包独立启动终验 | 一天 | 新目录自身锁文件安装、包实际构建/导出、全新库迁移/seed、宿主 boot、浏览器与 owner/边界扫描（M21–M24） | 全部选定能力闭环；未选择功能不标为已迁入 | 不依赖旧目录/node_modules/dist/旧 DB；启动与页面真实；包实际使用；无业务依赖与运行数据；权限/日志/启停通过；记录原库保留证据；交负责人，不 publish |

M3 的每项只做自己的本地可运行闭环；完整原 AI 高级能力若超出单日，需要按 Model/Cost、Policy、Binding、Evaluation、Workflow/MCP/Tool 等另拆，未迁部分列入未实现，不占用“已迁出”状态。F17/F18/F19 的系统包与 F16 Core/Runtime 各有唯一实现，不在 app 和 packages 双写。

公共包 registry scope、版本 bump、pack/release/publish、生产迁移/部署、原轻企改为消费底座包都不在本路线的本地任务授权内，由负责人另立任务控制。
