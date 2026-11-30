# IT-B16-D 访问复核与业务审核中心契约验收工具

状态：`CANDIDATE_TARGET_VERIFIED / STOP`；工具产出不计业务模块完成，不代表正式 CODE_VERIFIED、负责人接收或真实 HTTP/DB/native 通过。

Run `run_ea85fb033593`，Task `task_770a949610fd`，Dispatch `ctx_97669592e47f`，Linear865-249。唯一 Writer，未创建子 Worker。注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-REVIEW-ACCEPTANCE`，分支 `weiyang86/ITRADE-B16-REVIEW-ACCEPTANCE`；起始 HEAD 精确 `99d5997ad5c3b5b9e982abb84627c84ef18df5ca`，初始干净。只写指派的 `scripts/ai-itrade/b16-acceptance/**` 与本记录；未改原 owner、宿主、schema、registry、锁文件、依赖声明、正式队列或 dev。实际 SHA 由最终 worker_done 给出，避免本文自引用。

## 来源与本次差异

已读取**绝对业务 root** 当前 `docs/ai-itrade/execution/b16/CONTRACT.md`，未使用旧基线合同替代。A 只读来源 `ITRADE-B16-ADMIN-ACCESS-REVIEW` 候选 `ca0251a6ffacc74ddf6386c6d37ad93830abb20a` 的 DTO/projector/ports/repository/service；指派 `.artifacts/wire-samples.json` 在该指定路径不存在，已报告 root 并获同意直接执行生产 projector，无需该 artifact。C 只读来源 `ITRADE-B16-BUSINESS-REVIEWS` 候选 `3675224e9b345aad345b3b8f1f5a2fc1e6700cb7` 的实际 API/model/controller 与 C-candidate；原营销/知识生产 serializer/DTO、SDK/contracts/fence 均复用本业务已验证基线源码。未修改或访问 Foundation 的运行资源。

第一份生产者计划/注入接口通过 Orca `msg_70a3ee424954` 交 root；root `msg_5fdb1bd8d0ac` 接收。细化 binding 返回值、actor alias、原始 envelope、pending refs 和 cleanup 接口通过 `msg_e66270ec91b6` 及时冻结。root `msg_c3fbc4c1d6be` 纠正两类原ClientMember reviewer不同，已按 `msg_897aaf5e3b05` 最小更新为明确marketingReviewer/client0与knowledgeReviewer/client1，未增加权限或做adapter按path代换身份。完整可执行命令和 root 接口在同目录 `README.md`。

| 新增文件 | 实际职责 |
| --- | --- |
| `source-loader.mjs` | 仅显式契约执行时加载实际 TS 来源；可传 sourceRoot/A/C root，默认集成 cwd；不固定 sibling runtime import，不连接 DB |
| `contract.mjs` | 生产 projector/serializer → JSON → 原成功 envelope → 原 SDK → C API/model/controller → 原决定 DTO → 同记录 GET 确认；合成 raw row/内存 transport 明确标识 |
| `assertions.mjs` | 独立 Admin 精确白名单及 page/date/state 检查，原 plugin 与原 generic grant 两种响应 owner、CID/private/no-store/envelope；不可变来源核对 |
| `plan.mjs` | 真实 HTTP 核心矩阵、8 个原 owner 场景与原生 UI NOT_RUN，原15分钟会话与登录/限流/cleanup 策略 |
| `main.mjs` | 默认纯 --plan；仅 --execute --adapter 绝对模块显式 opt-in，ownership 先于 root 私有 loader，CLI 不输出原始错误或私有 context |
| `http-matrix.mjs` | 注入原 HTTP/auth；每次请求重验4字段绑定；Admin 原 grant 审核/拒绝/CAS撤权/历史恢复拒绝、原 ClientMember 两类 approve/return/拒绝/重读；缺前置 BLOCKED/NOT_RUN |
| `safety.test.mjs` | 10个工具安全/边界检查，无成功授权/决定的虚构 HTTP owner；缺actor/ref不发请求，429不重试，missing endpoint/owner/session具体BLOCKED，拒绝raw/double envelope/错误CID/隐私头 |
| `README.md` | root 精确 adapter、fixtures/ref、原owner hooks、来源/证据限制与guarded exact cleanup说明 |

没有数据库节点、接口实现、产品页面/路由/权限/日志 owner 变更。工具不创建 campaign/source、不伪造模型成功状态、不调用模型、不发送消息给外部服务。未打开真实环境文件、凭据或私有 runtime artifact，未执行 HTTP `--execute`，没有实际运行访问地址。唯一依赖准备为本树 `pnpm install --frozen-lockfile --ignore-scripts --offline`，锁定安装成功且下载0；node_modules 独立，未借用其他树目录。

## 验证及证据限制

| 命令 | 结果 |
| --- | --- |
| `node scripts/ai-itrade/b16-acceptance/contract.mjs --admin-source-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-ADMIN-ACCESS-REVIEW --business-source-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-BUSINESS-REVIEWS` | PASS：6组跨边界检查，64次明确标识的内存 fetch；actual serializers/SDK/consumer/DTO，无网络/DB |
| `node --test scripts/ai-itrade/b16-acceptance/safety.test.mjs` | 10/10 PASS |
| `node scripts/ai-itrade/b16-acceptance/main.mjs --plan` | PASS：全部真实场景保持 NOT_RUN，未载入私有 adapter |
| `pnpm exec eslint scripts/ai-itrade/b16-acceptance --max-warnings=0` | scoped PASS |
| `node --check scripts/ai-itrade/b16-acceptance/*.mjs`（逐文件执行） | PASS |
| `git diff --cached --check` | 提交前 PASS |

生产 serializer 的三态、非空/空/page2、ISO时间、实际两种决定 body、list metadata/detail content、准确保存版本及hash、原controller决定后GET确认、bare array/bare page/double envelope错误、原SDK安全拒绝均实际运行。Admin 独立响应 oracle 不冒充 B 页面消费者；营销/知识分页容器围绕真实 serializer 样本构造，不冒充真实 repository/SQL total/排序/可见范围。900秒样本时间不冒充原会话到期或post-audit final clock证据。所有合成结果均 `simulated:true`，实际HTTP/数据库/原生UI/Admin UI consumer = NOT_RUN，模型调用0。

首次安全测试因 test 自己用 `client-` 前缀误把 `client-current-authority` owner NOT_RUN 归入 core BLOCKED 而1例失败，已改为精确 core ID 列表后9/9通过，随后补missing endpoint/owner/session场景为10/10；没有未解决目标测试/lint失败。自查补了“拒绝写意外成功/未知结果仍进入原CAS撤权finally”的路径，最终清理不删除原grant历史，不恢复撤销权限。继承 Git AppleDouble `non-monotonic index .../._pack-...idx` stderr 原样保留，未 reset/clean/stash/修复索引。

## root 执行前置、未测与交接

root adapter `assertOwnership()` 返回 `{instanceId,repository,projectId,namespace}`，在 `loadTestState/withTestDatabase` 原项目/容器/卷保护通过后再由 `loadContext({ownership,policy})` 读取 root私有 `.artifacts/itrade-test/B16-actors.json`；注入 fixture只投影ID，auth/凭据留在adapter。每次HTTP/cleanup前重验同一binding。保留原Admin登录/session/CSRF/bearer和原ClientMember Cookie/CSRF；缓存有效会话，原900秒到期才按需重登，不清限流，默认最多8次fresh login，429停止不自动重试。

原 Admin requester/reviewer 必须真实明确管理范围+grant-manage+request/review，target预置最小ledger-view且未获grant，outsider无范围；核心先return再approve，对同一从未授权target真实读原grant/CAS、ledger404→200→404、generic扩权403、历史恢复403与旧决定409。原grant首次null确认后任何写尝试均触发最终精确读取/必要撤权；若失败只能由root处理该精确目标，不能删除历史再跑。再次live执行需新的从未授权合成target。

root供营销/知识各两条真正原pending申请（approve/return），营销含campaignId；读取真实当前版本/准确保存source，applicant/author IDs必须与fixture绑定。明确 `clients.marketingReviewer`=原client0、`clients.knowledgeReviewer`=原client1，两种实际review权保持原样，每类列表/详情/决定/重放分别使用并核对自己的原reviewer。营销applicant=client1，知识author=client0；知识applicant从原记录ID匹配fixture已声明的真实actor（通常client0，若另一个须提供ID-only alias），自审拒绝使用该明确alias。知识queue/read需operate+review+query+source准入，pending不代表authority，approved不代表published。营销reviewer在b有范围故错绑定404；知识reviewer无b范围故403，outsider在a无范围403。目标检测目录默认page1≤20可见；原grant目录有界扫描3页×100，未找到则BLOCKED。

8个root原owner hook缺失一律NOT_RUN：target/name/token/grant/source漂移；applicant角色/manage/RBAC/session/token漂移；真实900秒source epoch与审计后final clock；重复/并发决定；原审计失败事务回滚；原ClientMember当前权限/来源/成员撤销；准确v1与私有v2、停用删除；原SQL四元组/CAS/history/CID审计/模型账本不变。hook自有临时状态须原guard+精确marker+finally恢复/移除，receipt为root证据引用而非D独立SQL核验；不为凑一执行器放宽真实条件。真实HTTP/SQL/native与正式 `verify:task` 全部由root集成后运行，D没有注册或伪跑正式门禁。

人工验收：root集成工具→真实owner/路由/权限/fixtures接线→纯contract及目标工具检查→guarded adapter --execute并检查全部NOT_RUN/FAIL/cleanup→root原owner专属场景与SQL审计→原生Admin/ClientMember宿主1440/390、键盘/焦点、清理旧身份、刷新/重登→正式门禁与负责人批次确认。保留原完整依赖与OWNER_CHECK_PENDING，不push/deploy/关闭父任务。

本地候选提交按派工精确标题，提交只含本工具目录与本记录。Writer 本地候选后明确 **STOP**，后续装配和真实验收归 root。

## Root接收
候选626b602已明确STOP且按回执释放；正式IT-004-Q run-Fc7wmi PASS。root为复用已通过的两类客户端真实证据，新增显式selectedCore过滤，未选核心保持NOT_RUN/INCOMPLETE；默认完整核心不变，断言未降低。首轮Admin核心因真实transport前置失败未产生业务请求，失败保留；两类客户端实际批准/退回/独立拒绝全部PASS。冻结API后单独Admin核心PASS，原grant成功只读、真实台账200、CAS撤权后404、直接扩权及历史恢复拒绝；其余owner/native由M继续验收，工具本身不冒充业务模块。
