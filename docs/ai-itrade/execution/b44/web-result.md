# IT-066-B Web 候选交付

状态：LOCAL_CANDIDATE_VERIFIED，待总控集成及负责人验收；不是 CODE_VERIFIED 或正式 `verify:task` 通过。候选提交后 Writer STOP，实际 SHA 通过 worker_done 交回，不 push。

- 任务原名：IT-B44 AI分析决策成果优先界面。
- Task `task_9ebbffdef313` / Dispatch `ctx_6d39419f063b` / terminal `term_a650833f-0f26-430c-9614-cb3b3737fa78`。
- 注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/b44-decision-web`，分支 `weiyang86/b44-decision-web`，起始精确 SHA `afcacf9f28d9f83be8bf5c658f85e2d22cc624df`，起始干净，未切分支。
- 已全文读取根 B44 contract（SHA256 `aedb844af984d2389f4d2e0943278a8b24e502c512ba75fec4dd4c17cfaa1602`）、apps/web/AGENTS.md、独立本机 Next `use-client` 和 `server-and-client-components` 指南；使用 frontend-design。
- 本机初检可用空间 6.4 GiB。既有冻结依赖为独立实目录，未安装、共享、链接或复制凭据；Next package 本机 inode/device `121602709/16777234`，根目录为 `1752789/16777241`。Node 24.21.0 / Next 16.4.5 / React 19.2.6 / TS 5.9.3 / ESLint 9.39.2；锁文件 SHA256 `b676ffe83aee72eb922c7d947cea501f1eba467ba1d6dc662bcbf888e0c08d9d`，未修改。

## 实际差异与复用

只修改 analysis-cockpit、新增同级 analysis-reports 及本执行记录。未修改原经营工作台、原问数实现、宿主、全局路由、侧栏、权限、registry、依赖、env、API、DB、模型或运行进程。

- 保留全部原 AnalysisCockpitProps；复用当前业务仓原 V2 controller、原指标定义/校验、原 ShellIcon、原 AnalysisRecordDetails 入口与明细分页/打开行为。原 charts.ts 及其导出继续保留兼容，但本页不再呈现柱形图、实体合计或占比。
- 成果先行：报告摘要 → 八项重点发现 → 最多三条证据绑定的 AI 行动建议 → 完整保存口径/来源预览。摘要可键盘跳至行动建议。当前统计压缩成四列/手机两列证据区；旧五题问数插槽默认折叠，未改其 owner。
- 视觉采用原品牌深蓝 `#102d50`、蓝 `#1768d4`、墨色 `#20354d`、说明色 `#586b82`、边线 `#dbe4ef`、白纸 `#ffffff`。标题用系统中文半粗体，正文用系统中文常规体，数字用系统等宽字体；蓝色报告页顶及摘要竖线标记“这是一份已保存结果”。未加字体、图标、图表库或装饰动画。
- 当前统计独立标明周期/截止；历史报告始终从选定的同一 DecisionDetail 展示摘要、八指标、建议和来源。历史周期不符时明确提示，下载始终使用历史记录的 enterprise/id，不取当前统计拼接。
- 缺 decisions 时明确显示“分析报告服务尚未接入”，生成禁用，原授权统计、口径和明细仍可读。empty 明确零值/未调用 AI；queued/running/failed 明确使用“同步原报告”；服务/权限缺口有具体动作。
- 新增纯内存状态仅负责 UI，不另建保存、身份、幂等、Run 或成本 owner。浏览、切周期、读历史和下载不 create；只有明确 submit 调用 create，同一 pending 阻止双击。网络结果未知保留原请求键，按 7/30/90 天分别保留，切回可恢复；只有明确“另建/放弃绑定”动作释放原键。
- 企业/会话/合成标记/权限/下载入口可用性变化重挂载；周期、历史选择、API 替换和销毁均有 abort+epoch 防护，即使底层忽略 abort 也丢弃迟到成功、403 与文件。当前 401/403 清空报告、历史、绑定，并清空本页统计/旧问数视图；恢复须由原宿主重新核验身份权限。
- 新决策严格校验 d7/d30/d90、enterprise/id/days、时间范围、准确八项、来源形状/白名单路径、状态/答案一致性、八条 observation 精确 value、最多三条 metricId 绑定建议。原 q1–q5 六指标验证不改。按总控补充，仅新 DecisionSource 支持手工 lead 的 publicationId=null；publication 仍必须有 publicationId。原 overview-extension nullable 适配由总控负责。
- 同步保持原 Run、创建时间和保存快照不变。下载先校验选定报告范围/状态，再调用服务端 word 重核；只接收非空、≤5 MiB、正确 MIME 和精确原记录文件名，向宿主传回原始对象一次，不复制 Blob、不创建 URL、不私设 sink。

## 总控接缝

analysis-cockpit/index.ts 继续导出 AnalysisCockpit / AnalysisCockpitView，并显式保留 AnalysisRecordDetails；可从这里导入 AnalysisCockpitProps、DecisionApi、DecisionWord、DecisionPermissions。analysis-reports/index.ts 另导出局部视图、controller/state 和完整 Decision 类型。

```ts
// 原 props 全部不变，新增均为可选。
decisions?: DecisionApi;
decisionPermissions?: { operate: boolean; export: boolean; execute: boolean; readRun: boolean };
onDecisionDownload?: (file: DecisionWord) => void;

type DecisionWord = { blob: Blob; originalName: string };
// 所有返回值均为原 SDK 解包后的合同对象。
// create({ enterpriseId, days: 7 | 30 | 90, requestKey }, signal?)
// list(enterpriseId, page, pageSize, signal?)
// detail(enterpriseId, id, signal?)
// refresh(enterpriseId, id, signal?)
// word(enterpriseId, id, signal?)
```

总控 memoize 原 SDK + SAME SideEffectFence adapter，复用原 onDenied；word 返回值须由原 fence issue，并将同一对象交给 onDecisionDownload 的一次性 fenced Blob sink。局部校验不取代服务端权限/来源审计或原 fence。snapshot 使用 QuestionSnapshot 的合同字段，不接受 overview 的 schemaVersion 或其他未知字段；新旧 list/detail/refresh/export 必须由各自服务端路径区分。

## 验证证据

所有最终命令 exit 0；没有全量 build、数据库、付费模型调用或新 HTTP 验收。本机组件测试使用独立依赖，不借用根 node_modules。

| 检查 | 命令与结果 |
| --- | --- |
| 新状态/新 SSR/原 cockpit SSR/旧问数 SSR | `node --test apps/web/app/ai-itrade/_components/analysis-reports/{state,ssr}.test.mjs apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs apps/web/app/ai-itrade/_components/analysis-question-workspace/ssr.test.mjs`：20/20，无跳过 |
| 浏览器 | `node --test apps/web/app/ai-itrade/_components/analysis-cockpit/browser.test.mjs`：22/22，无跳过，真实 ReactDOM + Orca 原生 Enter/Tab/Escape，全部为合成组件场景 |
| 原 charts 导出兼容 | `B25_PRODUCER_SAMPLES='<根>/.artifacts/itrade-test/B25-producer-samples.json' node --import ./apps/web/app/ai-itrade/_components/analysis-cockpit/native-loader.mjs --test apps/web/app/ai-itrade/_components/analysis-cockpit/charts.test.mjs`：7/7，复用历史 B25 样本，无新 HTTP |
| 原经营工作台兼容 | 在根目录只读运行 `node --test /Users/lei/orca/workspaces/aij-itrade/b44-decision-web/apps/web/app/ai-itrade/_components/operating-cockpit/workspace.test.mjs`：2/2，加载本工作区代码/依赖、只读取根历史 B26 合成样本 |
| 局部类型 | `node node_modules/typescript/bin/tsc -p apps/web/app/ai-itrade/_components/analysis-cockpit/tsconfig.json --noEmit` 与 analysis-reports/tsconfig.json 同命令：均通过 |
| 局部 lint | `node node_modules/eslint/bin/eslint.js apps/web/app/ai-itrade/_components/analysis-cockpit apps/web/app/ai-itrade/_components/analysis-reports --max-warnings=0`：通过，无警告 |
| 差异 | `git diff --check`：通过；仅批准路径 |

异步目标测试覆盖真实 controller 的状态变化、请求次数、同键恢复、旧/错企业/错周期响应拒绝、八项值与建议同源、empty/failed/queued、原 Run/快照不可变、下载原范围、迟到字节拒绝、403 清空、权限拒绝、错误 MIME/名称/空/超大文件。这里的“真实 controller”指实际产品状态代码；API 和 Word bytes 为明确合成 fixture，不是真实 AI、HTTP、Run 或可打开的 Word 文档证据。

最终浏览器证据位于本机 `.artifacts/analysis-cockpit/run-aFiQKV/`：results.json、1440.png、390.png、390-details.png。已目视检查报告正文、长企业名、明细弹窗；1440/390 scrollWidth=1425/375，外溢项均为空，八指标为 4/2 列，单 H1，焦点回到原触发按钮，CSS 含 reduced-motion。证据不提交源码。

失败/修复：首次旧 charts 命令漏带既有 native-loader，按原命令重跑 7/7；新状态测试误将默认 visibility 改成同值，已改为不同范围验证；新增跳转链接后 SSR 顺序断言误匹配链接文字，已改为匹配实际标题；首次额外经营工作台套件缺本地 B26 样本，改为从根只读加载历史样本后 2/2。最终无未修复的局部检查失败。

## 人工集成步骤与未验收范围

1. 按合同第 8 项装配原 SDK/fence/权限/一次性下载 sink；旧 props 可先独立运行，必须看到明确缺服务说明。
2. 根真实 1440/390 页面查看当前统计的周期/截止、默认折叠的旧问数；只明确生成一次，等待或同步同一原报告，核对摘要/八项/行动依据。
3. 选择不同周期历史报告，确认提示、预览、Word 都使用其原保存快照；切企业/账号/权限/周期后不出现旧结果或下载。
4. 真实 empty 与权限/来源拒绝路径；拒绝后清空本页；成功/empty 才可下载，重新核验全部保存来源和审计后再交字节。
5. 由总控完成真实 Word 下载、逐页渲染、模型最多一次证据、正式 verify:task、原生产构建及集成提交推送；Worker 未注册或伪报正式 gate。

本 Writer 没有启动 Web/API 服务，未声明可访问的产品地址；file fixture 页面在验证结束已关闭。无数据库/服务端接口/权限定义/日志或模型配置改动，真实接口审计与 Run 证据均待 IT-066-A/IT-066-M。下游依赖本候选实际提交及 API 候选的已验收集成，不以此局部通过替代负责人接收。

## 集成反馈修正：SSR 样本断言

Task `task_eddd4b2351ed` / Dispatch `ctx_871d8914fd8d`；在本注册分支干净的 `b634bb52c6260dc1ad6573bb9a795ee7b1629684` 上继续，由同一 Writer 仅修改 analysis-cockpit/ssr.test.mjs 与本交接记录。根集成发现原首条 SSR 在有 B25 producer 样本时仍要求已移除的合计 107，并硬编码某次的指标 30；上一轮该 SSR 使用本地 fallback fixture，未覆盖此样本分支，这是测试断言缺陷，未改产品修复。

首条测试现在显式持有实际 sample 输入，按 sample.metrics 逐项匹配对应指标卡的名称、精确可见值、可用状态及明细标签，并检查卡片数、周期、asOf/from/to、时区、可见范围与 synthetic 标记。删除历史数字及 enterprise scope 的硬编码要求，仍从原 sample.mjs 选择同一输入，不修改或替换历史样本。

最终命令均 exit 0，无跳过：

- `node --test apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs`：默认 fixture 4/4。
- `B25_PRODUCER_SAMPLES='<根>/.artifacts/itrade-test/B25-producer-samples.json' node --test apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs`：根原 B25 样本 4/4。
- 同一 B25_PRODUCER_SAMPLES 下，运行上表原状态/SSR 组合命令：20/20。
- `node node_modules/eslint/bin/eslint.js apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs --max-warnings=0` 及 `git diff --check`：通过。

根 B25 历史样本只读，修正前后 SHA256 均为 `3301ce8b58d9a8c2d04e0612f2f4c78ba87f9b6cb7e383a3202d5a4f61098f1e`。未修改产品、根 API/宿主/DB 或其他历史文件，未执行新 HTTP、模型、浏览器或重型构建；根 34 项完整集成 gate 仍由总控重跑。按原名本地候选提交后 STOP/clean，不 push；实际新 SHA 由本次 worker_done 交回。
