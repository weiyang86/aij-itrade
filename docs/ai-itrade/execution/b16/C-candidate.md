# IT-B16-C 客户端营销与知识业务审核中心 / Linear865-248 — 候选交接

- 状态：`CANDIDATE_TARGET_VERIFIED / STOP`；不是正式 CODE_VERIFIED、模块 Done 或负责人接收，批次出口仍由 root 决定。
- Run `run_ea85fb033593`；Task `task_7a92e921b78f`；Dispatch `ctx_94cbf07b6af5`；唯一 Writer，未派子 Worker。
- 注册工作树 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B16-BUSINESS-REVIEWS`；分支 `weiyang86/ITRADE-B16-BUSINESS-REVIEWS`。
- 已核对起点精确为 `99d5997ad5c3b5b9e982abb84627c84ef18df5ca`，初始工作区干净；未使用 origin/dev 替换基线。
- 仅新增 Web `_components/business-review-center/` 与本记录。没有 API facade、持久化、owner、公共宿主、路由、菜单、权限码或注册变更。
- 合同提前通过 Orca `msg_48547eecba5f` 交 root；root `msg_ab1e4787a14f` 明确接收。生产 serializer/DTO 样例位置通过 `msg_e5d3344cf463` 交 root 供 B16 D 使用。

## 复用与差异

本树原接口已有两套独立业务申请/决定真值，只缺合并入口的受控业务组件；未发现需要复制的通用后台能力或新增服务端能力缺口。直接导入原营销 `CampaignReview`/`ReviewDecide`/API 类型、原知识 `SharingRequest`/`SharingRequestDetail`/API 类型，直接使用知识 `model.ts` 的 page/request/detail/摘要核验、formatTime/publicationStatus，以及原 `PrivateCampaignTemplate`、业务 overview CSS、原 ClientApi 合同和 SideEffectFence。

指定起点的源码 blob：CampaignReviewService `03a623e79607ed94795b10894b674b720e19106b`；campaign DTO `87761b7146bd7623560662e35671cf402f9a705a`；KnowledgeSharingService `7476a9609f2cf4e3d8cfd6060841540835a8b2c2`；sharing DTO `b801e24439a23a25cd750c6315e41278a1ffbae4`；知识 model `9073a037846932c2ad3a2ffb4beb5d7f39805175`；PrivateCampaignTemplate 所在文件 `6a166d5a30f83d8de1f3d22c2bda97141be51f63`；overview CSS `57127ca78e7e92b00a94d55bdc3a9b396a1dabaf`；SideEffectFence `6ad9b30c76a86c361d94b47769a380617a51ccc5`。未访问或修改只读 Foundation，也没有新许可声明。

新增文件职责：`types.ts` 定义宿主生命周期与两类原响应的区分联合；`api.ts` 仅列出原 GET/POST、逐字段投影 DTO 和原 fence；`model.ts` 验证原营销快照及其 SHA-256，直接使用原知识校验器；`state.ts` 管理独立页、读取、输入、CAS/不确定结果和确认重读；`panel.tsx`/`styles.module.css` 是原业务风格下的两列/移动单列内容组件；`index.ts` 导出接线入口；局部 tsconfig 和目标测试不影响全局配置。

## 宿主合同与最小接线

```ts
import { BusinessReviewCenter, createBusinessReviewApi } from "../_components/business-review-center";

// 原 ClientMember 宿主内部：稳定复用现有 clientApi/fence，禁止 SysUser ID 或 token 映射。
const api = createBusinessReviewApi(clientApi, fence, onDenied);
<BusinessReviewCenter
  identity={{ projectId, memberId, sessionKey }}
  enterprise={{ id: enterpriseId, name: enterpriseName, synthetic }}
  capabilities={{
    marketing: { read: marketingRead, operate: enterpriseOperate, review: campaignReview },
    knowledge: { read: knowledgeReviewQueueRead, operate: enterpriseOperate, review: sharingReview },
  }}
  api={api}
/>;
```

identity/enterprise/capabilities/api 任一未接时失败关闭。能力必须来自原宿主当前有效的明确授权，不能根据旧 profile 或角色名推断。营销 read 使用原 Gate 的 `workspace.context.read`、企业/父记录可见范围，与 operate + `plugin.ai-itrade.campaign.review` 决定能力分别处理；knowledge.read 必须表示原 review 队列的 operate + `plugin.ai-itrade.knowledge-sharing.review` **且** `workspace.knowledge.query` 与原来源准入，不能只用 query 顶替 review。指定起点 `knowledge-sharing-owner.bridge.ts:64` 原 `has(operate,review,query)` 和 `business-access.service.ts:296` 的 query 读取门禁已直接核对。所有请求仍由原 API、成员、企业、父记录/资料来源与权限合同授权，UI booleans 不送给服务端。

root 在原 `BusinessWorkspaceHost/Shell` 内挂期望路径 `/ai-itrade/reviews`，真实验收通过后再开放授权导航；root 独占路由、菜单、公共 owner/registry/权限装配。本候选没有必须新增的共享 owner 查询；原营销列表/详情继续受原 service 的活动草稿及父记录可见范围限制，不扩展成全企业或发布后全历史查询。

同一身份下 api 实例建议稳定；identity、企业或有效能力变化会在 render 时换组件 key，新 store 先行出现，旧 store 清除意见、详情、列表、收据并 abort。仅重建等值 identity/capabilities 对象不重建内部 store。root 必须在注销、会话/成员/项目/企业/权限重验开始时同步 invalidate 原 fence，并撤掉/替换旧 props；重验成功后 activate 并提供新生命周期 sessionKey/API。原 factory 在当代 401/403 时 invalidate fence 并调用 onDenied；旧代成功/401/403 和已取消 transport 不会撤销新身份的 fence。UI cancellation 不是 401。

## 原 endpoint / DTO / serializer 样例

所有路径保留 `/client`，SDK 处理 `/api` 前缀、Path=/api/client cookie、CSRF、envelope、CID 和原失败；每次 `cache: no-store`。不接受额外 member/role/workspace/source/body/hash 权威字段。

| 原接口 | 查询 / body | 实际响应 |
| --- | --- | --- |
| GET `/client/plugins/ai-itrade/campaign-reviews` | enterpriseId,page,pageSize=20 | `{items:CampaignReview[],total,page,pageSize}` |
| GET 同路径 `/:id` | enterpriseId,campaignId | `CampaignReview`，含准确 template/templateHash、任务/结果绑定和 current |
| POST 同路径 `/:id/decision` | 下方营销 body | `CampaignReview`，status=approved/returned、decisionRevision=1、decision 非 null |
| GET `/client/plugins/ai-itrade/knowledge-sharing/requests` | enterpriseId,queue=review,page,pageSize=20 | `{items:SharingRequest[],total,page,pageSize}`，来源只有 metadata |
| GET 同路径 `/:id` | 仅 enterpriseId | `SharingRequestDetail`，source 额外含准确保存版本 content |
| POST 同路径 `/:id/decision` | 下方知识 body | `SharingRequestDetail`，status=approved/returned、revision=2、decision.decision=approve/return |

```json
{"enterpriseId":"enterprise-A","campaignId":"campaign-A","expectedRevision":1,"expectedDecisionRevision":0,"decision":"returned","reason":"审核意见","idempotencyKey":"stable-decision-key-1"}
```

```json
{"enterpriseId":"enterprise-A","expectedRevision":1,"decision":"return","reason":"审核意见"}
```

知识 DTO **不允许 idempotencyKey**；原 service 使用 expectedRevision=1 + 同 reviewer/decision/reason tuple 回放已有决定。营销则必须保留原 idempotencyKey、两个 CAS 字段及全部原 payload 重试。组件不会给知识臆造幂等键，不把 approved/returned 与 approve/return 混用。

`business-review-center.test.mjs` 的 `campaign()` 与 `knowledge()` 直接调用指定起点**生产** `CampaignReviewService.output(raw)` 与 `KnowledgeSharingService.output(context,row,source,true)` 生成 wire，而不是重写 serializer。测试通过实际 `campaignReviewInput(DecideCampaignReviewDto, body)` 和 `sharingInput(DecideSharingDto, body)` 消费上面的请求。样例只使用合成行与纯 serializer，无 DB/HTTP/模型或真实账号。

营销实际响应关键字段：`id,enterpriseId,campaignId,campaignRevision,taskId,generationId,sourceTaskRevision,resultRevision,templateHash,template:{heading,body,ctaText},synthetic,createdByMemberId,submittedByMemberId,submittedAt,status,decisionRevision,current,decision`。pending 的 decision=null/revision=0；决定为 `{decision:"approved"|"returned",reason,reviewerMemberId,decidedAt}`。不会拿客户端草稿替换 template。

知识实际响应关键字段：`id,enterpriseId,documentId,sourceRevision,sourceDigest,purpose,scope:"enterprise",authorMemberId,applicantMemberId,status,revision,createdAt,decision,publication,source`。source metadata 为 `{documentId,documentCode,title,sourceRevision,sourceDigest,authorMemberId,savedAt}`，详情增加 content；决定为 `{decision:"approve"|"return",reason,reviewerMemberId,decidedAt}`。pending publication=null；显示既有 publication 状态不触发发布或撤回。只验证本申请绑定的准确保存版本，不错误比较当前私有 v2。

## 行为与失败处理

- 两种原 API 独立分页，保留各自 page/total；无跨企业读取/前端授权过滤、全局总量或页内计数冒充 total。pending 仅是业务状态。
- 只有已重新读取的、当前具备明确能力且非创建者/提交者/作者/申请人的 pending 申请可保存；营销还要求原 current=true。客户端按钮与状态控制器均拒绝自审，原服务仍为最终授权方。
- 成功 POST 后马上 GET **同一原记录**并验证不可变来源、版本、申请绑定、决定/理由/reviewer/time；只有重读一致才提示确认。JSON 键顺序不影响决定比较。返回决定不是发布。
- 409 清掉旧详情、保留理由与选择，显式重读后才可用最新 CAS 再试；营销新 revision 真正进入下一请求。已存在决定只能查看。
- 网络/未知写结果冻结原 payload；原请求显式重试，不自动重发。POST 已确认但 GET 失败时只开放原记录重读，不再 POST。取消中的写也保持原 payload 冻结，可重读确认或原请求重试。
- 401/403 清私有内容/意见/收据并禁继续请求；旧身份的成功或拒绝不落入新 store。404/410 不伪造详情，收起旧来源并丢弃本地重试收据，意见保留；原 source read 拒绝不能显示假原文。普通读取取消保留意见。
- 直接 React text 渲染；知识内容与营销模板分别校验原 SHA-256，无 HTML 执行、URL 模板或保存/下载副作用。没有 localStorage、通知送达/已读/未读、发送、模型、发布/撤回操作。正文中文沿现有业务页，未声称全站五语言翻译。

## 验证与限制

独立本树 `pnpm install --frozen-lockfile --ignore-scripts` 完成（仓库既有 hoisted/copy 设置）；未借用其他 worktree node_modules，也未生成 Prisma、读取环境或连接 DB。

| 命令 | 结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/business-review-center/business-review-center.test.mjs` | 24/24 PASS |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/business-review-center/tsconfig.json --noEmit` | strict PASS |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/business-review-center --max-warnings=0` | scoped PASS |
| `git diff --cached --check` | 本地提交前 PASS |

目标测试覆盖生产 serializer/DTO 的 pending/approved/returned 与非空/空/分页/详情、两种决定 wire、原 SDK 精确路径/白名单/no-store/fence、缺能力/只读、自审、SHA 损坏与不可变绑定冲突、源码 404/410、401/403 清除、409 保留意见与新 CAS、未知写原请求幂等、确认 GET 失败只重读、取消不伪造拒绝、迟到 GET/POST、项目/成员/企业/session/能力 key、StrictMode 重启、准确 v1 不被私有 v2 替换、原文转义及原生表单状态。

附加 Orca 原生浏览器检查使用**显著标识的合成静态 SSR 布局夹具**，渲染真实 BusinessReviewView、生产 serializer 样例及原 CSS；不是真宿主、交互式 React/HTTP/DB 验收。营销与知识在 1440×1100 测得 document scrollWidth=1425（15px 竖滚动条），两卡约 452/903px；390×844 均 scrollWidth=390、卡宽360px、意见框304px，长编号/编码/630 字理由换行，无横向溢出。营销桌面/移动与知识移动截图已人工查看；知识桌面截图一次因后台浏览器未绘制 frame 超时，桌面尺寸数据有效但没有该截图。Tab 可从意见到保存按钮，console 无错误；后台 `document.hasFocus()=false`，`:focus`/`:focus-visible` 未激活，不能声称视觉焦点已验收。代码已提供明确 3px solid focus rule，并在真实 React 中将详情/错误焦点移入可见区域，须 root 可见宿主复验。临时夹具源码、进程与浏览器页均已移除/关闭，无持续运行访问地址。

首次测试 lint 有两处条件表达式被 no-unused-expressions 拒绝，已改为 if；自查修复了源码 404/410 后冻结状态、等值宿主对象重建导致草稿重置、写取消未冻结原请求及决定比较依赖 JSON 键序的问题，并补定向用例。没有未解决目标单测/strict/lint 失败。Git stderr 按指派定向，继承 AppleDouble index 告警原样保留；未 clean/reset/stash/修理索引。

正式 verify:task、全局适用门禁、原账号真实 HTTP/PG、成功/拒绝审计、权限/来源撤销竞态、刷新/重登同决定、原生 React 页面 1440/390/键盘/焦点由 root 在接线后独占串行验收；候选本地提交依据本次派工，不伪称已跑正式门禁。未 push、未更改 dev/正式队列/registry/父 138 或其他完整依赖状态。

root 接收后：绑定当前原 ClientMember/企业与原审核能力 → invalidate/activate host fence → 原宿主接 `/ai-itrade/reviews` → 运行正式 verify 与真实成功/拒绝/审计/并发/身份切换/刷新重登 → 可见宿主布局与键盘复验 → 真实验收后登记导航与批次 OWNER_CHECK_PENDING。没有必须先修的源代码阻塞，未执行的正式验收不能以本候选 fixture 代替。

Writer 本地候选提交后明确 **STOP**。实际候选 SHA 由最终 worker_done 报告，避免本文自引用；root 可精确接收指定新增路径。

## 总控代码接收
Writer已明确STOP并按回执释放；root精确应用候选。正式verify:task IT-030-A run-X8JyMF PASS，局部strict/定向lint通过。真实环境与原生页面由B16 M继续验收，本记录不代表完整功能Done或负责人正式接收。
