# IT-B11-R 企业资料与来源问答真实验收工具

候选工具交付，明确 **STOP**；不是资料模块 Done、CODE_VERIFIED、真实验收通过或负责人接收。唯一 Writer R，Run `run_ea85fb033593`，Task `task_06e94108c318`，Dispatch `ctx_cd8e092c23ef`，终端 `term_a5e6c0dc-e37e-4bc3-a733-d3e06ea76088`。注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-KNOWLEDGE-ACCEPTANCE`，分支 `weiyang86/ITRADE-B11-KNOWLEDGE-ACCEPTANCE`，起始干净，HEAD `8c81cf643ed33739a21aee02ac80a7aa44cabbf3`；代码前置 `task_b4eeecab5888`。候选 SHA 以原名本地提交后的回读及 worker_done 为准，不在文件中自引用；不 push。

## 来源与确认

仅定向读取已 STOP D1 的 enterprise-knowledge API/UI 合同和 `D-candidate.md`（候选 `c81203f6a2846094b1628ad1f5901a002c2c5abc`），已 STOP D2 的 knowledge-application owner/types 和 `D2-candidate.md`（候选 `92fa231157fc4873a887d8679888378149840588`），以及 E 工作区冻结的 prompt/types/refresh Controller。E 活跃代码未改动。原 owner、通用 Controller/DTO、原词项/CSV/引用、B9 HTTP/DB/fixture、B10/B11 原计数源码仅作定向合同来源；不读任何实际 `.local-data/.env/.artifacts` 私有内容，不读写 Foundation。

主仓 `CONTRACT.md`、`D2-spec.md`、`E-spec.md` 为派工合同。通过 Orca `msg_4802d54c38da` 提问，root 在 `msg_dcbde9ff17bb` 冻结：PATCH 沿用已存在的 `expectedUpdatedAt`；历史 GET `documents/:id/versions?enterpriseId&page&pageSize` 与 `documents/:id/versions/:revision?enterpriseId` 返回原 D2 page/version；原 B9 helper 的 FormData 支持由 root 最小补齐；最多三个问答 POST、三主题各一次，空命中仅 query。工具没有猜造 revision wire 或不存在的通用文档 source/read 路由。

## 精确差异

仅新增 `scripts/ai-itrade/b11-knowledge-acceptance/**` 的八个文件及本记录：

- `main.mjs`：纯导入和参数边界；无参/帮助仅 NOT_RUN，只有合法 `--execute [--questions]` 动态创建原 runtime；stdout 只状态、证据路径及问题/来源 ID。
- `plan.mjs`：冻结原路由、三主题纯合成数据、32槽/1 CNY/3问/HTTP次数/等待次数边界、位置/预算/脱敏证据检查。
- `crud.mjs`：本人新建/三格式原 parser 导入/列表/原文/单调 CAS 与 409/owner revision 和不可变历史/词项检索与真实 UTF-16 slice；匿名、非法/伪造企业、原权限、同企业跨作者、跨企业与管理员私有拒绝；通用 knowledge list/query/update 私有隔离与拒绝创建无落行。默认无问答 POST，仅停用本次新建额外合成资料。
- `questions.mjs`：显式选项才三主题各一次稳定键 POST；GET/有界显式 refresh 复用同一个 Run/Job，已成功 Run 复用于历史和全部引用；原 Question/context/source revision、位置、Run/Job/Trace/原模型输出对应。只更新并停用本次主合成来源，逐问题、逐引用及历史列表验 409/404，包括点击另一未变来源时。
- `runtime.mjs`：执行时复用原 `createB9TestHttp/withTestDatabase/parseKnowledgeCsv`。原会话缓存、CID、Origin、连接/容器/卷目标保护保持原 owner；参数化 SELECT 只在 checked callback 同 connection 的只读事务内执行，**无工具 SQL DML**。原 budget/Run/Trace 只读计数，不新建或重置 ledger，不清 unknown；成功/拒绝原 Gate 审计与 owner 写入审计核对 CID。单一忽略证据文件 600 权限，无正文/答案/邮件/头/凭据/claim 输出。
- `acceptance.test.mjs`：12 项工具目标检查，明确模拟执行边界和故障；不镜像产品实现，不连接 DB/HTTP/供应商。
- `README.md`：root 命令、前置、写入边界、真实与未测分类、证据与人工接收说明。

数据库/schema/migration、产品接口/UI、公共 HTTP harness、registry、锁文件、环境、正式状态和队列均无差异。运行工具本身可能在 root 明确执行后通过原产品 HTTP 新建和修改本次合成资料；R 未执行这些动作。没有创建新 DB/登录/权限/模型/成本实现，没有撤销或补授既有权限、修改旧资料/旧问题、删除/恢复既有停用行或清登录限流。失败和 429 不再发后续 HTTP；只读补记原计数，保留实际原运行与预留，不冒充补偿成功或零费用。

## 验证与结果

Node `v24.21.0` / pnpm `10.0.0`；在本 worktree 独立 `pnpm install --offline --frozen-lockfile --ignore-scripts`，未共享 node_modules、未改锁、未运行 Prisma/DB 或构建。以下结果均仅工具范围：

| 命令 | 结果 |
| --- | --- |
| `node --test scripts/ai-itrade/b11-knowledge-acceptance/acceptance.test.mjs` | 12/12 PASS，零 skip/todo；纯导入拒绝私有模块加载、参数边界/显式 questions、三问/HTTP/预算上限、缺路由404不能PASS、有界等待、成功复用/失败零重试、429立即停/脱敏、UTF-16、目标保护 |
| `pnpm exec eslint scripts/ai-itrade/b11-knowledge-acceptance --max-warnings=0` | PASS，无告警 |
| `node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs` | exit 0 / NOT_RUN；无有效执行、无证据文件写入 |
| `node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs --questions` | 预期 exit 1 / REJECTED；未载入 runtime |
| `git diff --check` / staged diff 检查 | PASS |

有合法 `--execute` 字样的单元检查只注入立即抛 sentinel 的 **SIMULATED_RUNTIME_BOUNDARY**，不会加载实际 runtime 或创建原 helper。未运行任何有效 `--execute`。Git 继承 AppleDouble `._pack-*.idx non-monotonic index` 提示；status/rev-parse/diff 和提交状态另回读，不修复共享 Git 文件。

## 未测与 root 接收

R 没有运行真实 HTTP/DB/DML/供应商/模型/页面/端口，也没有生成“真实模块通过”证据。未运行正式 `verify:task`，注册与正式验证由 root 在集成后执行；不为工具 JS 重复 API/Web 重型 build。原产品来源已有通过证据不在本卡重复。

root 先接 D/D2/E、私有 schema/owner/Gate/历史/refresh/宿主和原 FormData helper；未接接口明确 NOT_CONNECTED/INCOMPLETE，默认问答仍 NOT_RUN，不能靠 404 或 JSON-only 导入 400 兜底。先运行 README 中不带 questions 的命令，检查 CRUD_PASS、原权限/通用路由/版本/CID 和零 Run/预算增量；再核对原 Agent/预算与真实前置，明确带 `--questions` 才发送三次真实问答。供应商失败/unknown/pending/429 和任一部分失败均不得 overall PASS。

真实退出重登和原生1440/390页面/键盘由 root 安排。7天过期只允许本次新问题的原授权清理合同；当前无精确入口，工具明确 NOT_RUN，绝不改旧问题时间或调用全用户范围 purge。模拟 timeout/unknown/格式失败只计工具检查，不算真实供应商证据。最新法规、真行情、向量/OCR/PDF、行业数据库与10GB均未验收。

交接后 Writer R **STOP**。下一依赖是 root 的精确集成、正式 verify:task、真实 CRUD/问答/引用/失败/页面证据和负责人批次验收；候选工具提交不代表父卡或模块 Done。


## root正式接收补记（2026-11-29）

原Writer已明确STOP且Orca回读exited/released，总控精确接收并作必要合同修复。正式 IT-004-J/run-7s9ULi PASS；真实证据、边界、来源与未测见[M3-integration.md](M3-integration.md)。本地集成SHA及Task以总控回读为准，候选历史未测记录保留、不冒充当时已通过，父卡和负责人接收保持。
