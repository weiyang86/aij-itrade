# IT-B23-R 门户集成只读复核

- 状态：REVIEW_COMPLETE / STOP。仅交接审查证据，未修复产品代码；不是负责人验收、独立人工验收或正式接收。
- Task：`task_0b4aa27ecbc6`；Dispatch：`ctx_741318552e78`；Writer：本 Orca 注册只读复核 Worker。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B23-R`；分支：`weiyang86/ITRADE-B23-R`；起始/结束 HEAD：`844e37664f6b07e97098935a62abb9c4f9120227`。
- 快照时间：2026-12-02 03:17 UTC。Root 正在整合未提交文件，因此以下行号与摘要绑定当次读取，不代表后续修正仍存在。
- 原仓仅作只读来源；未访问凭据、私有配置、`.local-data`，未调用模型、网络、数据库或其他终端控制，未等待 C 或最终构建。

## 需总控修正的发现

### R1 — P1：湖仓修正行深链更新了 rowId，却不会打开修正页签

证据：`apps/web/app/ai-itrade/_host/portal-workspace-content.tsx:71` 将原目录的 `onCorrectionRow` 连接到 `/ai-itrade/lakehouse?correctionRowId=...`，并在 :73 把选择交给原修正面板。`_components/knowledge-portal/lakehouse-workspace.tsx:133` 的活动页签始终从 `governance` 开始，仅本地 `openCorrection`（:146–149）会切换到 `corrections`；外部 `correctionsView.props.rowId` 变化只参与 :151 的旧选择判断，没有驱动活动页签。修正 owner 在 :168–170 的页签槽中，而 `retained-tabs.tsx:30` 对未访问页签不挂载 owner。

复现（源码确定的控制流，native NOT_RUN）：在湖仓打开“资料目录与导入”，从原目录选择一条失败行。Root 执行 :71 的路由回调，即使新的 `correctionRowId` 正确传回，当前页签仍是 catalog，目标修正面板仍隐藏或未挂载；直接进入带该参数的湖仓也先显示 governance。它使现有“打开修正”的实际动作无法把使用者带到所选行。

最小修正：由 root 将经过当前企业/会话约束的显式行选择传给湖仓，并在该选择变更时打开 corrections；保留原修正 owner 的 rowId、CAS、授权、输入和幂等逻辑。原目录选择新行时同时清除过期的本地 `correctionSelection`，不要靠重新挂载整个门户修复，以免覆盖已有草稿。修正后验证“原目录选择失败行”“直接深链”“同企业新行/返回无参数”“切企业丢弃旧选择”。

### R2 — P1：页面进入后台会卸载已保留的原 owner，破坏未提交输入保留

证据：`_components/knowledge-portal/lakehouse-workspace.tsx:136–139` 在普通 `visibilitychange`（页面非 visible）和 `pagehide` 调用 `controller.clearPrivate()`；`state.ts:60` 把状态置为 suspended；`lakehouse-workspace.tsx:161` 因 `!state.suspended` 条件不再渲染整个 `RetainedTabs`。这会卸载其中已访问的原资料目录、原失败行修正面板及其组件内输入状态，超出了清除本次门户读取的私有列表/血缘元数据。:160 的“重新加载当前企业”只恢复 controller 并重新创建这些 owner，无法保留被卸载的组件内草稿。

复现（源码确定的挂载行为，实际原面板输入恢复 native NOT_RUN）：打开失败行修正，输入尚未提交的标题/内容，切换浏览器标签或将页面置于后台，再返回并点“重新加载当前企业”。门户主动卸载并重新挂载原修正 owner，组件内未持久化的编辑会丢失；原资料导入中的未提交输入同理。这也使原 owner 自己的保留/清理合同被新容器改变。

最小修正：将门户只读元数据的 suspension 与原 owner 的挂载生命周期分开；在同一已验证身份/企业内保持已访问 owner 的稳定挂载位置，后台时按原 owner 的来源清理规则收起敏感输出。身份、企业、权限失效仍按原边界清除；不得以移除会话保护或保留已拒绝来源内容来保存草稿。Root 需用真实原面板确认页面后台/前台、普通页签切换及权限失效三条路径。

### R3 — P2：湖仓没有接入索引记录的打开回调

`_host/portal-workspace-content.tsx:66–74` 未向 `LakehouseWorkspace` 提供 `onOpenIndex`，因此 `lakehouse-workspace.tsx:37` 的“打开原分块索引”按钮在实际装配中不会出现（列表和血缘两处都如此）。这不是伪造成功按钮，但用户只能绕到 RAG 再人工寻找索引，不能从准确版本引用继续打开原 owner。最小修正是接到原索引 owner 的真实选择合同；若原 owner 尚无受支持的直接选择入口，应明确记录此缺口，不能只跳到默认问答页后声称准确索引定位已完成。

未发现有充分证据的 P0。上述发现未修改；root 为唯一修正 Writer。

## 本次源码复核的正向证据与限制

| 关注点 | 本次结论与证据 |
| --- | --- |
| 迟到响应/跨企业 UI | 宿主 `business-workspace-host.tsx:72–73` 以模块/URL 企业选择重置，:193–216 有序号校验、目录成员及返回企业/身份校验，:239–248 切企业立即 invalidates fence、隐藏并 inert 旧内容；新门户槽 :279–290 以会话/企业 key 装配。湖仓 `state.ts:34–52,59–60` 对 epoch/abort/dispose 后响应不写回。这里只做源码证据检查；真实慢请求、401/403 与账号切换 NOT_RUN。 |
| 原 DTO/pageSize/null/error/CID | 经营工作台复用原 V2 API/controller；样例 `/tmp/B23-producer-samples.json` 标明 sourceSha 为本基线、serverProduced=true，overview 为 schemaVersion 2、8 项；其 details 是该次请求的 pageSize 2，不能误记成服务固定 20。湖仓目录固定 20 与 `industry-catalog/types.ts:3–9`、`model.ts:28–47` 一致；索引明确请求 20 并复用原 `validatePage/validateIndex`。无效行 documentId/revision/checksum 的 null 与原错误码保留，不造修复成功状态。湖仓 `state.ts:42–50` 与经营 `state.ts:10–17` 只展示有界原 code/CID；401/403 清空门户元数据。未重新运行既有测试或真实拒绝请求。 |
| 页签保留/主动执行 | `analysis-decision-workspace.tsx:34–36` 与 `knowledge-portal/retained-tabs.tsx:28–30` 对已访问槽保持同一位置隐藏，未访问槽不挂载；切页签本身没有模型/付费动作。湖仓的额外 suspension 卸载见 R2；深链选中见 R1。 |
| 统计名称/口径 | 经营界面显示真实 from/to/asOf、Asia/Shanghai、enterprise 或 own-or-assigned 范围及合成标签（`operating-workspace.tsx:31,40–51`），不把记录数当收入/ROI/成交；发布含撤回、线索含所有状态有明确解释。湖仓 `loadedBatchRows` 只求已加载页的行数，界面区分服务端 total 与本页汇总，不造全局质量率。 |
| sourceVersion/digest 与湖仓图 | `knowledge-portal/model.ts:6–10` 仅按 private、publicationId=null、documentId、准确 sourceRevision 与 digest 全部相同连接；无效行不连线，不把 shared publication 误认作 private。同页不存在匹配仅说明当前加载页没匹配，`lakehouse-workspace.tsx:47,65,68` 明确说明其限制；没有声称全企业血缘、向量检索或数仓事实层。 |
| 原来源读取/保留 owner | 新门户只编排原 fenced API 与原知识/索引/问答/目录/修正 owner，未新增 source-body reader、复制来源账本或改服务端保留期限；湖仓刷新最多顺序两个 list，请求详情需显式选择已加载批次。原 owner 的真实来源成功/失效/七天保留运行行为未重测；R2 是容器引入的挂载保留变化。 |
| 导航/权限 | `portal-workspace-navigation.ts:4–20` 只返回已验证 context 的导航拷贝，没有向 host.permissions/enterprise.rights 添加权限。RAG 需原 query/manage，lakehouse 需原 manage；`shell/model.ts:5–14` 仍按返回 permission 过滤。隐藏配置只影响展现；路由/API 权限不能以隐藏状态替代。运行开关关闭时各原 owner 的成功/拒绝路径仍由 root 验证。 |
| 其他真实动作 | 经营的打开记录/导航、原问答执行导出、原导入/修正 owner 已连接实际回调；未看到伪造全局统计或打印成功动作。C 尚未完成，不审其最终沟通皮肤；R3 是当前 B 装配中缺失的索引继续定位入口。 |

## 读取快照绑定

Root 下列未提交文件 SHA-256，于 2026-12-02 03:17 UTC 读取；不是 Git 提交 SHA：

| 文件（相对 root） | SHA-256 |
| --- | --- |
| `apps/web/app/ai-itrade/_host/business-workspace-host.tsx` | `5aa4b309a7a91a4d7e542e38b2d16eed25c62269d22143cbb934585c78c97dd5` |
| `apps/web/app/ai-itrade/_host/portal-workspace-content.tsx` | `d9dea2dfe86230114046a3f076bb6523a88b3ded1596b2cfc0563689a516cb00` |
| `apps/web/app/ai-itrade/_components/knowledge-portal/lakehouse-workspace.tsx` | `eb75734633326fbda265537412b177752eb49bd897da1e15e4e3c6d984589c2d` |
| `apps/web/app/ai-itrade/_components/knowledge-portal/state.ts` | `624317c3602d396c205fe0528e3936369d58646b177353b423f319c37f26d4ba` |
| `apps/api/src/plugins/ai-itrade/portal-workspace-navigation.ts` | `5f4b00433eba03c4369168443fbf5a8c2ea01155fd2f9b14a87fca48a08d3af8` |

## 验证与交接

- 本次验证：允许范围内源码/原 DTO 校验器定向读取，安全 producer 样例字段核对，工作区 HEAD/status/remote 核对，报告差异检查。没有重跑历史测试，不能把读取测试代码记为测试通过。
- native、1440/390 真实页面、realHTTP、build/type/lint、DB、模型、fees：**NOT_RUN**。已提供的四个 baseline 名称未在 `/tmp` 或限定的 `docs/ai-itrade` 中找到对应文件，未扩大扫描，也未声称视觉基线通过。
- 实际 diff 仅本文件；产品、数据库、接口合同、权限、运行开关、日志和共享 registry 无写入。本 Worker 未启动访问地址、未提交、未 push、未变更正式队列。
- 下一步由 root 接收 R1/R2/R3，选择最小修正并在原 dev 串行完成真实 native/成功与拒绝路径验证；不要将本报告替代这些证据。修正后无需重做无变化全库审计。
- Writer 已明确 **STOP**；除本交接文件外未写入，root 可接收本报告后独立修正。
