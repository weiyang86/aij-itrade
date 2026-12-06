# IT-065-B 营销任务连续操作与明确指引

- 唯一 Web Writer，Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/b43-marketing-flow`，分支 `weiyang86/b43-marketing-flow`。
- Task `task_167309b2b67e`，Dispatch `ctx_122300f9905d`，Run `run_8d9f462d11e5`，terminal `term_36d49b50-46f3-4c7b-883c-84b9ed23507b`。
- 起始及精确基线 `586927b0b7a3da54ac526461aa2fb37fec000679`，起始工作区干净；没有切分支、快进或修改根 dev。
- 只读合同为主工作区 `docs/ai-itrade/execution/b43/contract.md`；沿用已有蓝色营销组件与状态机，不改外壳。状态：本卡候选目标验证通过，待总控正式集成及负责人验收。

## 本卡差异

1. 局部 `marketing-plan/eligibility.ts` 统一方案与已保存任务的资格：企业、任务及当前保存 revision 必须匹配。可选 `taskCompatibility.currentRevision` 精确对应当前任务且 `contentUnchanged === true` 时接受历史方案；缺字段仍要求原 `sourceIsCurrent` 与物理来源版本精确相同。兼容信息仅用于资格，不重写旧 sourceRevision、taskDigest、Run 或版本。严格响应解码只增加此可选字段。
2. 方案 view、controller、自动核对、已保存 selection、2.4→3、journey 共用资格。新文案仍通过原生成状态机提交实际任务 revision；匹配新 binding 时比较兼容的当前任务 revision，同时保留原 planId/planRevision/taskDigest 和资料真值。旧 binding 可授权历史读取，不能充当当前成果或改绑；composition 在生成、保存、恢复前重核 selection 与 dirty/busy 状态。
3. 步骤仅改变当前查看位置。业务输入不变的保存直接提示已保存，零 create/PATCH/版本读取；不改写 SavedMarketingTask.step。首次创建及业务字段变化仍走原 API、CAS 和返回版本 +1；真实未保存输入与任务切换确认保持。
4. 2.4 明示“任务内容未变，可沿用现有方案”，主动作“确认方案，进入成果预览”。真实内容变化指向 2.3；未选方案先载入 2.4 历史；过期/旧协议未确认先重新核对；只读、AI 权限、服务未接入、处理中、未保存各有具体说明。旧来源版本放在追溯信息，不要求用户理解绑定。

## 验证与失败记录

- Node `v24.22.3`、pnpm `10.0.0`，独立冻结安装。`pnpm install --frozen-lockfile --ignore-scripts` 因本机 ENOSPC 失败；`--package-import-method=clone` 成功，APFS 独立克隆文件，无共享或符号链接 node_modules，无 manifest/lock/config 变更。随后空间耗尽曾两次阻止补写测试，已向总控报告；总控恢复空间并授权本卡独立临时目录 `/Volumes/Lexar/日常工作/2026/AI-iTrade/.b43-web-tmp`，继续轻量编辑。
- 仅为原测试 SDK 导入生成本地忽略的 `packages/contracts/dist`、`packages/sdk/dist`；小包原 build 通过，未做 Web/API 重型 build。
- 最终目标测试通过 **140/140**：`node --test --test-reporter=tap apps/web/app/ai-itrade/_components/marketing-plan/*.test.mjs apps/web/app/ai-itrade/_components/marketing-plan-generation/*.test.mjs apps/web/app/ai-itrade/_components/marketing-workbench/*.test.mjs apps/web/app/ai-itrade/_components/marketing-experience/*.test.mjs`。纯合成覆盖可选字段严格解码、12→14 资格及原方案 CAS、无字段保守、真实内容变化/过期兼容拒绝、同域成功与跨企业/任务/身份/权限迟到、原 Run 恢复、零写步骤/no-op save、有效业务修改 CAS、2.4→3 原组件主动作与指引、新 14 binding/旧 12 历史及结果进度。
- 最终三个局部 `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/marketing-plan/tsconfig.json`、同级 `marketing-plan-generation/tsconfig.json`、`marketing-workbench/tsconfig.json` 全部通过，未开启增量输出。
- `pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-plan apps/web/app/ai-itrade/_components/marketing-plan-generation apps/web/app/ai-itrade/_components/marketing-workbench apps/web/app/ai-itrade/_components/marketing-experience --max-warnings=0` 通过；四个改动测试文件 `node --check` 及 `git diff --check` 通过。
- 第一轮测试失败包含旧提示文案与旧导航资格 fixture 的预期差异，已定向更新。补齐 B43 用例后的首轮 139/140，其中新增 journey 合成任务缺少时间戳导致 `Invalid time value`；补齐 fixture 后单文件及完整目标重跑均通过，最终 140/140。没有隐藏未通过用例。
- 日志保存在本卡独立临时目录 `targets-final.tap`（最终通过）、`targets.tap`（139/140）、`journey.tap`（修复后单文件通过）；不进入 Git，无真实客户数据或凭据。

## 边界与交接

仅修改四个授权营销目录与本记录，共 18 个文件（含新增局部资格 helper 和本记录）。无 API、数据库、模型、宿主/全局路由/外壳、权限 owner、registry、锁文件或配置修改；没有改变服务端审计或运行日志 owner。接口仅消费合同新增的可选字段，不增加路由或更改旧写入 DTO；任务无变化时减少无意义写入。无真实业务 HTTP、付费模型或数据库操作。本卡测试均为纯合成合同/组件，不冒充真实业务验收；没有启动真实访问地址，也未运行本地浏览器或重型构建。

总控仍需接收 API Worker 合同实现，正式登记并运行 `verify:task`，串行完成原隔离数据库、HTTP、原任务 12→14 方案、最多一次授权文案生成及桌面/手机验收。人工验收应确认 2.4 沿用旧方案可进 3、原来源与 Run 不变、浏览步骤/无变化保存不增任务版本、真实业务变更有明确指引、旧文案仅历史读且新文案绑定实际任务版本。

候选提交标题逐字为 `IT-B43 营销任务连续操作与明确指引`，只作本地候选，不 push；SHA 以本记录所属提交及 worker_done 交接为准（避免自引用哈希）。提交后停止本卡写入并核对工作区 clean，不自动续卡。正式 `verify:task`、队列/registry 与真实环境验收按派工由总控独占，本卡不将目标测试冒充正式接收。
