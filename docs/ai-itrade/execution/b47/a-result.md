# IT-069-A 候选交接

- 任务名：IT-B47 跨境沟通本地渠道与会话体验。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/b47-communication`；分支 `weiyang86/b47-communication`；Task `task_30a5bf419fd4` / Dispatch `ctx_5793630a2470`。
- 起点：`ebbe54d0adc42e586c21df6a421412682a2dfb0b`，初始工作区干净。状态：候选定向检查通过，正式注册验证与负责人接收待总控执行；不等同集成或产品运行完成。

## 差异与复用

只修改 `apps/web/app/ai-itrade/_components/communication-center/**` 和本记录。复用本库基线的 CommunicationCenter、原 cross-border controller / Lead writer、communication settings API/store、后台模板与 B45 BusinessLocaleProvider；没有从 Foundation 再复制代码或新建通用后台。

`CommunicationCenterProps.localChannels?: boolean` 缺省关闭，只有严格 `true`、`enterprise.synthetic === true`、有效企业/session、原 view 权限，并且原询盘列表及沟通配置读取成功，才展示本地历史。配置拒绝、原询盘 401/403 清空、身份/企业/权限/模式切换均不能恢复旧会话；未验证时有重试与返回原活动询盘入口。

Telegram / WhatsApp / 企业微信各三位合成联系人、共九个会话、39 条有固定 UTC 时间的双向历史，覆盖 P500 512Wh、H30 30W、F12 空调滤清器。三栏延续原业务样式；增加渠道切换、联系人/公司/产品/正文搜索、未查看筛选、客户资料，700px 以下单栏。中英印尼泰越界面复用原 locale；历史业务正文与联系人名称保持原文。

数据来自纯静态 `local-fixtures.v1.ts`，版本 `b47-communication-v1`，快照 `2026-12-04T10:00:00Z`，传输为 `in-memory-readonly`。记录由本卡手工编写，全部 `synthetic: true`、`synthetic-*` 编号与 `.example.invalid` 邮箱，无企业/线索绑定；未查看是固定本地快照标记，打开不会修改，也不代表平台已读回执。渠道切换会重建当前渠道的浏览状态。

本地页显示「本地连接正常」及小字来源、只读说明，无大演示标识、无待接入文案。没有本地发送入口、假发送成功、供应商投递/真实联网声明或付费模型输出；本地浏览不写线索、存储、账本，不发外部请求、不自动调用 AI。活动询盘仍走原读取、草稿、模板、CAS 保存、冲突与 dirty 保护；有未保存输入时禁用渠道切换。线上缺省分支保留原未连接/能力真值。

## 验证

以下最终命令均 exit 0：

```sh
node --test apps/web/app/ai-itrade/_components/communication-center/center.test.mjs apps/web/app/ai-itrade/_components/communication-center/local-channels.test.mjs apps/web/app/ai-itrade/_components/cross-border-communication/communication.test.mjs apps/web/app/ai-itrade/_components/cross-border-communication/ssr.test.mjs
pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/communication-center/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_components/communication-center --max-warnings=0
git diff --check
```

Node 36/36（原27、新9），无失败/跳过。新增检查覆盖严格 opt-in、非合成/缺 session/权限拒绝/未读原配置隔离、三渠道 native 浏览控件、没有写入、原 CAS writer、dirty 控件、上下文重建、五语15组渠道 SSR与固定原文。没有削弱或修改旧安全测试。

保留过程失败说明：首次本目录 tsc 因本工作区缺少 `@aij/sdk` 构建声明报 TS2307；仅用本工作区现有依赖执行 `pnpm --filter @aij/contracts build`、`pnpm --filter @aij/sdk build` 生成忽略的包声明后通过，未改依赖或锁。首次新测试有两项断言失配（React SSR `dateTime` 大小写、中文姓名头像属于业务原文），定向修正测试断言后通过；不是删减旧安全检查。Node 原测试仍有原 `MODULE_TYPELESS_PACKAGE_JSON` 警告，未改 manifest。

## 总控接续与限制

- Host 只在明确 opt-in 的本地测试构建且当前已授权合成企业时传 `localChannels={true}`；不得对普通 live 或非合成企业统一打开。此候选未写 host、registry、运行配置、schema、数据库、账号或权限。
- 总控按三渠道逐一查看 P500/H30/F12、搜索正文、未查看/清空、切回活动询盘并保存原跟进；验证草稿阻止渠道切换，权限撤销和企业/session 切换清空浏览；检查五语、桌面与手机实际页面。
- 无数据库/HTTP/实际页面截图/服务启动/全构建/正式 `verify:task`；访问地址未由本 Worker 启动或宣称运行。这些由总控集成后串行验收。
- 不包含真实 Telegram/WhatsApp/WeCom 接入、发送、平台收件回执、翻译或模型生成。修订第三方软件测试 DOCX 须明确区分这次只读本地模拟与真实平台集成；最终 DOCX 由总控交付。
- 候选仅本地提交，不 push；提交完成后 Writer STOP，交总控精确集成。

## 总控精确集成验收

候选 `988fa0822034453d932dab30870143400493fd39` 明确 STOP 后按允许路径精确接收；共享 host/runtime 由 M 串行装配。同一应用输入摘要 `3826abd443024e8939c100e39f41dfd2bd1f9f387ad5bbe156681e4190811a0c` 的完整 API/Web 编译、types、真实 HTTP 与原生桌面/390px 页面已验证。正式 `pnpm verify:task -- IT-069-A` PASS，报告 `.artifacts/verification/IT-069-A/run-9Hd8hU/report.json`。根验收/配置写入/数据保留边界详见同目录 m-result.md；CODE_VERIFIED / OWNER_CHECK_PENDING，不代表第三方通过或外部平台交付。
