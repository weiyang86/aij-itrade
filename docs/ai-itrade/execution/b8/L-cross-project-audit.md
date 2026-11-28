# IT-B8-L 收件箱跨项目验收路径核验（只读，不计实现片段）

**结论：审计完成，STOP / released；现有保护下没有在同一 ai_itrade_test 逻辑库启动独立项目/namespace 的现成路径。若“55440内”允许同一已核验 PostgreSQL 实例新增独立 B 数据库/用户，则存在无需新容器的较小扩展方案，但需要另行授权精确目标守卫和真实 B 通知源；当前维持 I 的两项 NOT_RUN，不放宽原保护。**

本次只新增本文，不实现脚本，不改 I/E、registry、环境或产品。Task `task_c7163514f087`，Dispatch `ctx_ccd5ee3a38e4`，terminal `term_de7ee503524a871a5094a5ef4981048d`；原 I 注册 worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-INAPP-HTTP`，分支 `weiyang86/ITRADE-B8-INAPP-HTTP`，起点 `39eff020bcc7ee27c6c16b4314029f26812171fa`。候选只读核验后按本标题本地提交，不 push，不计新增实现片段，不改变父卡状态。

## 证据分类与本次可证明范围

| 类别 | 必须具备的证据 | 当前查到的来源及边界 |
| --- | --- | --- |
| 1. 真实异项目/异 namespace 有效 Client Token | 另一受保护原宿主的真实 `/client/auth/login` 返回 Cookie；该宿主 `/client/auth/me` 200；原 namespace 下活动 session/会员及安全登录审计；同一未改 JWT 在目标宿主被拒绝 | 未发现当前可复用来源。历史 AF-074 是真实**管理员** Token，不是 ClientAuth Token；单独变 issuer/Cookie 前缀也没有改变 projectId/namespace |
| 2. 篡改或本机签名变异 Token | 已知原 Token 的签名/claims 变异，或测试直接 `JwtService.signAsync`；记录变异类别 | `client-auth-http.test.mjs`、`client-consent-lifecycle.test.mjs` 已覆盖这一类；即使签名有效且 HTTP 401，也不能称为另一原服务真实发行的 Token |
| 3. 真实另一项目通知资源 | 另一原 project 下真实 producer → 原 Outbox → Job completed → 原 Provider receipt UUID；本人授权详情 200、原交付审计；再对该**已存在 UUID**作跨项目访问并核对拒绝和无 read_at 改动 | 未找到已有可复用的真实异项目通知来源。I/E 的跨用户和合成 SQL/port 范围测试不能替代；没有读取数据库，不能据此断言数据库中绝对不存在此类资源 |

只发送另一个 Cookie 名到 A 得 401，只证明 Cookie 名隔离；若未来有真实 B Token，还应将**相同 Token 字节**置入 A 预期 Cookie 名再次验证 401，以覆盖 JWT/claims/session 围栏，不修改 JWT、不重新签名。仅 B 资源在独立 B 库、A 库查不到 UUID 的 404，证明边界仍是两个独立库/API，不证明同库跨 project_id SQL 过滤；不能把它包装为同库隔离实测。

## 来源固定与原合同

基础源码取本 worktree `39eff020bcc7ee27c6c16b4314029f26812171fa`；E/当前 I 宿主源码只读取业务主工作区 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`，读取时 HEAD 为 `862c19733d930b910b5e6d6543bfad021476a7b2`。后者已核对的 auth、notification owner/runtime、helpers 与 I 文件的定向 `git diff --name-only HEAD` 无差异；`apps/api/src/app.module.ts` 有 root 已有未提交变化，只将其导入装配视为所见工作区事实，不把它写成已提交基线。未访问 Foundation 或任何其他产品仓库。

- `apps/api/src/client-auth/client-auth.module.ts:17`：原 JWT provider 从原 runtime 环境取 CLIENT_JWT_SECRET，HS256，issuer=`config.issuer + :client`，audience=`urn:aij:<namespace>:client`。没有“任意 namespace 测试发行”公开接口。
- `client-auth.service.ts:329` 的原 login：核验真实密码/账号，事务内建立 `client_auth_session(namespace=config.namespace)`，签入 projectId/environment/sessionId/tokenVersion，写原审计后提交。`client-auth.guard.ts:13` 检查 Cookie、签名/issuer/audience、projectId/environment/kind/有效期；service `:387` / `:410` 再按原 namespace、活动 session/member、tokenVersion 复验。直接调用 JwtService 或直接插 foreign session 不等于此 HTTP 发行链。
- `scripts/runtime-environment.cjs:69` 的 databaseTarget 强制 DB/user 匹配 `<projectId.replaceAll('-', '_')>_<environment>` 前缀；`:260` 的 namespace 固定派生为 `projectId + ':' + environment`，不会采用调用方自报 NAMESPACE；`:275` 的 peer isolation 拒绝重复 namespace/端口/数据库目标/secret。
- `scripts/ai-itrade/test-config.mjs:35` 同时固定 project profile、PROJECT_ID=`ai-itrade`、APP_ENV=`test`、55440、database/user=`ai_itrade_test`；`:46` 的 owner 还固定本库 repository/project/environment，显式环境冲突即拒绝。`test-database.mjs:32` 的 withTestDatabase 复验该 owner、Docker context/labels/容器/卷/port 与 SQL 身份，不接受第二 runtime profile。它的 callback 可以合法操作已核验库内的另一合成 ProjectProfile 行，但这不等于为第二项目签发 runtime 身份。
- `scripts/ai-itrade/test-host.mjs` 只从上述原 state 加载一套 4775/4776 API+Web，runtime.json/进程管理也是单宿主。`scripts/run-app.mjs` 和原 `bootstrap.ts:createApplication` 均走 runtime 解析；`testBrowserOrigin` 只改测试 Origin，没有项目/namespace/数据库例外。
- `PluginRuntimeAccessService.projectId` 按 `<config.projectId>-<environment>` 查原 ProjectProfile，再按该项目的 enabled installation 围栏。主工作区 `in-app-owner.adapter.ts` 复用原 ClientAuth、namespace 身份归属与通知生命周期，并写原 AuditLog；`in-app.store.ts:35/:45/:50` 在 list/get/read SQL 同时限定 project_id 和 recipient_id。只建立 secondary ProjectProfile 不会让原 A 宿主变成 B 宿主。
- 主工作区 `in-app-runtime.module.ts` 复用原 notification registry/provider 与原 ClientAuthModule；`NotificationDeliveryService` 坚持原 project scope 与 Outbox/Job/receipt 路径。原 `OutboxService.claim:29` 按注册 event 和 enabled plugin 筛选，没有按 scope.id 选择项目；配合 Job enqueue 的当前 project 围栏，不能假设两个不同项目 worker 可安全共用一个 DB 并行消费。强开第二 worker 可能抢到原项目事件并消耗重试机会；本次不尝试，也不将此部署合同扩展成产品修改任务。

## 为什么同一 55440 测试库不成立

以完全合成身份 `itrade-b8-peer:test` 为例，原 resolver 要求数据库/用户前缀 `itrade_b8_peer_test`。现有 `ai_itrade_test` 不匹配；即使绕开 iTrade 的 validateTestValues，通用 runtime 仍会拒绝。把 PROJECT_ID 保持 `ai-itrade` 只换 issuer 后缀/secret/Cookie/端口，namespace 仍是 `ai-itrade:test`，不能满足类别 1。改 APP_ENV 也既违反 test helper，又改变 DB 名/用户要求。

`ConfigService({ ...runtime, projectId: peer, namespace: peerNamespace })`、手写 databaseTarget、直接 `AppModule.forRoot(runtimeOverride)`、覆盖原 Prisma provider/连接或跳过 loadRuntimeEnvironment 虽能拼装测试，但都省掉当前完整启动目标合同；不推荐把它们当“受目标保护的原第二宿主”。同库新增 schema 也不能解决问题：URL 只支持 public，Prisma/SQL 路径使用 public。DATABASE_ACCEPTANCE_ID 分支仅给原 aij-foundation host 的专用 lease，不是业务 test profile 的第二项目豁免。

现有 `scripts/verification/itrade/pg-resources.mjs:23` 确实以同一已核验库的两个 Prisma 连接和定向 ConfigService 测试 `ai-itrade-secondary-test` 的原插件安装并发。可复用它的“本库内逻辑项目行/资源 owner”结论；它没有第二原 ClientAuth HTTP 发行、namespace session 或 notification resource，不能把它升级为类别 1/3。不要读取或借用它的旧凭据/产物来填补。

## 可复用的历史通过证据

下表从受版本控制的执行记录核对历史通过声明，**本次未运行命令，也未读取任何忽略报告/凭据**。历史产物路径只是 root 后续自行核验的索引，不表示服务仍在线或当前分支重新通过。

| 记录 / 验证入口 | 历史声明与可复用结论 | 不能证明 |
| --- | --- | --- |
| `docs/execution/AF-074.md`；`pnpm run verify:task -- AF-074`；`scripts/verification/project-isolation.test.mjs:275/:413` | 文档记载 run-GJUtqr、双原 API 自己登录/me=200、互相 Admin bearer/Cookie=401；两套动态端口的 project-scoped DB/user/容器/卷/secret 和精确自有进程清理 | 源码 `:314` 明确 CLIENT_AUTH_ENABLED=false，且两 DB；没有 ClientAuth/通知消息，也不是仅55440的轻量路径。旧宿主已停止，不借旧账号/卷启动 |
| `docs/execution/AF-025-A.md`；`scripts/verification/client-auth-http.test.mjs`；历史 verify AF-025-A/run-ktULKn | 原客户 HTTP 登录、DB session、Cookie、实时状态及变异 JWT 拒绝；文档区分正常 Cookie 经实际登录、负向 JWT 为签名 fixture | 测试的 foreign/project/audience Token 是 `signed()` 直接签发变异；issuer/Cookie variant 重启仍同一 project/namespace，不能补类别 1 |
| `docs/execution/AF-089.md`；`scripts/verification/g6-session-consent.test.mjs`；历史 AF-089/run-YxHYrR | 文档记载原管理员会话管理真实 HTTP/PG 6/6，外 namespace 历史隐藏/撤销404且 foreign session 保持 | foreign session/consent 是 SQL/Prisma 合成 fixture，没有另一原 API 真实发行 Token；资源是 session/consent，不是通知 |
| E `in-app/in-app.test.ts:101/:144` | port/内存事务替身验证跨 project、活动性、scoped WHERE 和拒绝无正文 | 不是原 HTTP/PG/第二项目消息实测 |
| root 当前 I `scripts/verification/itrade/b8-in-app/{main,contract}.mjs` | 本次派工报告原 I 488 检查/53 HTTP 的已执行范围可由 root 复用；源码仍明确两项 cross-project NOT_RUN。root 已修正原 AuthExceptionFilter/CID、installation停用为 installed、账号启停 DTO target；本次未动这些修复 | 不把本次只读核验或原 I 的其余成功反填到两项缺口，不重新运行 G/模型或改低期望 |

## 最小后续方案与授权出口

**当前推荐：root 用约 10–15 分钟核对三层拒绝依据（test helper / runtime DB 前缀 / 原 namespace），接收只读结论，保留两项 NOT_RUN，停止本卡。** 若必须仍是同一个 ai_itrade_test 逻辑库，不推荐绕过保护补测。若允许同一 55440 实例中新增完全合成的独立逻辑库/用户，可另开有明确目标授权的小任务，不必重复 AF-074 的双容器环境。

同实例小方案的关键是**新增受限目标，不改 A 的既有目标**：原 resolver 对普通 project 没有禁止共享 PostgreSQL 端口；它检查的是项目匹配的数据库/用户，peer isolation 比较完整 databaseTarget。因此 B 使用 `itrade_b8_peer_test` 数据库/同名角色、55440 和独立密码可符合通用 runtime，但原 iTrade withTestDatabase 仍只管 A。root 需要一个固定 B 名称/项目的配套 helper：每次先复用原 inspectTestResources 核验同一实例 owner/context/容器/卷/55440，再独立连接并断言 B current_database/current_user/session_user/serverPort/迁移真值；B 的安全私有 owner 引用同一基础 instanceId，不能改写 A owner/env 或让原 helper 接受任意 project。创建角色/逻辑库及审定迁移由 root 串行调度，不假设当前角色具有或获准使用建库权限。

这条路径无需新 Docker/卷或外项目凭据，但仍新增数据库/角色和精确目标合同，**本次仅文档授权不包含这些写入**。若不批准新增逻辑库/守卫，或权限/资源所有权无法核验，则立即保持 NOT_RUN；不建议为本次验收改原全局 runtime 规则。第二 API 应使用独立项目根和显式进程环境，仍调用原 loadRuntimeEnvironment/createApplication；不使用只对 aij-ai-local 开放的 AIJ_RUNTIME_ENV_SOURCE=explicit，也不覆盖 ConfigService/Prisma 来省略解析。

若未来独立授权真实双项目验收，下面只是最小需求说明，不是本次执行计划或已授权实现：

1. 类别 1 最少新增一个独立合成 B 的受保护 project DB/user 与短期 loopback **API**，可复用 A 现有服务，无需新 Web；优先上面的同实例独立逻辑库。B 需显式 `RUNTIME_PROFILE=project`、`NODE_ENV=test`、APP_ENV=test、独立项目根/PROJECT_ID、匹配 namespace 的 issuer/Cookie/storageRoot、独立非保留 WEB_PORT/API_PORT 和对应 Origin/API URL，database/clientAuth=true、storage=false、async=false。JWT/rate-limit/one-time-token secrets 为本次 B 自己的独立随机值；可 auth=false 做 client-only。新库要审定 migration/SQL 身份/容器卷所有权等目标保护；不能让原 withTestDatabase 偷接它，也不能复用其他现存产品凭据。用原 MemberUser 合同最小 seed 一个本卡合成已验证会员及随机密码，不通过邮件激活、不复制真实身份；经 B 原 login/me 建立有效 Token，再在 A 发送原 B Cookie 和将原 B Token 装入 A Cookie 名，两次均应401并无内容泄漏；原始 Token不进报告。
2. 类别 3 还需 B 的原 active ProjectProfile/organization、enabled aij-notification、合成 namespace 会员，原通知服务和异步链。原异步 runtime 要求 auth=true/database=true，故额外需要独立管理员 secret；启用通知时不启用 AI/payment/SMTP/webhook。必须找到/审定 B 的真实业务 producer 或预先存在的真实 B 通知，留下原 Outbox→Job→receipt/交付 AuditLog；不加任意公开 producer 接口，不直接 insert 消息或 provider.deliver。本次没有这种源，不能承诺“无模型的 B8 业务消息”已具备。若负责人另行接受受控**合成通知 producer**，可在 B 私有执行器的短事务调用原 NotificationDeliveryService.requestDelivery，固定通用 title/body/合成 recipient；之后由原 Outbox/Job/Provider 创建消息。这可证明原通知 owner 产生的真实 B 资源，必须标注为新合成 producer，不能冒充贸易识别 review 链。B 本人先 GET 已存在 UUID=200，再用真实 A Token 请求 B API 的该已存在 UUID，预期401而非凭随机UUID判404；B 再读200并核验 read_at不变和审计关联。最后仅清理本卡新建对象，保留审计和原 session 撤销事实。
3. 若要求**同库**已有 B 消息 SQL 过滤证据，则另立任务审定同库多项目测试宿主合同、队列消费与精确目标保护，再提供真实 B producer/会话；不以手工修改 ConfigService、SQL 替身或仅另一 DB 的404替代。此次不建议为了两项验收增加这一部署合同。

工程时间为源码判断估计，不是已执行结果：同实例增加 B 独立逻辑库/角色、精确 helper 与原 ClientAuth API 的类别 1 约 1.5–3 有效工程小时（依赖和已编译 API 可用时）；若另获合成 producer 授权，再做类别 3 的原通知链与完整回收约另 1–2 小时。若必须原 B8 review 业务源，缺源时保持 NOT_READY，不能以“零模型”承诺短时补齐。另建独立容器/整套双项目则更重，不推荐为本次缺口单独复跑 AF-074。同逻辑库合同变更需单独设计审查，不能报一个短时 API 启动预算掩盖。

上述任何服务/新库/fixture/原目标合同变更都须负责人另行明确范围并由 root 独占调度；本卡没有此授权，也未申请读取任何外项目凭据。模块 I 及父 115 的真实验收/负责人接收状态保持原样。

## 本次实际验证与交接

只执行源码/受版本控制文档定向读取与 Git 身份/差异检查；没有运行模块 import、任何测试/verify:task、DB/Docker/HTTP/浏览器/模型、端口/进程启动命令，也没有读取 `.env`、私有配置/凭据或忽略 artifacts。本卡纯文档，按范围做差异检查，不重复 lint/build/产品验收。

`git diff --cached --check` 通过；本地提交只含本文。共用 Git 对象库原有 AppleDouble `._pack-*.idx non-monotonic index` 提示仍存在，未改对象库。交回来源、阻塞与预估后 **STOP / released**，不续写 I、E 或其他卡；候选提交 SHA 通过一次 worker_done 回报。
