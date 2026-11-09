# AF-233 · 接入文档章节生成面板与显式恢复（候选）

状态：CANDIDATE，非 CODE_VERIFIED，root 接线/verify/生产/native/人工验收 NOT_RUN。W23/W24 人工验收 PENDING、完整 40 项目标和历史失败均保持原状；没有 push。

## 身份与基线

- Task：`task_b223cf50e64e`；Dispatch：`ctx_04484fb7389f`。
- Worker terminal：`term_28d019fa-2a09-48f7-bed2-ca7007f6bdf8`；coordinator terminal：`term_26cef18e-31e9-4c43-8f62-bd8db5c92ea5`。
- Worktree：`ab33c63f-00b7-40ab-a5de-fa58b189046d::/Users/lei/orca/workspaces/aij-foundation/AIJ-W25-AF233`；instance：`0c3def23-8624-4229-b51d-bd5483d855d7`；已注册为原主工作区新 child，baseRef=`refs/remotes/origin/dev`。
- 分支：`weiyang86/AIJ-W25-AF233`；初始 HEAD 与 origin/dev：`94b0236f775fa40a07944c5e0545ac6ce0e123f3`，初始 `git status --short --branch` 只有分支行，clean。
- remote fetch/push：`origin git@github.com:weiyang86/aij-foundation.git`，未改 remote，未切分支。
- 完整读取派工与 root 精确规划文件 `W25/CONTRACT.md`、`W25/SOURCE_BOOTSTRAP.json`；未读取 root live 源码、用户交接文件/HTML/原型、真实 env/凭据/local-data。
- 唯一冻结源码：`46079d20b55b4c581cc5cd0a8464ad2e0dd55326`。清单 SHA256=`105443376feda721bcc0196921333f655a9f0f9aeb0a6d4c8dea7664e0bb7001`，1112 个 blobs 逐一 `git show commit:path`，逐一核对 tree mode/OID、hash-object OID、SHA256 和 bytes，再写入本 child；后续 1112 文件读回与 bootstrap tree 再次核对全部通过。
- source-only bootstrap 提交：`dce739237075ad5804e521a9a6d4fbe351aa457e`，标题“恢复 W25 冻结源码基线”；589 个与初始基线不同的文件，不包含本卡实现。root 不接收这一整段恢复差异。
- 候选 SHA 由完成时 `git rev-parse HEAD` 实测并随 worker_done 交回，避免在提交内自引用；候选标题严格为“接入文档章节生成面板与显式恢复”。
- Node `v24.21.0`、pnpm `10.0.0`；独立 `pnpm install --frozen-lockfile`，本 child node_modules realpath 为本 child `/node_modules`，不共享 root 目录。未启动其他 worker，未指定或切换模型。

## 实际差异与影响

仅新增以下四个 allowPaths：

1. `apps/web/app/components/client-document-generation-panel.tsx`：精确冻结 State/View 结构、只注入 view；useSyncExternalStore、render 先遮 null/过期 context（含 issue/notice/Modal）、幂等卸载 suspend；完整已保存来源/原始指令/origin/费用字符串、显式 Agent 分页/预览、勾选后一次提交、原标识恢复、当前读取、二次终态核验入口。动作按 allowed、busy、勾选与来源门禁；unknown/reserved、过期、documentCurrent=false 隐藏输出。采用现有 AntD/adminTheme，不重做原界面，不含 stage 方法。
2. `scripts/verification/client-document-generation-panel.test.mjs`：沿已有转译方式，实际 React hooks / React JSX / react-dom/server / AntD；只注入精确 view，观察真实元素回调和 layout effect 注册，10 项测试含多组参数用例。不用源码 grep 冒充行为，不创建模拟 controller/journal 或网络。
3. 本执行记录。
4. `docs/planning/auto-ai-program-20261105/W25/AF-233-ROOT_WIRING.md`：精确接线、allowed/显示约定、root 必补真实验收。

数据库、API、后端权限、预算/执行账本、日志 owner 和数据格式均零修改；没有迁移、seed、供应商请求或文档写入。页面为尚未接入的可注入面板；SDK 只有 type import，manager/library/export/barrel/共享 owner/锁文件/正式 queue/registry/global docs 均未修改。未运行任何访问地址，不声称生产页面可访问。

## 验证命令与结果

| 命令/检查 | exit | 实际结果 |
| --- | --- | --- |
| 初始 pwd/status/branch/HEAD/remote、origin/dev、Orca worktree current | 0 | 新注册 child、clean、指定基线与身份匹配 |
| orca skills get orchestration / orca-cli | 0 | 读取版本匹配指南；不委派子 worker |
| 清单读取/hash、逐 blob 恢复核验 | 0 | 1112/1112 OID/SHA256/bytes/mode 通过 |
| source-only git add 精确清单、git commit | 0 | bootstrap SHA 如上；提交后 clean |
| 1112 文件读回/模式与 bootstrap tree 核验 | 0 | 全部一致 |
| pnpm install --frozen-lockfile | 0 | 独立安装 800 个包；锁文件无修改 |
| pnpm --filter @aij/contracts build | 0 | 允许的小包构建通过 |
| pnpm --filter @aij/sdk build | 0 | 允许的小包构建通过 |
| node --test scripts/verification/client-document-generation-panel.test.mjs | 0 | 10/10 PASS，0 skipped，含真实 React/AntD 离线渲染与显式回调行为 |
| pnpm exec tsc --noEmit --strict --skipLibCheck --target ES2017 --lib DOM,DOM.Iterable,ESNext --esModuleInterop --module esnext --moduleResolution bundler --isolatedModules --jsx react-jsx apps/web/app/components/client-document-generation-panel.tsx | 0 | 面板定向严格类型通过，未全 Web/API typecheck |
| pnpm exec eslint apps/web/app/components/client-document-generation-panel.tsx scripts/verification/client-document-generation-panel.test.mjs --max-warnings=0 | 0 | 定向 lint 通过 |
| git diff --check | 0 | 空白检查通过（最终提交前还检查已暂存差异） |

离线用例覆盖：完整来源与全部 origin、原费用大整数不转 number、原始空格/换行/UTF-16、文本转义、null/换 context 全部遮蔽、无 mount/render 请求、卸载 suspend 幂等、各 allowed/busy 与过期回调门禁、确认勾选/取消零 submit、原标识恢复、当前 read/终态 ACK、queued/running/unknown/reserved/failed/expired/current=false/无来源/来源变化隐藏正文、结果来源字段顺序无关、不同 origin/run id/超长输出拒绝、所有 availability 人类可读。

## 失败、修复、诊断与 NOT_RUN

- 辅助探查有非零并保留：`printenv ORCA_CLI_COMMAND ORCA_DEV_REPO_ROOT` exit 1（两变量未设置，按指南使用 orca）；bootstrap 前本 child `rg --files .../W25` exit 2（规划目录尚无，改为任务授权的 root 两个精确规划文件）；在 contracts 中查找 SDK 类型的 rg exit 1（无匹配，随后读取 SDK 原公开导出）；两次在 `apps/web/node_modules/antd` 查类型 exit 2 / 1（实际 hoisted，随后用本 child `require.resolve('antd/package.json')` 找到真实类型）。这些不是通过的检查，均已按实际路径完成后续读取。
- Git 在恢复及后续读取中报告 `non-monotonic index .../.git/objects/pack/._pack-f03e767c944ca97bc7cba847811aab0e60e02cb8.idx`；受影响命令均实际 exit 0，逐 blob/文件/tree 核验全部通过。未修改共享 Git objects/pack 文件，root 可独立处理该诊断。
- 第一轮渲染测试有 AntD `maskClosable` deprecated 提示，改用本版本已声明的 `mask={{closable:false}}` 后重跑通过。离线测试仍有真实 Portal 的 SSR 提示：Portal 不在服务端挂载；测试另用实际 React/AntD 渲染 Modal children 并检查真实 Modal props/回调，绝不称为真实弹窗/focus/native 验收。
- 安装提示 Node url.parse deprecation 与 Prisma/Nest 等依赖 build scripts ignored；未擅自放开脚本或运行 native/Prisma 节点。没有门禁失败被转为 PASS。
- 正式 `verify:task`/registry 注册、完整 Web/API typecheck、生产 Next/API build、schema generate、DB/migrate/seed、Docker、真实服务/loopback/upstream、浏览器/native/390×844、真实 Web Locks 竞争/跨页持久恢复、完整原 save/restore/export/历史/字节与字体回归：**NOT_RUN**，归 root 精确集成后执行。候选自查不冒充独立复核或人工验收。

## 人工步骤、依赖与交接

root 在原 composition 注入真实 controller/view，按真实 I231→I232→I233 ID 接依赖并完成正式注册/verify，保留至少 1.25h 给真实集成校验。人工依次选择完整已保存章节 → 显式 Agent/指令 → 预览并核对原来源/内部估算 → 勾选确认 → 提交一次 → 主动读取；取消必须零提交，丢响应后刷新/重挂/回焦零自动 POST/poll，仅按原 key 查回，来源变化/过期/unknown 不显示输出且不能绕锁。桌面/390×844、真实撤权与 held response/blur/hidden/页面内链接卸载、原未知锁回归详见 root wiring 文件。

Worker 于 2026-11-09 02:06 CST 开始；本候选实现、冻结恢复、独立安装、测试、修复与记录合计约 0.25h，未接近 1.0h 上限。候选提交后 STOP ALL WRITING，交回真实起始/bootstrap/candidate SHA 与四文件；不 push、不续卡、不操作其他 terminal、不轮询，root 接收后才执行真实集成与负责人验收。
