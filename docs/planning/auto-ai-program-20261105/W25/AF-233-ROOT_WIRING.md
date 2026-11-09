# AF-233 root 接线交接（候选）

本候选只提供 `ClientDocumentGenerationPanel({contextKey, view})` 及冻结 `GenerationPanelState` / `GenerationPanelView` 的结构声明；不导入未来 sibling，不含 `stage`，不创建 controller、journal、请求客户端或计时器。候选不是 CODE_VERIFIED；I233、生产与人工验收均由 root 完成，W23/W24 PENDING 与完整 40 项目标保持原状。

## 接入方式

1. root 在原 `createDocumentComposition` 生命周期内只创建一个 generation controller、一个共用原日志 owner 的 journal、一个原 export store。永久传入同一个 view 给面板，不按 document / workspace / Agent / contextKey 重挂组件，不创建新请求标识入口。
2. root 用完整 AuthPin 和可用 SourcePin 或 null 生成 contextKey；同步更新 controller context、生产端口与父组件后传入面板。面板不调用 setContext/setBindings，也不代替权限验证。contextKey 为 null 或不等于 snapshot.contextKey 时，render 直接返回 null，连错误、notice、来源、输出、Modal 都不生成。
3. 面板通过真实 `useSyncExternalStore(view.subscribe, view.getSnapshot, view.getSnapshot)` 消费快照。`getSnapshot` 必须引用稳定；controller 仍须在方法内完整验证 allowed、epoch、权限、source 和原请求锁。卸载或 view 替换时 layout cleanup 幂等调用该 view 的 suspend；不会 dispose/recreate 或清持久锁。
4. root 继续承担 blur、真实 hidden、pagehide、storage、撤权/角色/会话/source/Agent/绑定变化的同步父子清除，持有响应的过期拒绝和 expiresAt 到期清 RAM。面板没有监听 focus、自动恢复或自动网络；日期只在 render/显式 read 方法入口复检，无轮询或 timer。

## allowed 与显示约定

| 动作 | view 方法 | 面板门禁 |
| --- | --- | --- |
| 读取自有 / 下一页 Agent | loadAgents(false/true) | agents / nextAgents；下一页还需 hasNextAgents |
| 选择 Agent / 原始指令 | selectAgent / setInstruction | agent / instruction；原字符串原样传递 |
| 显式预览 | preview | preview |
| 打开确认 | requestConfirmation | confirm、原 preview 已配置且来源匹配 |
| 确认勾选 | setAcknowledged | 当前 confirmation、confirm 或 submit 至少一个允许；不能借勾选自行授权提交 |
| 取消 | cancelConfirmation | 当前 scope、非 busy；controller 清 confirmation 与 acknowledged，不发送请求 |
| 确认并提交一次 | confirmSubmit | submit、confirmation、acknowledged、已配置、原来源匹配 |
| 原标识恢复 | recover | recover；无需 saved source，不提供 key 输入或新 key 按钮 |
| 当前 read | readResult | read、相同来源、succeeded/settled、未到期、documentCurrent 不为 false，恢复元数据存在时 contentAvailable 为 true |
| 结束原请求 | acknowledgeRecovery | acknowledge、已查回 succeeded/settled 或 failed/released；controller 必须再次原 GET 核验终态 |

busy 禁用动作；事件入口还读取最新 snapshot，持有的旧回调不能绕过 scope/allowed/ack 等门禁。确认期须保留 `confirm` 或 `submit` 之一以允许明确勾选；如果 controller 只在已勾选时提供 submit，确认期继续提供 confirm 即可，不新增动作或方法。

面板把 `run` 当作 controller 已核验的表示，不从 submit 返回值自行推断当前输出。root controller 在 submit 阶段只绑定 metadata，必须经用户主动 read 后才在 run.output 发布当前授权字符串；取消/ACK/失效时同步清除。面板额外要求当前 read 仍 allowed、原来源相同、run 为 succeeded/settled、未到期、输出不超过 64000；如 recovery 同时存在，还逐字段核对其完整 origin 和 run id。documentCurrent=false、unknown/reserved、过期等只展示 metadata；未知响应没有 metadata 时 pending 提示仍明确费用可能预留。

完整来源和十二字段 origin 均显示；maximumEstimatedCostNanos 不转 number、不格式化。确认 Modal 重复完整原来源、原指令及原字符串费用，使用原 adminTheme 和 AntD 表单/Modal 焦点行为；没有结果应用、保存、重新生成或复制入口。

## root 必须补齐的验证与记录

- root 在正式 registry 注册本卡真实 verify:task，并按实际 I231→I232→I233 ID 接依赖；候选只交本地 isolated types、lint、10 项离线 React/AntD 行为测试。精确接收四个候选文件，不集成 bootstrap 的整段差异。
- 沿原生产 Next + API +隔离 PG +计数 loopback，验证 preview 零执行、submit 恰一次、落库后丢响应/刷新/重挂/回焦零自动 POST/poll、显式原 key recover/read、当前拒绝及原文档无新版本。无真实付费供应商。
- 桌面与 390×844 验证来源/hash/超长字符串换行、Modal 键盘/勾选/取消/焦点恢复、零隐藏 DOM 输出、正常按钮可达性；测试真实 blur(hasFocus=false, hidden=false)、hidden、页面内链接卸载、撤权/角色/session/source/Agent 变化、held response 和同步父子清空，禁止伪属性覆盖。
- 回归原 save/restore/export 未知锁、历史、旧导出字节与真实字体拒绝；保留原凭据及用户文档。未经原 CLI 受保护刷新，不称 3955 已是新界面。
- 预留 root 真实集成验收至少 1.25h；预算不足即保留 NOT_RUN 并拆卡，不把 SSR portal 子树检查计为浏览器/native 验收。

当前无运行访问地址；未启动服务、数据库、Docker、native 或浏览器。完成候选后 Worker STOP ALL WRITING；本文件是接线说明，不是 root 接线实现。
