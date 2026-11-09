# AF-235 候选交付：提供当前章节生成结果比较与草稿应用控制器

状态：CANDIDATE_ONLY / OWNER_CHECK_PENDING；不是 CODE_VERIFIED，也不是独立复核或负责人接收。仅执行注入的 AF-235 TASK 与冻结 W26 CONTRACT，未接续其他卡；MBTI 和 whole40/历史负责人待验状态保持原边界。

## 身份、来源和写入范围

- Task：`task_acf805cc57e8`；Dispatch：`ctx_527163ccf396`。
- Worker terminal：`term_f096e390-9234-436c-9d91-626c8ef2c9fa`；coordinator terminal：`term_26cef18e-31e9-4c43-8f62-bd8db5c92ea5`。
- 注册 Worktree：`ab33c63f-00b7-40ab-a5de-fa58b189046d::/Users/lei/orca/workspaces/aij-foundation/AIJ-W26-AF235`；instance：`db0ede6f-d73a-4628-b188-d43e1dc33be9`。
- 分支：`weiyang86/AIJ-W26-AF235`；初始 HEAD 与 origin/dev 均为 `8ba3d30271db8862798665fd81480cc6f573e696`；初始工作区 clean；origin 为 `git@github.com:weiyang86/aij-foundation.git`。写入前已向总控报告实际身份。
- 工作来源：不可变提交 `6f5067fe76f650361bb977ebb9a6a3f9efd23c89`；根 W26 `SOURCE_BOOTSTRAP.json` SHA256 为 `c4001dc973c5ed959eee687c3638012fe942cc96d12691fc0be82d9fca498269`。
- 1210 个 manifest 条目逐项核对 commit tree 的 path/mode/blob OID，均由 `git show <blob OID>` 取出并验证 bytes/SHA256/落盘 mode；未复制根 live 源码或依赖。独立 source-only bootstrap 提交：`17c9173301def2a2b06a7708cd128bdbe70f0478`。
- 候选是 bootstrap 之后的单次同名提交，标题逐字为“提供当前章节生成结果比较与草稿应用控制器”；实际候选 SHA 在最终 Orca worker_done 中回报，避免在提交内容中制造自引用 SHA。总控只集成本候选相对 bootstrap 的六路径差异，不集成 bootstrap 提交。

允许且实际修改的路径仅为：

1. `apps/web/app/components/client-document-generation-state.mjs`
2. `apps/web/app/components/client-document-generation-state.d.mts`
3. `apps/web/app/components/client-document-generation-access.ts`
4. `scripts/verification/client-document-generation-state.test.mjs`
5. `scripts/verification/client-document-generation-application-state.test.mjs`
6. 本执行记录。

## 实际行为及影响

唯一原 generation controller 增加可选 application 端口和 `compareResult` / `requestApplyConfirmation` / `cancelApplyConfirmation` / `applyComparedResult`，无端口时原方法继续可用、应用动作禁用。新增 application 状态严格为契约指定的结果元数据、原始输出 hash、SDK 全文比较和 confirmation。

比较只接受用户已主动 read 的 succeeded/settled 当前文本，并逐字段固定完整 SourcePin/AuthPin、原 run/origin、createdAt/expiresAt、原始 output 和原 journal key/digest/runId。比较、确认、应用都实际调用原 journal.load，随后执行原 verifySource → 同 run 的 API read → 同模式 verifySource，使用原 envelope/ref 校验器与 WebCrypto，并调用注入的公共 SDK composer；确认和应用重新 compose 并与最初 comparison 逐字段比较。每个 await/crypto/composer/父回调前沿用原 epoch、bindings、active、AbortSignal、bounded ignored-abort race，另检查外部 gate、原期限及 journal 快照，不能通过新读取延长期限或换输出。

正文不修剪、补标题、补换行、截断或 Unicode 归一化；空白拒绝，64000 UTF16 输出限制沿用原 envelope，非法控制符/代理对、章节换行边界和 65536 UTF8 全文限制由真实公共 SDK composer 拒绝。同文 changed=false 不开放确认或父回调。取消围栏在途响应并保留同源比较；成功父回调清除本地私有状态，同步 conceal/dispose/换 scope 不会被尾部复活。

权限仅扩展原 verifySource 的 apply 模式，要求原 READ 三项和 `workspace.documents.manage`，不要求 `workspace.ai.execute`；原 preview/read/execute 权限未削减。接口只重用原 scope 和原结果 GET，不新增端点、不重新 preview/submit、不自动 acknowledge/delete、不 save/PATCH、不建 Run/ledger。无数据库、Schema、migration、日志、manager、panel、SDK 实现、registry、队列或全局依赖修改；本卡尚未挂载新页面，未启动访问地址。

## 校验命令与结果

- 不可变 bootstrap 校验脚本：exit 0，1210/1210 条目 mode/OID/bytes/SHA256 匹配，source-only commit 完成。
- `pnpm install --frozen-lockfile`：exit 0，本 Worktree 自行安装 800 个包；未链接/复制其他工作区 node_modules，未运行被 pnpm 跳过的构建脚本。
- `pnpm --filter @aij/contracts build`：exit 0。
- `pnpm --filter @aij/sdk build`：exit 0。
- 原 controller suite 首次独立运行：exit 0，76/76；保留全部旧断言，仅新增无 application 动作和 application 清理断言。
- 新 application suite 首轮：exit 0，344/344；之后加入真实原 journal、额外 ABA、到期和解绑覆盖。
- 最终 `node --test --test-reporter=tap scripts/verification/client-document-generation-application-state.test.mjs scripts/verification/client-document-generation-state.test.mjs scripts/verification/client-document-generation-composition.test.mjs scripts/verification/client-personal-agent-request-journal.test.mjs scripts/verification/personal-document-sections-sdk.test.mjs`：exit 0，490 tests / 490 PASS / 0 FAIL / 0 cancelled / 0 skipped / 0 todo。新增 application 文件含 354 项（含子测试）。这是纯 Node 与合成 transport/storage 证据，不是浏览器、PG 或真实端到端验收。
- `pnpm exec eslint apps/web/app/components/client-document-generation-state.mjs apps/web/app/components/client-document-generation-state.d.mts apps/web/app/components/client-document-generation-access.ts scripts/verification/client-document-generation-state.test.mjs scripts/verification/client-document-generation-application-state.test.mjs --max-warnings=0`：exit 0，0 warning。
- `pnpm exec tsc --noEmit --target ES2022 --lib es2022,dom --strict --skipLibCheck --module nodenext --moduleResolution nodenext apps/web/app/components/client-document-generation-state.d.mts apps/web/app/components/client-document-generation-access.ts`：exit 0。
- `git diff --check`：exit 0；提交前另核对全部 manifest 非允许路径和实际 diff allowlist。

覆盖包括：真实旧/新 controller、公共 generation client、公共章节 composer 和原 createDocumentGenerationJournal；无变更、原样 Unicode/CRLF/空白、非法输出与 UTF16/UTF8 双上限；每项 Auth/Source/全文/index、完整 origin、run envelope 与 journal 字段；safe succeeded 但 recoveryPending=true 可用；缺失/损坏/未绑定/不安全 journal 拒绝；陈旧 source/auth/context ABA、ignored abort、每个异步阶段的到期/gate/journal 替换、当前 401/403/404/409/410/503 与迟到成功/失败、同步父 conceal/dispose/换 scope；不新增发送、自动确认或存储写入。

失败记录：补测过程中一次组合运行 exit 1，490 项中 489 PASS / 1 FAIL；新“解绑后再次恢复”用例错误复用了“只恢复一次”的 binds=1 计数断言，而实际两次显式 recover 应为 binds=2。修正该新用例的计数和稳定 assets 测试端口后，最终组合运行 490/490 通过；没有削减任何拒绝断言，也未把失败记录反填成通过。

环境观察：Git 初次核对及后续只读操作持续输出既有 `.git/objects/pack/._pack-…idx` 的 `non-monotonic index` 警告；status、对象读取、manifest 验证及提交命令成功。未修改共享 Git pack/index 文件。

NOT_RUN：正式 `verify:task AF-235`、完整 API/Next build、DB/migrate/seed/Docker、服务器、浏览器/390px/native、真实 API/Auth/PG/Run/Job/Trace/预算计数与正式 product gates，均按派工限制留给总控。没有不可达数据库 generate 的必要，因此未执行。没有新增模型预算或付费/厂商调用。

## 总控接收与真实验收建议

本 Worker 自查不是独立复核。工程投入约 0.30 有效小时（包含 bootstrap、安装、实现、测试、自查和记录），低于 Worker 1.25h 上限；整卡 3.5h 含 root 的预算仍由总控核算。

总控只在 Writer STOP 后精确接收这六路径：注入实际 `composePersonalDocumentSectionDraft`、仅报告原 manager/restore/export/手工 sections 外部冲突的 gate，以及对同一 application proposal 做完整校验的窄同步 manager 接收器；gate 不可包含 generation 自身 busy。旧 generation panel 独立声明的 GenerationAction 仍是旧十项，root 挂载点整合时需扩展其接收类型以容纳三个新增 action，否则整页 TS 检查会发现 view.allowed 类型不兼容；本 Writer 未越界修改 panel。

人工/真实验收应先原生成→显式 recover/read，再比较→取消→确认应用，只改变原全文草稿且 0 PATCH；原 save 恰 1 PATCH/1 revision/version，未选字节与旧历史/导出不变，Run/Job/Trace/provider 不增加。再验证只读、同文、非法输出、Agent/角色/session/source 变动、原 export/restore/save unknown 锁、真实 blur/hidden/卸载、迟到回复、丢 save 回复和 CAS 冲突，使用 AF237 与原门禁进行真实证据核对。实际服务未启动，不声称任何访问地址可验收。

下一依赖由总控 I235 正式验证与集成提供真实 ID；候选交付不能作为下游 CODE_VERIFIED 依赖。本候选同名提交完成后 Writer 停止全部写入，仅回报最终 SHA 与 worker_done，不 merge/push/PR/tag/deploy/publish。
