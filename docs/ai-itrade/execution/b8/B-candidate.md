# IT-B8-B 营销活动草稿与标准模板版本管理 — 候选交接

状态：`CANDIDATE_CODE_VERIFIED / ROOT_INTEGRATION_PENDING`，Writer B 在候选提交后 **STOP / released**；不是模块真实联调 Done，不是 P1/完整营销获客完成，不是负责人接收。

- Linear：865-191；Run：`run_ea85fb033593`；Task：`task_c3b9921ef4bc`；Dispatch：`ctx_dfc7ee9de208`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-CAMPAIGN-DRAFTS`，分支 `weiyang86/ITRADE-B8-CAMPAIGN-DRAFTS`。
- 起点与复用来源：`8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`；候选 SHA 由本次 worker_done 给出，不 push。
- 前置沿用：I-183 `task_f6d75fb52d92`、I-180 `task_3ed2496e6d2d`、I-179 `task_7000e5a49de4` completed。188 的可信营销审核 owner 缺口仍 BLOCKED；父 143/114/115/138/142 依赖原样保留。

## 精确差异

仅新增以下两个目录及本报告；未修改 schema、migration、module、公共 route、权限、导航、原 marketing-workbench、模型 owner、registry、锁文件、环境或正式队列。

| 路径（均为新文件） | 内容 |
| --- | --- |
| `apps/api/src/plugins/ai-itrade/campaigns/business-access.port.ts` | 同一 `ITRADE_BUSINESS_ACCESS` token 的 campaign selector 结构合同；不实现第二 gate |
| `…/campaigns.dto.ts` | 严格嵌套纯文本模板、创建/PATCH/分页 DTO 和返回类型 |
| `…/campaigns.service.ts` | 源版本 SQL join、UUID 子活动、幂等绑定、列表/详情/乐观版本更新/历史 |
| `…/campaigns.controller.ts` | 五个候选 API，复用原 Private/Enterprise/Plugin Guard、异常过滤器和 Origin；未注册 |
| `…/campaigns.test.ts` | 9 项目标测试，使用 SQL/gate 替身 |
| `…/tsconfig.json` | API 局部 strict |
| `…/README.md` | root 已确认的 parent gate 合同、两表 SQL/约束/触发器建议、装配与待验；没有执行 SQL |
| `apps/web/app/ai-itrade/_components/campaign-workbench/campaign-api.ts` | 原 ClientApi/CSRF 与 SideEffectFence 适配器、受控源列表/API 类型 |
| `…/campaign-state.ts` | Promise 状态、幂等重试、409 保留输入/重读、权限变更保留草稿、迟到响应丢弃 |
| `…/campaign-workbench.tsx` | 列表/源选择/编辑/历史/固定私有模板，审核/发布/撤回/导出禁用 |
| `…/campaign-workbench.module.css` | 固定安全布局、键盘焦点、窄屏单列；没有接收模板样式 |
| `…/campaign-workbench.test.mjs` | 13 项状态/适配器/React 静态呈现测试，非浏览器证据 |
| `…/tsconfig.json` | Web 局部 strict |

复用证据：上述起点的 `marketing-tasks/{business-access.port,marketing-tasks.dto}.ts`、`marketing-generation/{service,controller,dto}.ts`、`business-access/business-access.service.ts` 与宿主 `_host/side-effect-fence.ts`。原 parent ScopedRecord/Assignment、BusinessAccess、ClientAuth/CSRF/Origin 和 AuditLog 继续各为单一 owner；来源/许可继续遵循本业务仓 SOURCE_PROVENANCE。只读核对了仓内已有成熟代码，没有读取/复制 Foundation 原仓、`.env.local`、凭据或私有测试配置。

## 合同与安全边界

root 已在消息 `msg_9c7374336ead` 接受：kind 保持 `marketing-task`，事件为 `marketing-task.campaign-create/list/read/update/versions`；create 用原 taskId 作为 recordId，无 `create:true`；list 用原 collection admission。单条 campaignId 由原 gate 在同事务按可信 project/enterprise 只读取 source_record_id，随后复用原 parent/Assignment 授权与锁，scope 注入 recordId；成功和可信事务内拒绝关联 parent。提前 Guard/401 尚不能可信解析 parent 时只留安全 campaignId/关联 ID。Worker 没有改 gate，当前 allowlist 未装配会拒绝这些请求。

两表精确列、索引、FK、仅 draft CHECK、版本不可变、源绑定不可变/retain、连续 head 约束与源真实性 INSERT trigger 建议集中在目录 README。创建 SQL join 已保存 succeeded generation、指定 result version、task version、run/prompt 绑定及原 ACL，不采信客户端源全文。活动源快照与人工模板分开；后续源任务/文案变动不改旧活动。created_by 只记操作者，不用来替代 parent 归属；普通用户必须本人或被明确分派到原任务，运营只走原 gate 已授权企业。

幂等键 unique(project/enterprise/member/key)，固定顺序 hash 绑定 scope/源 tuple/trim 后原 payload。同键不同源或文案409，同键同 payload不另建；PATCH 使用 expectedRevision，只追加新版本。所有写入、版本及原成功审计必须由原 gate 同事务提交；目标替身验证审计抛错时无成功返回，实际数据库回滚尚待 root 实证。

Web 使用 `CampaignWorkbench({api,identityKey,enterprise,permissions,sources,sourceStatus})`，宿主从真实授权 API 提供已保存成功结果；组件不会伪造结果选项。身份/企业 key 改变卸载旧 controller，宿主原 fence 同步失效；同身份权限变更取消旧响应并保留草稿。409 重读保留 editor，核对后以新 expectedRevision 另存；未知创建结果冻结原 payload/key 供重试。只读历史和固定 React 私有模板走文本插值，不提供 HTML/脚本/CSS/URL 字段。没有 localStorage、外发、模型调用、公开链接或留资成功。

## 验证

本工作区独立安装 Node `v24.21.0` / pnpm `10.0.0` 依赖，`pnpm install --frozen-lockfile --ignore-scripts` 成功，仓内 hoisted linker 使用 copy，没有共享另一工作区 node_modules。Prisma 类型使用仓内已审定 `pnpm --filter @aij/api prisma:generate` 编译；事先核对脚本与 prisma.config.mjs，命令丢弃凭据环境、禁止 dotenv，以 `127.0.0.1:1` 假目标仅编译，不连接数据库。未运行任何数据库命令。

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/campaigns/campaigns.test.ts` | 9/9 通过 |
| `node --test apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs` | 13/13 通过 |
| `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/campaigns/tsconfig.json --noEmit` | 通过 |
| `pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/campaign-workbench/tsconfig.json --noEmit` | 通过 |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/campaigns apps/web/app/ai-itrade/_components/campaign-workbench --max-warnings=0` | 通过，0 warning |
| `git diff --cached --check`（本卡精确暂存后） | 通过 |

测试包括：嵌套输入/额外权限字段/模板可执行字段/分页畸形拒绝；源 SQL/ACL/幂等及不同 payload409；先 gate 拒绝不执行 SQL；缺少可信 parent 不读取；版本竞争不追加；审计失败不返回成功；历史分页；原 Origin 拒绝；Promise 未完成不报成功；未知结果重试保持原 key/payload；旧身份迟到401不清新 fence；权限变化保留输入；StrictMode cleanup/setup 可重入；异常/跨企业响应不进入模板；历史禁写、模板转义和不可用动作 disabled。

修复过程中的失败：严格 nested test 暴露 `ValidateNested` 对空数组不自动拒绝，已补 `IsObject`；局部 strict 暴露可选源缩窄问题，已改显式分支；lint 暴露测试中未使用条件表达式，已改 if。最终上述检查均通过。Git 对原仓共享 object pack 的 macOS `._pack-…idx` 发出既有 non-monotonic index 警告，但 status/diff/commit 操作结果单独核验；没有删除/修复原仓对象。

## 未运行、接收步骤与 STOP

没有连接数据库、真实 HTTP、模型、外发或浏览器；没有启动端口。`3655`/`3656` 只是既有约定，不是可访问验收地址；本候选无独立运行服务。未执行正式 `verify:task`、迁移、schema 装配、重型构建或历史认证回归；这些由总控独占。

root 接收时须完成：

1. 审查 README SQL，正式迁移/Prisma 映射；装配原 gate 的限定 campaign selector、parent 映射、事件和安全拒绝审计，注册候选 Controller/Service。
2. 在已核验隔离测试库串行验证：真实已保存源/旧版本创建、同 key重试与改 payload409、并发更新409、head/immutable/draft CHECK、审计失败回滚；撤权、停用、跨项目/企业、另一普通用户、Assignment 与运营授权企业边界。
3. 宿主接原 ClientApi/fence 和真实任务/结果选择；手工在 1440/390 与键盘操作：选任务结果→创建→列表打开→编辑 heading/body/cta→保存新版本→历史/私有模板；刷新与重登后从服务器恢复。核对空/加载/失败/只读、未知创建重试、409重读输入保留、旧身份迟到401。
4. 执行注册的正式 `verify:task` 与适用门禁；真实成功/拒绝证据及正式队列/记录由 root 更新，然后按授权集成。不得据本报告关闭 188 或 P1父卡。

候选本地提交后 Writer B 明确 **STOP / released**；不继续修改共享装配、不 push、不创建或修改远端 Issue/PR。root 可在此候选 SHA 上接收；若要求修复请重新派给本 Writer，避免并发写同一目录。
